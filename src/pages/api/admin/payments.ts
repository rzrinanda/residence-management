import type { APIRoute } from 'astro';
import { buildReceiptNumber } from '../../../lib/billing';
import { isSameOriginPost } from '../../../lib/domain';
import { createSupabaseServerClient } from '../../../lib/supabase';

function redirectTagihan(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/tagihan?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }
  if (!locals.session.profile || locals.session.profile.role !== 'admin') {
    return new Response(null, { status: 303, headers: { Location: '/admin/login' } });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return redirectTagihan({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const paymentId = String(form.get('payment_id') ?? '');
  const decision = String(form.get('decision') ?? '') === 'confirmed' ? 'confirmed' : 'rejected';
  const rejectionReason = String(form.get('rejection_reason') ?? '').trim().slice(0, 200);

  if (!paymentId) {
    return redirectTagihan({ error: 'ID pembayaran tidak valid.' });
  }

  const { data: payment } = await supabase
    .from('payments')
    .select('id, billing_item_id, status, billing_items:billing_item_id(billing_year, billing_month)')
    .eq('id', paymentId)
    .eq('status', 'pending_verification')
    .maybeSingle();

  if (!payment) {
    return redirectTagihan({ error: 'Pembayaran tidak ditemukan atau sudah diproses.' });
  }

  const billMeta = payment.billing_items as unknown as { billing_year: number; billing_month: number } | null;

  if (decision === 'confirmed') {
    const year = billMeta?.billing_year ?? new Date().getFullYear();
    const month = billMeta?.billing_month ?? new Date().getMonth() + 1;

    // Count confirmed payments in this period + 1 for readable sequential receipt number
    const { count: confirmedCount } = await supabase
      .from('payments')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'confirmed');

    const receiptNumber = buildReceiptNumber(year, month, (confirmedCount ?? 0) + 1);

    const { error: updPayErr } = await supabase
      .from('payments')
      .update({
        status: 'confirmed',
        receipt_number: receiptNumber,
        verified_by: locals.session.profile.id,
        verified_at: new Date().toISOString(),
        rejection_reason: '',
      })
      .eq('id', payment.id);

    if (updPayErr) {
      return redirectTagihan({ error: `Gagal mengonfirmasi pembayaran: ${updPayErr.message}` });
    }

    await supabase
      .from('billing_items')
      .update({ status: 'paid' })
      .eq('id', payment.billing_item_id);

    return redirectTagihan({
      notice: `Pembayaran dikonfirmasi dan E-Kuitansi ${receiptNumber} telah diterbitkan.`,
    });
  }

  const { error: rejErr } = await supabase
    .from('payments')
    .update({
      status: 'rejected',
      verified_by: locals.session.profile.id,
      verified_at: new Date().toISOString(),
      rejection_reason: rejectionReason || 'Bukti transfer tidak terbaca atau nominal tidak sesuai.',
    })
    .eq('id', payment.id);

  if (rejErr) {
    return redirectTagihan({ error: `Gagal menolak pembayaran: ${rejErr.message}` });
  }

  await supabase
    .from('billing_items')
    .update({ status: 'rejected' })
    .eq('id', payment.billing_item_id);

  return redirectTagihan({
    notice: 'Pembayaran ditolak. Warga dapat mengunggah ulang bukti transfer di halaman Pembayaran.',
  });
};
