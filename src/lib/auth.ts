import type { AstroCookies } from 'astro';
import { createSupabaseServerClient, getSupabaseConfig } from './supabase';

export interface UserProfile {
  id: string;
  role: 'admin' | 'user';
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
    };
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
    };
  }

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    return {
      supabaseConfigured: true,
      adminClientReady: cfg.isAdminReady,
      userId: null,
      profile: null,
      house: null,
      houseRole: null,
      unreadChangeCount: 0,
    };
  }

  const userId = userData.user.id;
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, role, nik, username, full_name, phone, kk_number, is_active')
    .eq('id', userId)
    .maybeSingle();

  if (!profile || !profile.is_active) {
    return {
      supabaseConfigured: true,
      adminClientReady: cfg.isAdminReady,
      userId: null,
      profile: null,
      house: null,
      houseRole: null,
      unreadChangeCount: 0,
    };
  }

  const [{ data: membership }, { data: directHouse }, unreadRes] = await Promise.all([
    supabase
      .from('house_users')
      .select(
        'member_role, houses:house_id(id, block, house_number, display_label, status, occupancy_type, deactivated_reason)',
      )
      .eq('user_id', userId)
      .maybeSingle(),
    supabase
      .from('houses')
      .select('id, block, house_number, display_label, status, occupancy_type, deactivated_reason')
      .eq('head_of_household_id', userId)
      .maybeSingle(),
    profile.role === 'admin'
      ? supabase
          .from('resident_change_logs')
          .select('*', { count: 'exact', head: true })
          .eq('is_read_by_admin', false)
      : Promise.resolve({ count: 0 }),
  ]);

  const memberHouse = (membership?.houses as unknown as UserHouse | null) ?? null;
  const resolvedHouse = memberHouse ?? ((directHouse as UserHouse | null) ?? null);
  const resolvedRole: 'head' | 'member' | null = membership?.member_role
    ? (membership.member_role as 'head' | 'member')
    : directHouse
      ? 'head'
      : null;

  return {
    supabaseConfigured: true,
    adminClientReady: cfg.isAdminReady,
    userId,
    profile: profile as UserProfile,
    house: resolvedHouse,
    houseRole: resolvedRole,
    unreadChangeCount: unreadRes.count ?? 0,
  };
}
