import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import { calculateNextAvailableQuantity } from '../../../lib/sprint7';
import { createSupabaseServerClient } from '../../../lib/supabase';

const VALID_CATEGORIES = new Set([
  'tenda',
  'kursi_meja',
  'sound_system',
  'peralatan_kerja',
  'umum',
]);
const VALID_CONDITIONS = new Set(['baik', 'perlu_perbaikan', 'rusak']);

function redirectAdminLogistics(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/logistik?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  const { profile } = locals.session;
  if (!profile || profile.role !== 'admin') {
    return new Response(null, { status: 303, headers: { Location: '/admin/login' } });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return redirectAdminLogistics({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const action = String(form.get('action') ?? '');

  if (action === 'add_item') {
    const name = String(form.get('name') ?? '').trim().slice(0, 120);
    const categoryRaw = String(form.get('category') ?? 'umum').trim();
    const category = VALID_CATEGORIES.has(categoryRaw) ? categoryRaw : 'umum';
    const conditionRaw = String(form.get('condition') ?? 'baik').trim();
    const condition = VALID_CONDITIONS.has(conditionRaw) ? conditionRaw : 'baik';
    const description = String(form.get('description') ?? '').trim().slice(0, 500);
    const totalQuantity = Math.max(0, Number.parseInt(String(form.get('total_quantity') ?? '1'), 10) || 0);

    if (name.length < 2) {
      return redirectAdminLogistics({ error: 'Nama barang logistik wajib diisi.' });
    }

    const { error } = await supabase.from('logistics_items').insert({
      name,
      category,
      condition,
      description,
      total_quantity: totalQuantity,
      available_quantity: totalQuantity,
      is_active: true,
      created_by: profile.id,
    });

    if (error) {
      return redirectAdminLogistics({ error: `Gagal menambah inventaris: ${error.message}` });
    }

    return redirectAdminLogistics({
      notice: `Barang "${name}" (${totalQuantity} unit) ditambahkan ke katalog logistik.`,
    });
  }

  if (action === 'update_item') {
    const itemId = String(form.get('item_id') ?? '').trim();
    const totalQuantity = Math.max(0, Number.parseInt(String(form.get('total_quantity') ?? '0'), 10) || 0);
    const availableQuantityRaw = Math.max(
      0,
      Number.parseInt(String(form.get('available_quantity') ?? String(totalQuantity)), 10) || 0,
    );
    const availableQuantity = Math.min(totalQuantity, availableQuantityRaw);
    const conditionRaw = String(form.get('condition') ?? 'baik').trim();
    const condition = VALID_CONDITIONS.has(conditionRaw) ? conditionRaw : 'baik';

    if (!itemId) {
      return redirectAdminLogistics({ error: 'ID barang tidak ditemukan.' });
    }

    const { error } = await supabase
      .from('logistics_items')
      .update({
        total_quantity: totalQuantity,
        available_quantity: availableQuantity,
        condition,
        updated_at: new Date().toISOString(),
      })
      .eq('id', itemId);

    if (error) {
      return redirectAdminLogistics({ error: `Gagal memperbarui stok barang: ${error.message}` });
    }

    return redirectAdminLogistics({ notice: 'Stok dan kondisi barang berhasil diperbarui.' });
  }

  if (action === 'delete_item') {
    const itemId = String(form.get('item_id') ?? '').trim();
    if (!itemId) {
      return redirectAdminLogistics({ error: 'ID barang tidak ditemukan.' });
    }

    const { error } = await supabase.from('logistics_items').delete().eq('id', itemId);
    if (error) {
      return redirectAdminLogistics({ error: `Gagal menghapus barang: ${error.message}` });
    }

    return redirectAdminLogistics({ notice: 'Barang logistik berhasil dihapus.' });
  }

  if (action === 'review_loan') {
    const loanId = String(form.get('loan_id') ?? '').trim();
    const decision = String(form.get('decision') ?? '').trim();
    const adminNote = String(form.get('admin_note') ?? '').trim().slice(0, 300);

    if (!loanId || (decision !== 'approved' && decision !== 'rejected')) {
      return redirectAdminLogistics({ error: 'Data persetujuan peminjaman tidak valid.' });
    }

    const { data: loan } = await supabase
      .from('logistics_loans')
      .select('id, item_id, quantity, status')
      .eq('id', loanId)
      .maybeSingle();

    if (!loan || loan.status !== 'pending') {
      return redirectAdminLogistics({ error: 'Pengajuan peminjaman sudah diproses sebelumnya.' });
    }

    if (decision === 'approved') {
      const { data: item } = await supabase
        .from('logistics_items')
        .select('id, name, total_quantity, available_quantity')
        .eq('id', loan.item_id)
        .maybeSingle();

      if (!item || item.available_quantity < loan.quantity) {
        return redirectAdminLogistics({
          error: `Stok ${item?.name ?? 'barang'} tidak mencukupi untuk menyetujui peminjaman ini.`,
        });
      }

      const nextAvail = calculateNextAvailableQuantity(
        item.total_quantity,
        item.available_quantity,
        -loan.quantity,
      );

      const { error: stockErr } = await supabase
        .from('logistics_items')
        .update({ available_quantity: nextAvail, updated_at: new Date().toISOString() })
        .eq('id', item.id);

      if (stockErr) {
        return redirectAdminLogistics({ error: `Gagal memperbarui stok: ${stockErr.message}` });
      }
    }

    const { error: updErr } = await supabase
      .from('logistics_loans')
      .update({
        status: decision,
        admin_note: adminNote,
        reviewed_by: profile.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', loan.id);

    if (updErr) {
      return redirectAdminLogistics({ error: `Gagal memperbarui status peminjaman: ${updErr.message}` });
    }

    return redirectAdminLogistics({
      notice:
        decision === 'approved'
          ? 'Peminjaman disetujui dan stok tersedia otomatis dikurangi.'
          : 'Pengajuan peminjaman ditolak.',
    });
  }

  if (action === 'mark_returned') {
    const loanId = String(form.get('loan_id') ?? '').trim();
    if (!loanId) {
      return redirectAdminLogistics({ error: 'ID peminjaman tidak ditemukan.' });
    }

    const { data: loan } = await supabase
      .from('logistics_loans')
      .select('id, item_id, quantity, status')
      .eq('id', loanId)
      .maybeSingle();

    if (!loan || loan.status !== 'approved') {
      return redirectAdminLogistics({ error: 'Peminjaman ini tidak dalam status sedang dipinjam.' });
    }

    const { data: item } = await supabase
      .from('logistics_items')
      .select('id, total_quantity, available_quantity')
      .eq('id', loan.item_id)
      .maybeSingle();

    if (item) {
      const nextAvail = calculateNextAvailableQuantity(
        item.total_quantity,
        item.available_quantity,
        loan.quantity,
      );
      await supabase
        .from('logistics_items')
        .update({ available_quantity: nextAvail, updated_at: new Date().toISOString() })
        .eq('id', item.id);
    }

    const { error } = await supabase
      .from('logistics_loans')
      .update({
        status: 'returned',
        returned_at: new Date().toISOString(),
      })
      .eq('id', loan.id);

    if (error) {
      return redirectAdminLogistics({ error: `Gagal menandai pengembalian: ${error.message}` });
    }

    return redirectAdminLogistics({
      notice: 'Barang ditandai sudah dikembalikan dan stok tersedia otomatis dipulihkan.',
    });
  }

  return redirectAdminLogistics({ error: 'Aksi logistik tidak dikenali.' });
};
