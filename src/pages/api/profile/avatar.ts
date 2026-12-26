import type { APIRoute } from 'astro';
import { isAdminRole } from '../../../lib/auth';
import { isSameOriginPost } from '../../../lib/domain';
import { recordResidentChangeLog } from '../../../lib/history';
import { deleteStorageObjectSafe, uploadPrivateMediaImage } from '../../../lib/media';
import { createSupabaseAdminClient, createSupabaseServerClient } from '../../../lib/supabase';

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

  const { profile, house, houseRole } = locals.session;
  if (!profile) {
    return new Response(null, { status: 303, headers: { Location: '/login' } });
  }
  if (!isAdminRole(profile.role) && houseRole !== 'head') {
    return redirectProfil({
      error: 'Hanya Kepala Keluarga yang dapat mengunggah foto profil Kepala Keluarga.',
    });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  const admin = createSupabaseAdminClient();
  if (!supabase || !admin) {
    return redirectProfil({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const file = form.get('avatar_file');
  if (!(file instanceof File) || file.size === 0) {
    return redirectProfil({ error: 'Pilih file foto Kepala Keluarga terlebih dahulu (JPG/PNG/WebP).' });
  }

  const { data: existingProfile } = await admin
    .from('profiles')
    .select('pending_avatar_url')
    .eq('id', profile.id)
    .maybeSingle();

  const uploaded = await uploadPrivateMediaImage(admin, file, 'avatars');
  if (uploaded.error || !uploaded.url) {
    return redirectProfil({ error: uploaded.error ?? 'Gagal mengunggah foto Kepala Keluarga.' });
  }

  // Only sets pending_avatar_url + status 'pending'; active avatar_url is NEVER changed until Admin approves
  const { error } = await admin
    .from('profiles')
    .update({
      pending_avatar_url: uploaded.url,
      avatar_status: 'pending',
      avatar_rejection_reason: '',
    })
    .eq('id', profile.id);

  if (error) {
    await deleteStorageObjectSafe(admin, uploaded.url);
    return redirectProfil({ error: `Gagal menyimpan pengajuan foto: ${error.message}` });
  }

  if (existingProfile?.pending_avatar_url && existingProfile.pending_avatar_url !== uploaded.url) {
    await deleteStorageObjectSafe(admin, existingProfile.pending_avatar_url as string);
  }

  if (house) {
    await recordResidentChangeLog(supabase, {
      houseId: house.id,
      actorId: profile.id,
      category: 'profil',
      action: 'avatar_upload',
      summary: 'Mengunggah foto Kepala Keluarga (menunggu persetujuan Admin)',
      afterData: { avatar_status: 'pending' },
    });
  }

  return redirectProfil({
    notice: 'Foto Kepala Keluarga berhasil diunggah dan menunggu persetujuan Admin sebelum diterapkan.',
  });
};
