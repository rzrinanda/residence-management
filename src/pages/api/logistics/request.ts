import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import { validateLogisticsLoanRequest } from '../../../lib/sprint7';
import { createSupabaseServerClient } from '../../../lib/supabase';

function redirectLogistics(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/logistik?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  const { profile, house } = locals.session;
  if (!profile || !house) {
    return new Response(null, { status: 303, headers: { Location: '/login' } });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return redirectLogistics({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const action = String(form.get('action') ?? 'request_loan');

  if (action === 'cancel_loan') {
    const loanId = String(form.get('loan_id') ?? '').trim();
    if (!loanId) {
      return redirectLogistics({ error: 'ID peminjaman tidak ditemukan.' });
    }

    const { error } = await supabase
      .from('logistics_loans')
      .update({ status: 'cancelled' })
      .eq('id', loanId)
      .eq('house_id', house.id)
      .eq('status', 'pending');

    if (error) {
      return redirectLogistics({ error: `Gagal membatalkan pengajuan: ${error.message}` });
    }

    return redirectLogistics({ notice: 'Pengajuan peminjaman berhasil dibatalkan.' });
  }

  const itemId = String(form.get('item_id') ?? '').trim();
  const quantity = Number.parseInt(String(form.get('quantity') ?? '1'), 10);
  const borrowDate = String(form.get('borrow_date') ?? '').trim();
  const returnDate = String(form.get('return_date') ?? '').trim();
  const purpose = String(form.get('purpose') ?? '').trim().slice(0, 300);

  if (!itemId) {
    return redirectLogistics({ error: 'Pilih barang yang ingin dipinjam.' });
  }

  const { data: item } = await supabase
    .from('logistics_items')
    .select('id, name, available_quantity, is_active')
    .eq('id', itemId)
    .maybeSingle();

  if (!item || !item.is_active) {
    return redirectLogistics({ error: 'Barang logistik tidak ditemukan atau sedang tidak tersedia.' });
  }

  const check = validateLogisticsLoanRequest({
    availableQuantity: item.available_quantity,
    requestedQuantity: quantity,
    borrowDate,
    returnDate,
  });

  if (!check.ok) {
    return redirectLogistics({ error: check.error ?? 'Data peminjaman tidak valid.' });
  }

  const { error } = await supabase.from('logistics_loans').insert({
    item_id: item.id,
    house_id: house.id,
    requested_by: profile.id,
    quantity,
    borrow_date: borrowDate,
    return_date: returnDate,
    purpose: purpose || `Keperluan warga unit ${house.display_label}`,
    status: 'pending',
  });

  if (error) {
    return redirectLogistics({ error: `Gagal mengirim pengajuan peminjaman: ${error.message}` });
  }

  return redirectLogistics({
    notice: `Pengajuan pinjam ${quantity} unit ${item.name} berhasil dikirim. Menunggu persetujuan Admin.`,
  });
};
