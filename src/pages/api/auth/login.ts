import type { APIRoute } from 'astro';
import {
  isSameOriginPost,
  loginIdentifierToInternalEmail,
  loginSchema,
} from '../../../lib/domain';
import { createSupabaseServerClient, getSupabaseConfig } from '../../../lib/supabase';

function redirectLogin(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/login?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, cookies, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  const { internalEmailDomain } = getSupabaseConfig();

  if (!supabase) {
    return redirectLogin({
      error: 'Konfigurasi Supabase belum diisi.',
    });
  }

  const form = await request.formData();
  const rawIdentifier = String(form.get('identifier') ?? form.get('nik') ?? '').trim();
  const parsed = loginSchema.safeParse({
    identifier: rawIdentifier,
    password: String(form.get('password') ?? ''),
  });

  if (!parsed.success) {
    return redirectLogin({
      error: parsed.error.issues[0]?.message ?? 'Periksa Nomor KTP / Username dan Password Anda.',
      identifier: rawIdentifier,
    });
  }

  const resolved = loginIdentifierToInternalEmail(parsed.data.identifier, internalEmailDomain);
  if (!resolved) {
    return redirectLogin({
      error: 'Format Nomor KTP atau Username Admin tidak valid.',
      identifier: rawIdentifier,
    });
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: resolved.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return redirectLogin({
      error:
        resolved.kind === 'admin'
          ? 'Username Admin atau Password tidak sesuai.'
          : 'Nomor KTP atau Password tidak sesuai. Jika baru mendaftar, selesaikan aktivasi di halaman Daftar.',
      identifier: rawIdentifier,
    });
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, is_active')
    .eq('id', data.user.id)
    .maybeSingle();

  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    return redirectLogin({
      error: 'Akun Anda belum aktif atau dinonaktifkan. Hubungi Admin pengurus.',
      identifier: rawIdentifier,
    });
  }

  const target = profile.role === 'admin' ? '/admin/rumah' : '/';
  return new Response(null, {
    status: 303,
    headers: { Location: target },
  });
};
