import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import { recordResidentChangeLog } from '../../../lib/history';
import { validateMediaMagicBytes } from '../../../lib/media';
import { createSupabaseServerClient } from '../../../lib/supabase';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VALID_DOC_TYPES = new Set(['ktp', 'kk', 'photo']);
const MAX_DOC_BYTES = 2 * 1024 * 1024; // 2 MB

function redirectProfil(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/profil?${qs}` },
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
    return redirectProfil({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const docType = String(form.get('doc_type') ?? '');
  const file = form.get('document_file');

  if (!VALID_DOC_TYPES.has(docType)) {
    return redirectProfil({ error: 'Jenis dokumen tidak valid.' });
  }
  if (!(file instanceof File) || file.size === 0) {
    return redirectProfil({ error: 'Pilih file foto terlebih dahulu.' });
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return redirectProfil({ error: 'Format file harus JPG, PNG, atau WebP.' });
  }
  if (file.size > MAX_DOC_BYTES) {
    return redirectProfil({ error: 'Ukuran file maksimal 2 MB.' });
  }

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const storagePath = `${house.id}/${docType}.${ext}`;
  const buffer = new Uint8Array(await file.arrayBuffer());

  if (!validateMediaMagicBytes(buffer, file.type)) {
    return redirectProfil({
      error: 'Isi file tidak valid atau tidak sesuai dengan format JPG, PNG, atau WebP.',
    });
  }

  const { data: existingDoc } = await supabase
    .from('resident_documents')
    .select('storage_path')
    .eq('house_id', house.id)
    .eq('doc_type', docType)
    .maybeSingle();

  const { error: uploadErr } = await supabase.storage
    .from('resident-documents')
    .upload(storagePath, buffer, {
      contentType: file.type,
      upsert: true,
    });

  if (uploadErr) {
    return redirectProfil({ error: `Gagal mengunggah dokumen privat: ${uploadErr.message}` });
  }

  const { error: metaErr } = await supabase.from('resident_documents').upsert(
    {
      house_id: house.id,
      uploaded_by: profile.id,
      doc_type: docType,
      storage_path: storagePath,
      file_name: file.name.slice(0, 120),
      mime_type: file.type,
      file_size_bytes: file.size,
      verification_status: 'pending',
      verified_by: null,
      verified_at: null,
      notes: '',
    },
    { onConflict: 'house_id,doc_type' },
  );

  if (metaErr) {
    return redirectProfil({ error: `Gagal menyimpan catatan dokumen: ${metaErr.message}` });
  }

  if (existingDoc?.storage_path && existingDoc.storage_path !== storagePath) {
    await supabase.storage.from('resident-documents').remove([existingDoc.storage_path as string]);
  }

  const label = docType === 'ktp' ? 'KTP' : docType === 'kk' ? 'Kartu Keluarga' : 'Foto Profil';
  await recordResidentChangeLog(supabase, {
    houseId: house.id,
    actorId: profile.id,
    category: 'dokumen',
    action: 'upload_document',
    summary: `Mengunggah atau memperbarui dokumen ${label} unit ${house.display_label}.`,
    afterData: { doc_type: docType, file_size_bytes: file.size },
  });

  return redirectProfil({
    notice: `${label} berhasil diunggah ke ruang penyimpanan privat.`,
  });
};
