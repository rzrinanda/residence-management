import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import { deleteStorageObjectSafe, uploadPrivateMediaImage } from '../../../lib/media';
import { createSupabaseServerClient } from '../../../lib/supabase';

function redirectPengurus(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/pengurus?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  if (!locals.session.profile || !isAdminRole(locals.session.profile.role)) {
    return new Response(null, { status: 303, headers: { Location: '/login' } });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return redirectPengurus({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const action = String(form.get('action') ?? '');

  if (action === 'update_profile') {
    const period_label = String(form.get('period_label') ?? '').trim().slice(0, 80);
    const vision = String(form.get('vision') ?? '').trim().slice(0, 1000);
    const mission = String(form.get('mission') ?? '').trim().slice(0, 2000);
    const about = String(form.get('about') ?? '').trim().slice(0, 2000);
    const contact_info = String(form.get('contact_info') ?? '').trim().slice(0, 500);

    const payload: Record<string, string | null> = {
      period_label: period_label || 'Periode 2026 - 2029',
      vision,
      mission,
      about,
      contact_info,
    };

    const bannerFile = form.get('banner_file');
    let previousBannerUrl: string | null = null;
    if (bannerFile instanceof File && bannerFile.size > 0) {
      const { data: currentComm } = await supabase
        .from('committee_profile')
        .select('banner_image_url')
        .eq('id', 1)
        .maybeSingle();
      previousBannerUrl = (currentComm?.banner_image_url as string | null) ?? null;

      const uploaded = await uploadPrivateMediaImage(supabase, bannerFile, 'committee');
      if (uploaded.error) {
        return redirectPengurus({ error: uploaded.error });
      }
      payload.banner_image_url = uploaded.url;
    }

    const { error } = await supabase.from('committee_profile').update(payload).eq('id', 1);
    if (error) {
      return redirectPengurus({ error: `Gagal menyimpan informasi kepengurusan: ${error.message}` });
    }

    if (previousBannerUrl && payload.banner_image_url && previousBannerUrl !== payload.banner_image_url) {
      await deleteStorageObjectSafe(supabase, previousBannerUrl);
    }

    return redirectPengurus({ notice: 'Informasi kepengurusan dan visi misi berhasil diperbarui.' });
  }

  if (action === 'add_member') {
    const profile_id = String(form.get('profile_id') ?? '').trim();
    const position_title = String(form.get('position_title') ?? '').trim().slice(0, 100);
    const sort_order = Number.parseInt(String(form.get('sort_order') ?? '10'), 10);
    const bio = String(form.get('bio') ?? '').trim().slice(0, 300);

    if (!profile_id || position_title.length < 2) {
      return redirectPengurus({ error: 'Pilih warga terdaftar dan isi nama jabatan.' });
    }

    const { data: targetResident } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', profile_id)
      .eq('role', 'user')
      .eq('is_active', true)
      .maybeSingle();

    if (!targetResident) {
      return redirectPengurus({
        error: 'Hanya warga terdaftar non-admin yang dapat ditambahkan ke struktur kepengurusan.',
      });
    }

    const { error } = await supabase.from('committee_members').upsert(
      {
        profile_id,
        position_title,
        sort_order: Number.isFinite(sort_order) ? Math.max(0, Math.min(999, sort_order)) : 10,
        bio,
      },
      { onConflict: 'profile_id' },
    );

    if (error) {
      return redirectPengurus({ error: `Gagal menyimpan pengurus: ${error.message}` });
    }

    return redirectPengurus({ notice: `Jabatan ${position_title} berhasil disimpan dan disinkronkan.` });
  }

  if (action === 'remove_member') {
    const memberId = String(form.get('member_id') ?? '');
    if (!memberId) {
      return redirectPengurus({ error: 'ID pengurus tidak valid.' });
    }

    const { error } = await supabase.from('committee_members').delete().eq('id', memberId);
    if (error) {
      return redirectPengurus({ error: 'Gagal menghapus pengurus dari struktur.' });
    }

    return redirectPengurus({ notice: 'Pengurus dihapus dari struktur kepengurusan.' });
  }

  return redirectPengurus({ error: 'Aksi kepengurusan tidak dikenali.' });
};
