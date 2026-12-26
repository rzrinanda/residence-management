import type { SupabaseClient } from '@supabase/supabase-js';
import type { AstroCookies } from 'astro';
import { sanitizeDisabledMenus } from './menu-config';

const DISABLED_MENUS_CACHE_TTL_MS = 15_000;
let disabledMenusCache: { expiresAt: number; value: string[] } | null = null;

export function invalidateDisabledMenusCache(): void {
  disabledMenusCache = null;
}

export async function getCachedDisabledMenus(supabase: SupabaseClient): Promise<string[]> {
  const now = Date.now();
  if (disabledMenusCache && disabledMenusCache.expiresAt > now) {
    return disabledMenusCache.value;
  }
  const { data } = await supabase.from('app_settings').select('disabled_menus').eq('id', 1).maybeSingle();
  const clean = sanitizeDisabledMenus((data as { disabled_menus?: unknown } | null)?.disabled_menus);
  disabledMenusCache = { expiresAt: now + DISABLED_MENUS_CACHE_TTL_MS, value: clean };
  return clean;
}
import {
  clearSessionCacheCookie,
  computeAuthCookieFingerprint,
  decodeSessionCacheCookie,
  SESSION_CACHE_COOKIE,
  writeSessionCacheCookie,
} from './session-cache';
import { createSupabaseServerClient, getSupabaseConfig } from './supabase';

export type UserRole = 'user' | 'admin' | 'superadmin';

export function isAdminRole(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'superadmin';
}

export function isSuperAdminRole(role: string | null | undefined): boolean {
  return role === 'superadmin';
}

export interface UserProfile {
  id: string;
  role: UserRole;
  nik: string | null;
  username: string | null;
  full_name: string;
  phone: string;
  kk_number: string;
  is_active: boolean;
}

export interface UserHouse {
  id: string;
  block: string;
  house_number: number;
  display_label: string;
  status: 'active' | 'inactive';
  occupancy_type: 'owner' | 'tenant' | 'vacant';
  deactivated_reason: string;
}

export interface SessionContext {
  supabaseConfigured: boolean;
  adminClientReady: boolean;
  userId: string | null;
  profile: UserProfile | null;
  house: UserHouse | null;
  houseRole: 'head' | 'member' | null;
  unreadChangeCount: number;
  pendingCount: number;
  disabledMenus: string[];
}

export async function loadSessionContext(
  request: Request,
  cookies: AstroCookies,
): Promise<SessionContext> {
  const cfg = getSupabaseConfig();
  if (!cfg.isClientReady) {
    return {
      supabaseConfigured: false,
      adminClientReady: cfg.isAdminReady,
      userId: null,
      profile: null,
      house: null,
      houseRole: null,
      unreadChangeCount: 0,
      pendingCount: 0,
      disabledMenus: [],
    };
  }

  const cookieHeader = request.headers.get('Cookie') ?? '';
  // Fast-path: avoid instantiating Supabase client or calling Auth API when no Supabase auth cookie exists
  if (!cookieHeader.includes('sb-')) {
    return {
      supabaseConfigured: true,
      adminClientReady: cfg.isAdminReady,
      userId: null,
      profile: null,
      house: null,
      houseRole: null,
      unreadChangeCount: 0,
      pendingCount: 0,
      disabledMenus: [],
    };
  }

  const url = new URL(request.url);
  const isReadMethod = request.method === 'GET' || request.method === 'HEAD';
  const isMediaReadApi =
    isReadMethod &&
    (url.pathname === '/api/media' ||
      url.pathname.startsWith('/api/documents/') ||
      url.pathname.startsWith('/api/payments/proof/'));
  const isGetPage =
    isReadMethod &&
    !url.pathname.startsWith('/api/') &&
    !url.pathname.startsWith('/kuitansi/') &&
    url.pathname !== '/login' &&
    url.pathname !== '/admin/login' &&
    url.pathname !== '/daftar';
  const canUseSessionCache = isGetPage || isMediaReadApi;
  const hasFreshRedirectFlag = url.searchParams.has('notice') || url.searchParams.has('error');
  // Never fall back to public publishableKey for HMAC signing; require server-only serviceRoleKey
  const cacheSecret = cfg.serviceRoleKey;
  const authFingerprint = computeAuthCookieFingerprint(cookieHeader);

  // Fast-path for smooth menu-to-menu GET page & private media transitions using signed HTTP-only cookie cache (60s TTL)
  if (canUseSessionCache && !hasFreshRedirectFlag && authFingerprint && cacheSecret) {
    const rawCache = cookies.get(SESSION_CACHE_COOKIE)?.value;
    const cached = decodeSessionCacheCookie(rawCache, authFingerprint, cacheSecret);
    if (cached) {
      return {
        supabaseConfigured: true,
        adminClientReady: cfg.isAdminReady,
        userId: cached.userId,
        profile: cached.profile,
        house: cached.house,
        houseRole: cached.houseRole,
        unreadChangeCount: cached.unreadChangeCount,
        pendingCount: cached.pendingCount,
        disabledMenus: sanitizeDisabledMenus(cached.disabledMenus),
      };
    }
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return {
      supabaseConfigured: false,
      adminClientReady: cfg.isAdminReady,
      userId: null,
      profile: null,
      house: null,
      houseRole: null,
      unreadChangeCount: 0,
      pendingCount: 0,
      disabledMenus: [],
    };
  }

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    clearSessionCacheCookie(cookies);
    return {
      supabaseConfigured: true,
      adminClientReady: cfg.isAdminReady,
      userId: null,
      profile: null,
      house: null,
      houseRole: null,
      unreadChangeCount: 0,
      pendingCount: 0,
      disabledMenus: [],
    };
  }

  const userId = userData.user.id;
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, role, nik, username, full_name, phone, kk_number, is_active')
    .eq('id', userId)
    .maybeSingle();

  if (!profile || !profile.is_active) {
    clearSessionCacheCookie(cookies);
    return {
      supabaseConfigured: true,
      adminClientReady: cfg.isAdminReady,
      userId: null,
      profile: null,
      house: null,
      houseRole: null,
      unreadChangeCount: 0,
      pendingCount: 0,
      disabledMenus: [],
    };
  }

  const isApiPath = url.pathname.startsWith('/api/');
  const profileIsAdmin = isAdminRole(profile.role);
  const needAdminCounts = profileIsAdmin && !isApiPath;

  const [{ data: membership }, disabledMenus, unreadRes, pendingRegRes, pendingStatusRes, pendingAvatarRes] =
    await Promise.all([
      supabase
        .from('house_users')
        .select(
          'member_role, houses:house_id(id, block, house_number, display_label, status, occupancy_type, deactivated_reason)',
        )
        .eq('user_id', userId)
        .maybeSingle(),
      getCachedDisabledMenus(supabase),
      needAdminCounts
        ? supabase
            .from('resident_change_logs')
            .select('*', { count: 'exact', head: true })
            .eq('is_read_by_admin', false)
        : Promise.resolve({ count: 0 }),
      needAdminCounts
        ? supabase
            .from('registration_requests')
            .select('*', { count: 'exact', head: true })
            .eq('status', 'pending_approval')
        : Promise.resolve({ count: 0 }),
      needAdminCounts
        ? supabase
            .from('house_status_requests')
            .select('*', { count: 'exact', head: true })
            .eq('status', 'pending')
        : Promise.resolve({ count: 0 }),
      needAdminCounts
        ? supabase
            .from('profiles')
            .select('*', { count: 'exact', head: true })
            .eq('avatar_status', 'pending')
        : Promise.resolve({ count: 0 }),
    ]);

  let resolvedHouse = (membership?.houses as unknown as UserHouse | null) ?? null;
  let resolvedRole: 'head' | 'member' | null = membership?.member_role
    ? (membership.member_role as 'head' | 'member')
    : null;

  // Fallback to legacy houses.head_of_household_id only when house_users has no row
  if (!resolvedHouse && !profileIsAdmin) {
    const { data: directHouse } = await supabase
      .from('houses')
      .select('id, block, house_number, display_label, status, occupancy_type, deactivated_reason')
      .eq('head_of_household_id', userId)
      .maybeSingle();
    if (directHouse) {
      resolvedHouse = directHouse as UserHouse;
      resolvedRole = 'head';
    }
  }

  const unreadChangeCount = unreadRes.count ?? 0;
  const pendingCount =
    (pendingRegRes.count ?? 0) + (pendingStatusRes.count ?? 0) + (pendingAvatarRes.count ?? 0);

  if (isGetPage && authFingerprint && cacheSecret) {
    writeSessionCacheCookie(
      cookies,
      {
        userId,
        profile: profile as UserProfile,
        house: resolvedHouse,
        houseRole: resolvedRole,
        unreadChangeCount,
        pendingCount,
        disabledMenus,
      },
      authFingerprint,
      cacheSecret,
      import.meta.env.PROD,
    );
  }

  return {
    supabaseConfigured: true,
    adminClientReady: cfg.isAdminReady,
    userId,
    profile: profile as UserProfile,
    house: resolvedHouse,
    houseRole: resolvedRole,
    unreadChangeCount,
    pendingCount,
    disabledMenus,
  };
}
