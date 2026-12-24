import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../../lib/supabase';

export const GET: APIRoute = async ({ params, request, cookies, locals }) => {
  if (!locals.session.profile) {
    return new Response('Silakan masuk terlebih dahulu.', { status: 401 });
  }

  const paymentId = params.id;
  if (!paymentId) {
    return new Response('ID pembayaran tidak valid.', { status: 400 });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return new Response('Konfigurasi server belum siap.', { status: 500 });
  }

  const { data: payment } = await supabase
    .from('payments')
    .select('proof_storage_path')
    .eq('id', paymentId)
    .maybeSingle();

  if (!payment?.proof_storage_path) {
    return new Response('Bukti pembayaran tidak ditemukan atau Anda tidak memiliki akses.', { status: 404 });
  }

  const { data: signed, error } = await supabase.storage
    .from('payment-proofs')
    .createSignedUrl(payment.proof_storage_path as string, 300);

  if (error || !signed?.signedUrl) {
    return new Response('Gagal membuat tautan pratinjau bukti bayar.', { status: 500 });
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: signed.signedUrl,
      'Cache-Control': 'no-store, max-age=0',
    },
  });
};
