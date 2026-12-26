import {
  DEFAULT_COMPLEX_NAME,
  DEFAULT_THEME_ID,
  formatComplexTitle,
  resolveThemePreset,
  sanitizeComplexName,
  type ThemePreset,
  type ThemePresetId,
} from '../core/branding/themes';
import { createSupabaseAdminClient } from './supabase';

export const DEFAULT_LOGO_URL = '/images/gvub-lcs-logo.svg';
export {
  DEFAULT_COMPLEX_NAME,
  DEFAULT_THEME_ID,
  THEME_PRESETS,
  buildThemeCssVars,
  formatComplexTitle,
  isValidThemeId,
  resolveThemePreset,
  sanitizeComplexName,
  type ThemePreset,
  type ThemePresetId,
} from '../core/branding/themes';

export interface BrandingConfig {
  logoUrl: string;
  hasCustomLogo: boolean;
  loginBgUrl: string | null;
  themeId: ThemePresetId;
  theme: ThemePreset;
  hasCustomTheme: boolean;
  complexName: string;
  complexTitle: string;
  hasCustomComplexName: boolean;
}

const CACHE_TTL_MS = 60_000;
let cachedBranding: { value: BrandingConfig; expiresAt: number } | null = null;

function isSafeImageUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return trimmed.startsWith('https://') || trimmed.startsWith('/');
}

export function resolveBrandingConfig(
  raw:
    | {
        custom_logo_url?: unknown;
        login_bg_url?: unknown;
        theme_preset?: unknown;
        complex_name?: unknown;
      }
    | null
    | undefined,
): BrandingConfig {
  const customLogo = isSafeImageUrl(raw?.custom_logo_url) ? raw.custom_logo_url.trim() : null;
  const loginBg = isSafeImageUrl(raw?.login_bg_url) ? raw.login_bg_url.trim() : null;
  const theme = resolveThemePreset(raw?.theme_preset);
  const complexName = sanitizeComplexName(raw?.complex_name);

  return {
    logoUrl: customLogo ?? DEFAULT_LOGO_URL,
    hasCustomLogo: customLogo !== null,
    loginBgUrl: loginBg,
    themeId: theme.id,
    theme,
    hasCustomTheme: theme.id !== DEFAULT_THEME_ID,
    complexName,
    complexTitle: formatComplexTitle(complexName),
    hasCustomComplexName: complexName !== DEFAULT_COMPLEX_NAME,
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
    .select('custom_logo_url, login_bg_url, theme_preset, complex_name')
    .eq('id', 1)
    .maybeSingle();

  const resolved = resolveBrandingConfig(
    data as {
      custom_logo_url?: unknown;
      login_bg_url?: unknown;
      theme_preset?: unknown;
      complex_name?: unknown;
    } | null,
  );
  cachedBranding = {
    value: resolved,
    expiresAt: now + CACHE_TTL_MS,
  };
  return resolved;
}
