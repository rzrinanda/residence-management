import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import {
  deleteStorageObjectSafe,
  uploadPrivateMediaImage,
  uploadPrivateMediaVideo,
} from '../../../lib/media';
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
  if (!profile || !isAdminRole(profile.role)) {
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

    const imageFile = form.get('image_file');
    if (!(imageFile instanceof File) || imageFile.size === 0) {
      return redirectAdminLogistics({ error: 'Foto barang logistik wajib diunggah.' });
    }

    const uploadedImg = await uploadPrivateMediaImage(supabase, imageFile, 'logistics');
    if (uploadedImg.error) {
      return redirectAdminLogistics({ error: uploadedImg.error });
    }

    let videoUrl: string | null = null;
    const videoFile = form.get('video_file');
    if (videoFile instanceof File && videoFile.size > 0) {
      const uploadedVid = await uploadPrivateMediaVideo(supabase, videoFile, 'logistics');
      if (uploadedVid.error) {
        return redirectAdminLogistics({ error: uploadedVid.error });
      }
      videoUrl = uploadedVid.url;
    }

    const { error } = await supabase.from('logistics_items').insert({
      name,
      category,
      condition,
      description,
      image_url: uploadedImg.url,
      video_url: videoUrl,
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

    const { data: existingItem } = await supabase
      .from('logistics_items')
      .select('image_url, video_url')
      .eq('id', itemId)
      .maybeSingle();

    const { error } = await supabase.from('logistics_items').delete().eq('id', itemId);
    if (error) {
      return redirectAdminLogistics({ error: `Gagal menghapus barang: ${error.message}` });
    }

    await Promise.all([
      deleteStorageObjectSafe(supabase, existingItem?.image_url as string | null | undefined),
      deleteStorageObjectSafe(supabase, existingItem?.video_url as string | null | undefined),
    ]);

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

      // Guard loan state transition first to prevent double stock deduction on concurrent approvals
      const { data: claimedLoan, error: claimErr } = await supabase
        .from('logistics_loans')
        .update({
          status: 'approved',
          admin_note: adminNote,
          reviewed_by: profile.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', loan.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();

      if (claimErr) {
        return redirectAdminLogistics({ error: `Gagal memperbarui status peminjaman: ${claimErr.message}` });
      }
      if (!claimedLoan) {
        return redirectAdminLogistics({ error: 'Pengajuan peminjaman sudah diproses oleh admin lain.' });
      }

      const nextAvail = calculateNextAvailableQuantity(
        item.total_quantity,
        item.available_quantity,
        -loan.quantity,
      );

      // Optimistic concurrency check on available_quantity
      const { data: updatedItem, error: stockErr } = await supabase
        .from('logistics_items')
        .update({ available_quantity: nextAvail, updated_at: new Date().toISOString() })
        .eq('id', item.id)
        .eq('available_quantity', item.available_quantity)
        .select('id')
        .maybeSingle();

      if (stockErr || !updatedItem) {
        // Roll back loan status to pending if stock changed concurrently
        await supabase
          .from('logistics_loans')
          .update({ status: 'pending', reviewed_by: null, reviewed_at: null })
          .eq('id', loan.id);
        return redirectAdminLogistics({
          error: stockErr
            ? `Gagal memperbarui stok: ${stockErr.message}`
            : 'Stok barang berubah bersamaan. Silakan muat ulang dan coba lagi.',
        });
      }

      return redirectAdminLogistics({
        notice: 'Peminjaman disetujui dan stok tersedia otomatis dikurangi.',
      });
    }

    const { data: rejectedLoan, error: updErr } = await supabase
      .from('logistics_loans')
      .update({
        status: decision,
        admin_note: adminNote,
        reviewed_by: profile.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', loan.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();

    if (updErr) {
      return redirectAdminLogistics({ error: `Gagal memperbarui status peminjaman: ${updErr.message}` });
    }
    if (!rejectedLoan) {
      return redirectAdminLogistics({ error: 'Pengajuan peminjaman sudah diproses oleh admin lain.' });
    }

    return redirectAdminLogistics({
      notice: 'Pengajuan peminjaman ditolak.',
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

    // Atomically claim the approved -> returned transition first to prevent double stock restoration
    const { data: returnedLoan, error } = await supabase
      .from('logistics_loans')
      .update({
        status: 'returned',
        returned_at: new Date().toISOString(),
      })
      .eq('id', loan.id)
      .eq('status', 'approved')
      .select('id')
      .maybeSingle();

    if (error) {
      return redirectAdminLogistics({ error: `Gagal menandai pengembalian: ${error.message}` });
    }
    if (!returnedLoan) {
      return redirectAdminLogistics({ error: 'Pengembalian sudah ditandai sebelumnya.' });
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

    return redirectAdminLogistics({
      notice: 'Barang ditandai sudah dikembalikan dan stok tersedia otomatis dipulihkan.',
    });
  }

  return redirectAdminLogistics({ error: 'Aksi logistik tidak dikenali.' });
};
