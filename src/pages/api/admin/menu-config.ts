import type { APIRoute } from 'astro';
import { invalidateDisabledMenusCache, isSuperAdminRole } from '../../../lib/auth';
import { isSameOriginPost } from '../../../lib/domain';
import { TOGGLEABLE_MENUS } from '../../../lib/menu-config';
import { createSupabaseServerClient } from '../../../lib/supabase';

function redirectMenuConfig(params: Record<string, string>): Response {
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
    return redirectMenuConfig({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const enableAll = String(form.get('enable_all') ?? '') === '1';

  let disabledMenus: string[] = [];
  if (!enableAll) {
    const enabledSet = new Set(form.getAll('enabled_menus').map((v) => String(v)));
    disabledMenus = TOGGLEABLE_MENUS.map((m) => m.key).filter((k) => !enabledSet.has(k));
  }

  const { error } = await supabase
    .from('app_settings')
    .update({ disabled_menus: disabledMenus })
    .eq('id', 1);

  if (error) {
    return redirectMenuConfig({ error: `Gagal menyimpan pengaturan menu: ${error.message}` });
  }

  invalidateDisabledMenusCache();

  const msg =
    disabledMenus.length === 0
      ? 'Seluruh menu warga dan admin sekarang aktif.'
      : `Pengaturan menu disimpan (${disabledMenus.length} menu dinonaktifkan).`;

  return redirectMenuConfig({ notice: msg });
};
