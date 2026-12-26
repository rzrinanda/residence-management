import type { APIRoute } from 'astro';
import { getContentTypeFromPath } from '../../../lib/media';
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

  // RLS enforces that only the house's members or Admin can read this row
  const { data: doc, error } = await supabase
    .from('resident_documents')
    .select('storage_path, mime_type')
    .eq('id', docId)
    .maybeSingle();

  if (error || !doc?.storage_path) {
    return new Response('Dokumen tidak ditemukan atau Anda tidak memiliki izin akses.', { status: 404 });
  }

  // Stream binary directly through the authenticated server instead of redirecting to a Signed URL
  const { data: blob, error: dlErr } = await supabase.storage
    .from('resident-documents')
    .download(doc.storage_path as string);

  if (dlErr || !blob) {
    return new Response('Gagal memuat dokumen privat.', { status: 500 });
  }

  const contentType = getContentTypeFromPath(doc.storage_path as string);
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
