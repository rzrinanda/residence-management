import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase';

export const GET: APIRoute = async ({ params, request, cookies, locals }) => {
  if (!locals.session.profile) {
    return new Response('Akses ditolak. Silakan masuk terlebih dahulu.', { status: 401 });
  }

  const docId = params.id;
  if (!docId) {
    return new Response('ID dokumen tidak valid.', { status: 400 });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return new Response('Konfigurasi server belum siap.', { status: 500 });
  }

  // RLS enforces that only the house's Head of Household or Admin can read this row
  const { data: doc, error } = await supabase
    .from('resident_documents')
    .select('storage_path')
    .eq('id', docId)
    .maybeSingle();

  if (error || !doc) {
    return new Response('Dokumen tidak ditemukan atau Anda tidak memiliki izin akses.', { status: 404 });
  }

  // Generate short-lived 5-minute Signed URL from private bucket
  const { data: signed, error: signErr } = await supabase.storage
    .from('resident-documents')
    .createSignedUrl(doc.storage_path as string, 300);

  if (signErr || !signed?.signedUrl) {
    return new Response('Gagal membuat tautan pratinjau sementara.', { status: 500 });
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: signed.signedUrl,
      'Cache-Control': 'no-store, max-age=0',
    },
  });
};
