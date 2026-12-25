import { createServerClient, parseCookieHeader } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AstroCookies } from 'astro';

function readEnv(key: string): string {
  const fromImportMeta = (import.meta.env as Record<string, string | undefined>)[key];
  const fromProcess = typeof process !== 'undefined' ? process.env[key] : undefined;
  return (fromImportMeta || fromProcess || '').trim();
}

export function getSupabaseConfig() {
  const url = readEnv('PUBLIC_SUPABASE_URL');
  const publishableKey = readEnv('PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  const serviceRoleKey = readEnv('SUPABASE_SERVICE_ROLE_KEY');
  const internalEmailDomain = readEnv('AUTH_INTERNAL_EMAIL_DOMAIN') || 'gvub-lcs.internal';

  return {
    url,
    publishableKey,
    serviceRoleKey,
    internalEmailDomain,
    isClientReady: Boolean(url && publishableKey),
    isAdminReady: Boolean(url && serviceRoleKey),
  };
}

export function createSupabaseServerClient(
  request: Request,
  cookies: AstroCookies,
  onCookiesSet?: (items: Array<{ name: string; value: string }>) => void,
): SupabaseClient | null {
  const { url, publishableKey } = getSupabaseConfig();
  if (!url || !publishableKey) return null;

  const isProd = import.meta.env.PROD;

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return parseCookieHeader(request.headers.get('Cookie') ?? '').map((c) => ({
          name: c.name,
          value: c.value ?? '',
        }));
      },
      setAll(cookiesToSet) {
        if (onCookiesSet) {
          onCookiesSet(cookiesToSet.map(({ name, value }) => ({ name, value })));
        }
        cookiesToSet.forEach(({ name, value, options }) => {
          cookies.set(name, value, {
            path: '/',
            httpOnly: true,
            sameSite: 'lax',
            secure: isProd,
            ...options,
          });
        });
      },
    },
  });
}

let cachedAdminClient: { key: string; client: SupabaseClient } | null = null;

export function createSupabaseAdminClient(): SupabaseClient | null {
  const { url, serviceRoleKey } = getSupabaseConfig();
  if (!url || !serviceRoleKey) return null;

  const cacheKey = `${url}|${serviceRoleKey}`;
  if (cachedAdminClient && cachedAdminClient.key === cacheKey) {
    return cachedAdminClient.client;
  }

  const client = createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  cachedAdminClient = { key: cacheKey, client };
  return client;
}
