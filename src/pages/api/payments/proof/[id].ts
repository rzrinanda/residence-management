import type { APIRoute } from 'astro';
import { getContentTypeFromPath } from '../../../../lib/media';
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

  // Stream binary directly through the authenticated server instead of redirecting to a Signed URL
  const { data: blob, error } = await supabase.storage
    .from('payment-proofs')
    .download(payment.proof_storage_path as string);

  if (error || !blob) {
    return new Response('Gagal memuat bukti pembayaran.', { status: 500 });
  }

  const contentType = getContentTypeFromPath(payment.proof_storage_path as string);
  const buffer = await blob.arrayBuffer();

  return new Response(buffer, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': 'inline',
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
};
