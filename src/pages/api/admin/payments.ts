import { isAdminRole } from '../../../lib/auth';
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
  if (!locals.session.profile || !isAdminRole(locals.session.profile.role)) {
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

    // Retry up to 3 times if concurrent confirmation collides on receipt_number unique constraint
    let receiptNumber = '';
    let confirmedRowId: string | null = null;
    let lastErr: { code?: string; message: string } | null = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      const { count: confirmedCount } = await supabase
        .from('payments')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'confirmed');

      receiptNumber = buildReceiptNumber(year, month, (confirmedCount ?? 0) + 1 + attempt);

      const { data: updatedPay, error: updPayErr } = await supabase
        .from('payments')
        .update({
          status: 'confirmed',
          receipt_number: receiptNumber,
          verified_by: locals.session.profile.id,
          verified_at: new Date().toISOString(),
          rejection_reason: '',
        })
        .eq('id', payment.id)
        .eq('status', 'pending_verification')
        .select('id')
        .maybeSingle();

      if (!updPayErr) {
        confirmedRowId = updatedPay?.id ?? null;
        lastErr = null;
        break;
      }
      lastErr = updPayErr;
      if (updPayErr.code !== '23505') break;
    }

    if (lastErr) {
      return redirectTagihan({ error: `Gagal mengonfirmasi pembayaran: ${lastErr.message}` });
    }
    if (!confirmedRowId) {
      return redirectTagihan({ error: 'Pembayaran sudah diproses oleh admin lain.' });
    }

    const { error: billUpdErr } = await supabase
      .from('billing_items')
      .update({ status: 'paid' })
      .eq('id', payment.billing_item_id);

    if (billUpdErr) {
      return redirectTagihan({
        error: `E-Kuitansi ${receiptNumber} terbit, tetapi status tagihan gagal diperbarui: ${billUpdErr.message}`,
      });
    }

    return redirectTagihan({
      notice: `Pembayaran dikonfirmasi dan E-Kuitansi ${receiptNumber} telah diterbitkan.`,
    });
  }

  const { data: rejectedPay, error: rejErr } = await supabase
    .from('payments')
    .update({
      status: 'rejected',
      verified_by: locals.session.profile.id,
      verified_at: new Date().toISOString(),
      rejection_reason: rejectionReason || 'Bukti transfer tidak terbaca atau nominal tidak sesuai.',
    })
    .eq('id', payment.id)
    .eq('status', 'pending_verification')
    .select('id')
    .maybeSingle();

  if (rejErr) {
    return redirectTagihan({ error: `Gagal menolak pembayaran: ${rejErr.message}` });
  }
  if (!rejectedPay) {
    return redirectTagihan({ error: 'Pembayaran sudah diproses oleh admin lain.' });
  }

  const { error: billRejErr } = await supabase
    .from('billing_items')
    .update({ status: 'rejected' })
    .eq('id', payment.billing_item_id);

  if (billRejErr) {
    return redirectTagihan({ error: `Pembayaran ditolak, tetapi status tagihan gagal diperbarui: ${billRejErr.message}` });
  }

  return redirectTagihan({
    notice: 'Pembayaran ditolak. Warga dapat mengunggah ulang bukti transfer di halaman Pembayaran.',
  });
};
