import type { APIRoute } from 'astro';
import { isSameOriginPost, loginSchema, nikToInternalEmail } from '../../../lib/domain';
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
  const parsed = loginSchema.safeParse({
    nik: String(form.get('nik') ?? ''),
    password: String(form.get('password') ?? ''),
  });

  if (!parsed.success) {
    return redirectLogin({
      error: parsed.error.issues[0]?.message ?? 'Periksa Nomor KTP dan Password Anda.',
      nik: String(form.get('nik') ?? ''),
    });
  }

  const { nik, password } = parsed.data;
  const email = nikToInternalEmail(nik, internalEmailDomain);

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    return redirectLogin({
      error: 'Nomor KTP atau Password tidak sesuai. Jika baru mendaftar, selesaikan aktivasi di halaman Daftar.',
      nik,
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
      nik,
    });
  }

  const target = profile.role === 'admin' ? '/admin/rumah' : '/';
  return new Response(null, {
    status: 303,
    headers: { Location: target },
  });
};
