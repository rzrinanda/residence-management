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
    };
  }

  const { data: house } = await supabase
    .from('houses')
    .select('id, block, house_number, display_label, status, occupancy_type, deactivated_reason')
    .eq('head_of_household_id', userId)
    .maybeSingle();

  return {
    supabaseConfigured: true,
    adminClientReady: cfg.isAdminReady,
    userId,
    profile: profile as UserProfile,
    house: (house as UserHouse | null) ?? null,
  };
}
