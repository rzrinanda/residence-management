import type { APIRoute } from 'astro';
import { isSuperAdminRole } from '../../../lib/auth';
import { invalidateBrandingCache } from '../../../lib/branding';
import { isSameOriginPost } from '../../../lib/domain';
import { uploadPublicMediaImage } from '../../../lib/media';
import { createSupabaseServerClient } from '../../../lib/supabase';

function redirectConfig(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/menu-config?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  const { profile } = locals.session;
  if (!profile || !isSuperAdminRole(profile.role)) {
    return new Response('Akses khusus Superadmin.', { status: 403 });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return redirectConfig({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const action = String(form.get('action') ?? 'upload_branding');

  if (action === 'reset_logo') {
    const { error } = await supabase
      .from('app_settings')
      .update({ custom_logo_url: null })
      .eq('id', 1);

    if (error) {
      return redirectConfig({ error: `Gagal mengembalikan logo bawaan: ${error.message}` });
    }
    invalidateBrandingCache();
    return redirectConfig({ notice: 'Logo dikembalikan ke logo bawaan GVUB LCS.' });
  }

  if (action === 'reset_login_bg') {
    const { error } = await supabase
      .from('app_settings')
      .update({ login_bg_url: null })
      .eq('id', 1);

    if (error) {
      return redirectConfig({ error: `Gagal menghapus background login: ${error.message}` });
    }
    invalidateBrandingCache();
    return redirectConfig({ notice: 'Background halaman login dikembalikan ke tampilan bawaan.' });
  }

  const logoFile = form.get('logo_file');
  const bgFile = form.get('login_bg_file');
  const hasLogo = logoFile instanceof File && logoFile.size > 0;
  const hasBg = bgFile instanceof File && bgFile.size > 0;

  if (!hasLogo && !hasBg) {
    return redirectConfig({
      error: 'Pilih minimal satu file gambar (Logo atau Background Login) untuk diunggah.',
    });
  }

  const updates: Record<string, string> = {};

  if (hasLogo) {
    const uploadedLogo = await uploadPublicMediaImage(supabase, logoFile, 'branding');
    if (uploadedLogo.error || !uploadedLogo.url) {
      return redirectConfig({ error: uploadedLogo.error ?? 'Gagal mengunggah logo.' });
    }
    updates.custom_logo_url = uploadedLogo.url;
  }

  if (hasBg) {
    const uploadedBg = await uploadPublicMediaImage(supabase, bgFile, 'branding');
    if (uploadedBg.error || !uploadedBg.url) {
      return redirectConfig({ error: uploadedBg.error ?? 'Gagal mengunggah background login.' });
    }
    updates.login_bg_url = uploadedBg.url;
  }

  const { error } = await supabase
    .from('app_settings')
    .update(updates)
    .eq('id', 1);

  if (error) {
    return redirectConfig({ error: `Gagal menyimpan tampilan branding: ${error.message}` });
  }

  invalidateBrandingCache();
  return redirectConfig({
    notice: 'Tampilan logo dan/atau background halaman login berhasil diperbarui.',
  });
};
