import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import {
  adminUsernameToInternalEmail,
  isSameOriginPost,
  isValidNik,
  isValidUsername,
  nikToInternalEmail,
  sanitizeNik,
  sanitizeUsername,
} from '../../../lib/domain';
import { createSupabaseServerClient, getSupabaseConfig } from '../../../lib/supabase';

function redirectTo(path: string, params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `${path}?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, cookies, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  const { internalEmailDomain } = getSupabaseConfig();

  const form = await request.formData();
  const loginType = String(form.get('login_type') ?? 'user') === 'admin' ? 'admin' : 'user';
  const password = String(form.get('password') ?? '');
  const failPath = loginType === 'admin' ? '/admin/login' : '/login';

  if (!supabase) {
    return redirectTo(failPath, { error: 'Konfigurasi Supabase belum diisi.' });
  }

  if (!password) {
    return redirectTo(failPath, { error: 'Password wajib diisi.' });
  }

  if (loginType === 'admin') {
    const rawUsername = String(form.get('username') ?? '').trim();
    const username = sanitizeUsername(rawUsername);
    if (!isValidUsername(username)) {
      return redirectTo('/admin/login', {
        error: 'Username Admin tidak valid (3-40 huruf, angka, titik, strip, atau garis bawah).',
        username: rawUsername,
      });
    }

    const email = adminUsernameToInternalEmail(username, internalEmailDomain);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data.user) {
      const isRateLimited =
        error?.status === 429 || (error?.message ?? '').toLowerCase().includes('rate limit');
      return redirectTo('/admin/login', {
        error: isRateLimited
          ? 'Permintaan masuk sedang padat. Silakan tunggu beberapa detik lalu coba lagi.'
          : 'Username Admin atau Password tidak sesuai.',
        username: rawUsername,
      });
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role, is_active')
      .eq('id', data.user.id)
      .maybeSingle();

    if (!profile || !profile.is_active || !isAdminRole(profile.role)) {
      await supabase.auth.signOut();
      return redirectTo('/admin/login', {
        error: 'Akun ini tidak memiliki akses Admin aktif.',
        username: rawUsername,
      });
    }

    return new Response(null, {
      status: 303,
      headers: { Location: '/admin/rumah' },
    });
  }

  // Resident login (16-digit NIK + Password)
  const rawNik = String(form.get('nik') ?? '').trim();
  const nik = sanitizeNik(rawNik);
  if (!isValidNik(nik)) {
    return redirectTo('/login', {
      error: 'Nomor KTP harus terdiri dari tepat 16 angka.',
      nik: rawNik,
    });
  }

  const email = nikToInternalEmail(nik, internalEmailDomain);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    const isRateLimited =
      error?.status === 429 || (error?.message ?? '').toLowerCase().includes('rate limit');
    return redirectTo('/login', {
      error: isRateLimited
        ? 'Server autentikasi sedang padat karena banyak warga masuk bersamaan. Silakan tunggu beberapa detik lalu coba lagi.'
        : 'Nomor KTP atau Password tidak sesuai. Jika baru mendaftar, selesaikan aktivasi di halaman Daftar.',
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
    return redirectTo('/login', {
      error: 'Akun warga belum aktif atau dinonaktifkan. Hubungi Admin pengurus.',
      nik,
    });
  }

  return new Response(null, {
    status: 303,
    headers: { Location: '/' },
  });
};
