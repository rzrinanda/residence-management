import type { SupabaseClient } from '@supabase/supabase-js';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_VIDEO_TYPES = new Set(['video/mp4', 'video/webm']);
const MAX_PUBLIC_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_PUBLIC_VIDEO_BYTES = 20 * 1024 * 1024; // 20 MB

export async function uploadPublicMediaImage(
  supabase: SupabaseClient,
  file: File,
  folder: 'announcements' | 'committee' | 'tasks' | 'logistics' | 'branding' | 'avatars',
): Promise<{ url: string | null; error: string | null }> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return { url: null, error: 'Format gambar harus JPG, PNG, atau WebP.' };
  }
  if (file.size > MAX_PUBLIC_IMAGE_BYTES) {
    return { url: null, error: 'Ukuran gambar maksimal 2 MB.' };
  }

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const fileName = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const buffer = new Uint8Array(await file.arrayBuffer());

  const { error: uploadErr } = await supabase.storage
    .from('public-media')
    .upload(fileName, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadErr) {
    return { url: null, error: `Gagal mengunggah gambar: ${uploadErr.message}` };
  }

  const { data } = supabase.storage.from('public-media').getPublicUrl(fileName);
  return { url: data.publicUrl, error: null };
}

export async function uploadPublicMediaVideo(
  supabase: SupabaseClient,
  file: File,
  folder: 'announcements' | 'tasks' | 'logistics',
): Promise<{ url: string | null; error: string | null }> {
  if (!ALLOWED_VIDEO_TYPES.has(file.type)) {
    return { url: null, error: 'Format video harus MP4 atau WebM.' };
  }
  if (file.size > MAX_PUBLIC_VIDEO_BYTES) {
    return { url: null, error: 'Ukuran video maksimal 20 MB.' };
  }

  const ext = file.type === 'video/webm' ? 'webm' : 'mp4';
  const fileName = `${folder}/video-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const buffer = new Uint8Array(await file.arrayBuffer());

  const { error: uploadErr } = await supabase.storage
    .from('public-media')
    .upload(fileName, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadErr) {
    return { url: null, error: `Gagal mengunggah video: ${uploadErr.message}` };
  }

  const { data } = supabase.storage.from('public-media').getPublicUrl(fileName);
  return { url: data.publicUrl, error: null };
}
