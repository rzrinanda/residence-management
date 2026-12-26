import type { APIRoute } from 'astro';
import { parseTransferDateTimeInput } from '../../../lib/billing';
import { isSameOriginPost } from '../../../lib/domain';
import { validateMediaMagicBytes } from '../../../lib/media';
import { createSupabaseServerClient } from '../../../lib/supabase';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_PROOF_BYTES = 2 * 1024 * 1024;

function redirectPembayaran(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/pembayaran?${qs}` },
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
    return redirectPembayaran({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const billingItemId = String(form.get('billing_item_id') ?? '').trim();
  const bankAccountId = String(form.get('bank_account_id') ?? '').trim() || null;
  const senderName = String(form.get('sender_name') ?? '').trim().slice(0, 120);
  const transferDate = parseTransferDateTimeInput(String(form.get('transfer_date') ?? ''));
  const proofFile = form.get('proof_file');

  if (!billingItemId) {
    return redirectPembayaran({ error: 'Pilih tagihan yang akan dibayar.' });
  }
  if (!(proofFile instanceof File) || proofFile.size === 0) {
    return redirectPembayaran({ error: 'Unggah foto bukti transfer terlebih dahulu.' });
  }
  if (!ALLOWED_TYPES.has(proofFile.type)) {
    return redirectPembayaran({ error: 'Format bukti transfer harus JPG, PNG, atau WebP.' });
  }
  if (proofFile.size > MAX_PROOF_BYTES) {
    return redirectPembayaran({ error: 'Ukuran bukti transfer maksimal 2 MB.' });
  }

  // Verify the billing item belongs to this house and is unpaid or rejected
  const { data: bill } = await supabase
    .from('billing_items')
    .select('id, house_id, total_amount, status')
    .eq('id', billingItemId)
    .eq('house_id', house.id)
    .maybeSingle();

  if (!bill) {
    return redirectPembayaran({ error: 'Tagihan tidak ditemukan untuk unit rumah Anda.' });
  }
  if (bill.status === 'paid') {
    return redirectPembayaran({ error: 'Tagihan ini sudah berstatus Lunas.' });
  }
  if (bill.status === 'pending_verification') {
    return redirectPembayaran({ error: 'Bukti transfer untuk tagihan ini sudah dikirim dan sedang menunggu konfirmasi Admin.' });
  }

  const ext = proofFile.type === 'image/png' ? 'png' : proofFile.type === 'image/webp' ? 'webp' : 'jpg';
  const storagePath = `${house.id}/proof-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const buffer = new Uint8Array(await proofFile.arrayBuffer());

  if (!validateMediaMagicBytes(buffer, proofFile.type)) {
    return redirectPembayaran({
      error: 'Isi file bukti transfer tidak valid atau tidak sesuai dengan format JPG, PNG, atau WebP.',
    });
  }

  const { error: uploadErr } = await supabase.storage
    .from('payment-proofs')
    .upload(storagePath, buffer, { contentType: proofFile.type, upsert: false });

  if (uploadErr) {
    return redirectPembayaran({ error: `Gagal mengunggah bukti transfer: ${uploadErr.message}` });
  }

  const { error: payErr } = await supabase.from('payments').insert({
    billing_item_id: bill.id,
    house_id: house.id,
    submitted_by: profile.id,
    bank_account_id: bankAccountId,
    amount_paid: bill.total_amount,
    proof_storage_path: storagePath,
    transfer_date: transferDate,
    sender_name: senderName || profile.full_name || house.display_label,
    status: 'pending_verification',
  });

  if (payErr) {
    // Clean up orphaned proof upload when DB insert fails (e.g. duplicate submission race)
    await supabase.storage.from('payment-proofs').remove([storagePath]);
    if (payErr.code === '23505') {
      return redirectPembayaran({
        error: 'Bukti transfer untuk tagihan ini sudah dikirim sebelumnya dan sedang menunggu konfirmasi Admin.',
      });
    }
    return redirectPembayaran({ error: `Gagal menyimpan pembayaran: ${payErr.message}` });
  }

  const { error: billErr } = await supabase
    .from('billing_items')
    .update({ status: 'pending_verification' })
    .eq('id', bill.id)
    .eq('house_id', house.id);

  if (billErr) {
    return redirectPembayaran({
      error: `Bukti transfer tersimpan, tetapi status tagihan gagal diperbarui: ${billErr.message}`,
    });
  }

  return redirectPembayaran({
    notice: 'Bukti pembayaran berhasil dikirim. Menunggu konfirmasi dari Admin pengurus.',
  });
};
