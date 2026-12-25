import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import { createSupabaseServerClient } from '../../../lib/supabase';

export const POST: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }
  if (!locals.session.profile || !isAdminRole(locals.session.profile.role)) {
    return new Response(null, { status: 303, headers: { Location: '/admin/login' } });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return new Response(null, { status: 303, headers: { Location: '/admin/riwayat' } });
  }

  const form = await request.formData();
  const action = String(form.get('action') ?? '');
  const returnTo = String(form.get('return_to') ?? '/admin/riwayat');
  const safeReturn = returnTo.startsWith('/admin/riwayat') ? returnTo : '/admin/riwayat';

  if (action === 'mark_read') {
    const logId = String(form.get('log_id') ?? '');
    if (logId) {
      await supabase
        .from('resident_change_logs')
        .update({
          is_read_by_admin: true,
          read_by: locals.session.profile.id,
          read_at: new Date().toISOString(),
        })
        .eq('id', logId);
    }
  } else if (action === 'mark_all_read') {
    await supabase
      .from('resident_change_logs')
      .update({
        is_read_by_admin: true,
        read_by: locals.session.profile.id,
        read_at: new Date().toISOString(),
      })
      .eq('is_read_by_admin', false);
  }

  return new Response(null, {
    status: 303,
    headers: { Location: safeReturn },
  });
};
