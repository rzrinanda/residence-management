import { createSupabaseAdminClient } from './supabase';

export const DEFAULT_LOGO_URL = '/images/gvub-lcs-logo.svg';

export interface BrandingConfig {
  logoUrl: string;
  hasCustomLogo: boolean;
  loginBgUrl: string | null;
}

const CACHE_TTL_MS = 60_000;
let cachedBranding: { value: BrandingConfig; expiresAt: number } | null = null;

function isSafeImageUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return trimmed.startsWith('https://') || trimmed.startsWith('/');
}

export function resolveBrandingConfig(raw: {
  custom_logo_url?: unknown;
  login_bg_url?: unknown;
} | null | undefined): BrandingConfig {
  const customLogo = isSafeImageUrl(raw?.custom_logo_url) ? raw.custom_logo_url.trim() : null;
  const loginBg = isSafeImageUrl(raw?.login_bg_url) ? raw.login_bg_url.trim() : null;
  return {
    logoUrl: customLogo ?? DEFAULT_LOGO_URL,
    hasCustomLogo: customLogo !== null,
    loginBgUrl: loginBg,
  };
}

export function invalidateBrandingCache(): void {
  cachedBranding = null;
}

export async function loadBrandingConfig(): Promise<BrandingConfig> {
  const now = Date.now();
  if (cachedBranding && cachedBranding.expiresAt > now) {
    return cachedBranding.value;
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return resolveBrandingConfig(null);
  }

  const { data } = await admin
    .from('app_settings')
    .select('custom_logo_url, login_bg_url')
    .eq('id', 1)
    .maybeSingle();

  const resolved = resolveBrandingConfig(
    data as { custom_logo_url?: unknown; login_bg_url?: unknown } | null,
  );
  cachedBranding = {
    value: resolved,
    expiresAt: now + CACHE_TTL_MS,
  };
  return resolved;
}
