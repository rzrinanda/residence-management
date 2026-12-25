import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import { createSupabaseServerClient } from '../../../lib/supabase';

export const POST: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  const wasAdmin = isAdminRole(locals.session.profile?.role);
  const supabase = createSupabaseServerClient(request, cookies);
  if (supabase) {
    await supabase.auth.signOut();
  }

  const target = wasAdmin ? '/admin/login?status=logout' : '/login?status=logout';
  return new Response(null, {
    status: 303,
    headers: { Location: target },
  });
};
