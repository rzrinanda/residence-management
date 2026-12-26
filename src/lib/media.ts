import type { SupabaseClient } from '@supabase/supabase-js';

export const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const ALLOWED_VIDEO_TYPES = new Set(['video/mp4', 'video/webm']);
export const MAX_MEDIA_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_MEDIA_VIDEO_BYTES = 20 * 1024 * 1024; // 20 MB

export const PRIVATE_MEDIA_BUCKET = 'private-media';
export const PUBLIC_BRANDING_BUCKET = 'public-media';

export type PrivateMediaImageFolder =
  | 'announcements'
  | 'committee'
  | 'tasks'
  | 'logistics'
  | 'avatars'
  | 'expenses';

export type PrivateMediaVideoFolder = 'announcements' | 'tasks' | 'logistics';

const ALLOWED_PRIVATE_FOLDERS = new Set<string>([
  'announcements',
  'committee',
  'tasks',
  'logistics',
  'avatars',
  'expenses',
]);

const SAFE_MEDIA_PATH_RE = /^[a-z0-9_-]+\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp|mp4|webm)$/;

/**
 * Verifies the actual binary magic bytes of an uploaded file against its declared MIME type
 * so attackers cannot spoof Content-Type headers with HTML, SVG, or script payloads.
 */
export function validateMediaMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.length < 12) return false;

  if (mimeType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (mimeType === 'image/png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (mimeType === 'image/webp') {
    // RIFF....WEBP
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }

  if (mimeType === 'video/mp4') {
    // ISO Base Media File Format: 'ftyp' at bytes 4..7
    return bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
  }

  if (mimeType === 'video/webm') {
    // EBML header: 1A 45 DF A3
    return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  }

  return false;
}

export function isSafeMediaPath(rawPath: string): boolean {
  if (!rawPath || rawPath.includes('..') || rawPath.includes('\0') || rawPath.startsWith('/')) {
    return false;
  }
  if (!SAFE_MEDIA_PATH_RE.test(rawPath)) {
    return false;
  }
  const folder = rawPath.split('/')[0];
  return ALLOWED_PRIVATE_FOLDERS.has(folder);
}

export function buildPrivateMediaProxyUrl(storagePath: string): string {
  return `/api/media?path=${encodeURIComponent(storagePath)}`;
}

export function getContentTypeFromPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  return 'image/jpeg';
}

/**
 * Extracts a clean relative storage path from either:
 * - proxy URL: /api/media?path=avatars%2F123.jpg
 * - legacy Supabase public URL: https://<ref>.supabase.co/storage/v1/object/public/public-media/avatars/123.jpg
 * - raw storage path: avatars/123.jpg
 */
export function extractStoragePathFromUrlOrPath(
  raw: string | null | undefined,
): { bucket: 'private-media' | 'public-media'; path: string } | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/api/media?')) {
    try {
      const parsed = new URL(trimmed, 'http://localhost');
      const p = parsed.searchParams.get('path') ?? '';
      if (isSafeMediaPath(p)) {
        return { bucket: PRIVATE_MEDIA_BUCKET, path: p };
      }
      return null;
    } catch {
      return null;
    }
  }

  const pubMarker = '/storage/v1/object/public/public-media/';
  const pubIdx = trimmed.indexOf(pubMarker);
  if (pubIdx !== -1) {
    const p = decodeURIComponent(trimmed.slice(pubIdx + pubMarker.length).split('?')[0]);
    if (isSafeMediaPath(p)) {
      return { bucket: PUBLIC_BRANDING_BUCKET, path: p };
    }
    return null;
  }

  if (isSafeMediaPath(trimmed)) {
    return { bucket: PRIVATE_MEDIA_BUCKET, path: trimmed };
  }

  return null;
}

export async function deleteStorageObjectSafe(
  supabase: SupabaseClient,
  rawUrlOrPath: string | null | undefined,
): Promise<void> {
  const extracted = extractStoragePathFromUrlOrPath(rawUrlOrPath);
  if (!extracted) return;
  try {
    await supabase.storage.from(extracted.bucket).remove([extracted.path]);
  } catch {
    // Best-effort cleanup; never crash request if old object is already absent
  }
}

export async function uploadPrivateMediaImage(
  supabase: SupabaseClient,
  file: File,
  folder: PrivateMediaImageFolder,
): Promise<{ url: string | null; path: string | null; error: string | null }> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return { url: null, path: null, error: 'Format gambar harus JPG, PNG, atau WebP.' };
  }
  if (file.size > MAX_MEDIA_IMAGE_BYTES) {
    return { url: null, path: null, error: 'Ukuran gambar maksimal 2 MB.' };
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  if (!validateMediaMagicBytes(buffer, file.type)) {
    return {
      url: null,
      path: null,
      error: 'Isi file gambar tidak valid atau tidak sesuai dengan format JPG, PNG, atau WebP.',
    };
  }

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const fileName = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from(PRIVATE_MEDIA_BUCKET)
    .upload(fileName, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadErr) {
    return { url: null, path: null, error: `Gagal mengunggah gambar: ${uploadErr.message}` };
  }

  return {
    url: buildPrivateMediaProxyUrl(fileName),
    path: fileName,
    error: null,
  };
}

export async function uploadPrivateMediaVideo(
  supabase: SupabaseClient,
  file: File,
  folder: PrivateMediaVideoFolder,
): Promise<{ url: string | null; path: string | null; error: string | null }> {
  if (!ALLOWED_VIDEO_TYPES.has(file.type)) {
    return { url: null, path: null, error: 'Format video harus MP4 atau WebM.' };
  }
  if (file.size > MAX_MEDIA_VIDEO_BYTES) {
    return { url: null, path: null, error: 'Ukuran video maksimal 20 MB.' };
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  if (!validateMediaMagicBytes(buffer, file.type)) {
    return {
      url: null,
      path: null,
      error: 'Isi file video tidak valid atau tidak sesuai dengan format MP4 atau WebM.',
    };
  }

  const ext = file.type === 'video/webm' ? 'webm' : 'mp4';
  const fileName = `${folder}/video-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from(PRIVATE_MEDIA_BUCKET)
    .upload(fileName, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadErr) {
    return { url: null, path: null, error: `Gagal mengunggah video: ${uploadErr.message}` };
  }

  return {
    url: buildPrivateMediaProxyUrl(fileName),
    path: fileName,
    error: null,
  };
}

/**
 * Strictly for pre-login branding assets (logo and login page background) that must render before authentication.
 */
export async function uploadPublicMediaImage(
  supabase: SupabaseClient,
  file: File,
  folder: 'branding',
): Promise<{ url: string | null; error: string | null }> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return { url: null, error: 'Format gambar harus JPG, PNG, atau WebP.' };
  }
  if (file.size > MAX_MEDIA_IMAGE_BYTES) {
    return { url: null, error: 'Ukuran gambar maksimal 2 MB.' };
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  if (!validateMediaMagicBytes(buffer, file.type)) {
    return {
      url: null,
      error: 'Isi file gambar tidak valid atau tidak sesuai dengan format JPG, PNG, atau WebP.',
    };
  }

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const fileName = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from(PUBLIC_BRANDING_BUCKET)
    .upload(fileName, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadErr) {
    return { url: null, error: `Gagal mengunggah gambar: ${uploadErr.message}` };
  }

  const { data } = supabase.storage.from(PUBLIC_BRANDING_BUCKET).getPublicUrl(fileName);
  return { url: data.publicUrl, error: null };
}
