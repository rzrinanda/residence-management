import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import { createSupabaseServerClient } from '../../../lib/supabase';

export const POST: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }
  if (!locals.session.profile || locals.session.profile.role !== 'admin') {
    return new Response(null, { status: 303, headers: { Location: '/admin/login' } });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return new Response(null, {
      status: 303,
      headers: { Location: '/admin/keuangan?error=Koneksi+Supabase+belum+siap' },
    });
  }

  const form = await request.formData();
  const settingType = String(form.get('setting_type') ?? 'arrears_mode');

  if (settingType === 'max_users_per_house') {
    const rawMax = Number.parseInt(String(form.get('max_users_per_house') ?? '2'), 10);
    const maxUsers = Number.isFinite(rawMax) ? Math.max(1, Math.min(10, rawMax)) : 2;

    const { error } = await supabase
      .from('app_settings')
      .update({ max_users_per_house: maxUsers })
      .eq('id', 1);

    if (error) {
      return new Response(null, {
        status: 303,
        headers: { Location: `/admin/pendaftaran?error=${encodeURIComponent(error.message)}` },
      });
    }

    return new Response(null, {
      status: 303,
      headers: {
        Location: `/admin/pendaftaran?notice=${encodeURIComponent(`Batas maksimal user per rumah diperbarui menjadi ${maxUsers} user.`)}`,
      },
    });
  }

  const mode =
    String(form.get('arrears_visibility_mode') ?? 'private_only') === 'all_residents'
      ? 'all_residents'
      : 'private_only';

  const { error } = await supabase
    .from('app_settings')
    .update({ arrears_visibility_mode: mode })
    .eq('id', 1);

  if (error) {
    return new Response(null, {
      status: 303,
      headers: { Location: `/admin/keuangan?error=${encodeURIComponent(error.message)}` },
    });
  }

  const msg =
    mode === 'all_residents'
      ? 'Pengaturan disimpan: info tunggakan di Beranda kini ditampilkan ke seluruh warga.'
      : 'Pengaturan disimpan: info tunggakan di Beranda kini hanya tampil untuk warga yang bersangkutan.';

  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/keuangan?notice=${encodeURIComponent(msg)}` },
  });
};
