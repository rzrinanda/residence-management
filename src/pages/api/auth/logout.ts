import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import { createSupabaseServerClient } from '../../../lib/supabase';

export const POST: APIRoute = async ({ request, cookies, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (supabase) {
    await supabase.auth.signOut();
  }

  return new Response(null, {
    status: 303,
    headers: { Location: '/login?status=logout' },
  });
};
