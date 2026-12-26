import type { APIRoute } from 'astro';
import { isAdminRole } from '../../lib/auth';
import {
  buildPrivateMediaProxyUrl,
  getContentTypeFromPath,
  isSafeMediaPath,
  PRIVATE_MEDIA_BUCKET,
  PUBLIC_BRANDING_BUCKET,
} from '../../lib/media';
import { createSupabaseAdminClient } from '../../lib/supabase';

/**
 * Authenticated server-side media streaming proxy for all internal residence media.
 * Prevents direct unauthenticated access ("diambil dari belakang") and enforces
 * per-folder authorization (e.g. draft announcements & pending avatars restricted to owner/admin).
 */
export const GET: APIRoute = async ({ locals, url }) => {
  const { profile } = locals.session;
  if (!profile) {
    return new Response('Akses ditolak. Silakan masuk terlebih dahulu.', { status: 401 });
  }

  const rawPath = String(url.searchParams.get('path') ?? '').trim();
  if (!isSafeMediaPath(rawPath)) {
    return new Response('Path media tidak valid.', { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return new Response('Konfigurasi server belum siap.', { status: 500 });
  }

  const isAdmin = isAdminRole(profile.role);
  const folder = rawPath.split('/')[0];
  const proxyUrl = buildPrivateMediaProxyUrl(rawPath);

  if (!isAdmin) {
    if (folder === 'avatars') {
      // Non-admins may only view approved avatars or their own pending avatar
      const { data: avatarMatch } = await admin
        .from('profiles')
        .select('id, avatar_url, pending_avatar_url')
        .or(`avatar_url.eq.${proxyUrl},pending_avatar_url.eq.${proxyUrl}`)
        .maybeSingle();

      if (!avatarMatch) {
        return new Response('Media tidak ditemukan atau tidak memiliki izin akses.', { status: 404 });
      }
      const isApprovedPublicAvatar = avatarMatch.avatar_url === proxyUrl;
      const isOwnPendingAvatar =
        avatarMatch.pending_avatar_url === proxyUrl && avatarMatch.id === profile.id;

      if (!isApprovedPublicAvatar && !isOwnPendingAvatar) {
        return new Response('Anda tidak memiliki izin melihat foto yang belum disetujui.', {
          status: 403,
        });
      }
    } else if (folder === 'announcements') {
      // Non-admins may only view media attached to published announcements (or legacy expense receipts)
      const [{ data: pubAnn }, { data: expReceipt }] = await Promise.all([
        admin
          .from('announcements')
          .select('id')
          .eq('is_published', true)
          .or(`image_url.eq.${proxyUrl},video_url.eq.${proxyUrl}`)
          .maybeSingle(),
        admin
          .from('expenses')
          .select('id')
          .eq('receipt_image_url', proxyUrl)
          .maybeSingle(),
      ]);

      if (!pubAnn && !expReceipt) {
        return new Response('Media tidak ditemukan atau belum dipublikasikan.', { status: 404 });
      }
    }
  }

  // Download from private-media first; fall back to legacy public-media only if migrating older objects
  let { data: blob, error } = await admin.storage.from(PRIVATE_MEDIA_BUCKET).download(rawPath);
  if (error || !blob) {
    const legacy = await admin.storage.from(PUBLIC_BRANDING_BUCKET).download(rawPath);
    blob = legacy.data;
    error = legacy.error;
  }

  if (error || !blob) {
    return new Response('Media tidak ditemukan.', { status: 404 });
  }

  const contentType = getContentTypeFromPath(rawPath);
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
