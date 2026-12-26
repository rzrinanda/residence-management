import {
  getCachedDisabledMenus,
  isAdminRole,
  type UserHouse,
  type UserProfile,
} from '../../../lib/auth';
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
import { getDefaultAdminPath } from '../../../lib/menu-config';
import { evaluateProfileCompleteness } from '../../../lib/profile-completeness';
import {
  computeAuthCookieFingerprint,
  writeSessionCacheCookie,
} from '../../../lib/session-cache';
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

  const capturedCookies = new Map<string, string>();
  const supabase = createSupabaseServerClient(request, cookies, (items) => {
    for (const c of items) {
      if (c.value) capturedCookies.set(c.name, c.value);
      else capturedCookies.delete(c.name);
    }
  });
  const cfg = getSupabaseConfig();
  const { internalEmailDomain } = cfg;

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

  const buildFingerprintFromCaptured = () => {
    const cookieStr = [...capturedCookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    return computeAuthCookieFingerprint(cookieStr);
  };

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

    const [profileRes, disabledMenus, unreadRes, pendingRegRes, pendingStatusRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, role, nik, username, full_name, phone, kk_number, is_active')
        .eq('id', data.user.id)
        .maybeSingle(),
      getCachedDisabledMenus(supabase),
      supabase
        .from('resident_change_logs')
        .select('*', { count: 'exact', head: true })
        .eq('is_read_by_admin', false),
      supabase
        .from('registration_requests')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'pending_approval'),
      supabase
        .from('house_status_requests')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'pending'),
    ]);

    const profile = profileRes.data as UserProfile | null;
    if (!profile || !profile.is_active || !isAdminRole(profile.role)) {
      await supabase.auth.signOut();
      return redirectTo('/admin/login', {
        error: 'Akun ini tidak memiliki akses Admin aktif.',
        username: rawUsername,
      });
    }

    const authFp = buildFingerprintFromCaptured();
    if (authFp && cfg.serviceRoleKey) {
      writeSessionCacheCookie(
        cookies,
        {
          userId: data.user.id,
          profile,
          house: null,
          houseRole: null,
          unreadChangeCount: unreadRes.count ?? 0,
          pendingCount: (pendingRegRes.count ?? 0) + (pendingStatusRes.count ?? 0),
          disabledMenus,
        },
        authFp,
        cfg.serviceRoleKey,
        import.meta.env.PROD,
      );
    }

    return new Response(null, {
      status: 303,
      headers: { Location: getDefaultAdminPath(profile.role, disabledMenus) },
    });
  }

  // Resident login (16-digit NIK + Password)
  const rawNik = String(form.get('nik') ?? '').trim();
  const nik = sanitizeNik(rawNik);
  if (!isValidNik(nik)) {
    return redirectTo('/login', {
      error: 'Nomor KTP harus terdiri dari tepat 16 angka.',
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
    });
  }

  const [profileRes, membershipRes, disabledMenus] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, role, nik, username, full_name, phone, kk_number, is_active, avatar_url, avatar_status')
      .eq('id', data.user.id)
      .maybeSingle(),
    supabase
      .from('house_users')
      .select(
        'member_role, houses:house_id(id, block, house_number, display_label, status, occupancy_type, deactivated_reason)',
      )
      .eq('user_id', data.user.id)
      .maybeSingle(),
    getCachedDisabledMenus(supabase),
  ]);

  const rawProfile = profileRes.data as (UserProfile & {
    avatar_url?: string | null;
    avatar_status?: string | null;
  }) | null;
  if (!rawProfile || !rawProfile.is_active) {
    await supabase.auth.signOut();
    return redirectTo('/login', {
      error: 'Akun warga belum aktif atau dinonaktifkan. Hubungi Admin pengurus.',
    });
  }

  const profile: UserProfile = {
    id: rawProfile.id,
    role: rawProfile.role,
    nik: rawProfile.nik,
    username: rawProfile.username,
    full_name: rawProfile.full_name,
    phone: rawProfile.phone,
    kk_number: rawProfile.kk_number,
    is_active: rawProfile.is_active,
  };

  let resolvedHouse = (membershipRes.data?.houses as unknown as UserHouse | null) ?? null;
  let resolvedRole: 'head' | 'member' | null = membershipRes.data?.member_role
    ? (membershipRes.data.member_role as 'head' | 'member')
    : null;

  if (!resolvedHouse && !isAdminRole(profile.role)) {
    const { data: directHouse } = await supabase
      .from('houses')
      .select('id, block, house_number, display_label, status, occupancy_type, deactivated_reason')
      .eq('head_of_household_id', data.user.id)
      .maybeSingle();
    if (directHouse) {
      resolvedHouse = directHouse as UserHouse;
      resolvedRole = 'head';
    }
  }

  let unpaidBillCount = 0;
  let missingProfileCount = 0;
  if (!isAdminRole(profile.role) && resolvedHouse) {
    const [unpaidRes, docsRes] = await Promise.all([
      supabase
        .from('billing_items')
        .select('*', { count: 'exact', head: true })
        .eq('house_id', resolvedHouse.id)
        .in('status', ['unpaid', 'rejected']),
      supabase
        .from('resident_documents')
        .select('doc_type, verification_status')
        .eq('house_id', resolvedHouse.id),
    ]);
    unpaidBillCount = unpaidRes.count ?? 0;
    const completeness = evaluateProfileCompleteness({
      fullName: profile.full_name,
      phone: profile.phone,
      kkNumber: profile.kk_number,
      documents: (docsRes.data ?? []) as Array<{ doc_type: string; verification_status: string }>,
      avatarUrl: rawProfile.avatar_url ?? null,
      avatarStatus: rawProfile.avatar_status ?? 'none',
    });
    missingProfileCount = Math.max(0, completeness.totalCount - completeness.completedCount);
  }

  const authFp = buildFingerprintFromCaptured();
  if (authFp && cfg.serviceRoleKey) {
    writeSessionCacheCookie(
      cookies,
      {
        userId: data.user.id,
        profile,
        house: resolvedHouse,
        houseRole: resolvedRole,
        unreadChangeCount: 0,
        pendingCount: 0,
        unpaidBillCount,
        missingProfileCount,
        disabledMenus,
      },
      authFp,
      cfg.serviceRoleKey,
      import.meta.env.PROD,
    );
  }

  return new Response(null, {
    status: 303,
    headers: { Location: '/' },
  });
};
