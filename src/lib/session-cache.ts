import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { AstroCookies } from 'astro';
import type { UserHouse, UserProfile } from './auth';

export const SESSION_CACHE_COOKIE = 'gvub_ctx';
export const SESSION_CACHE_TTL_SECONDS = 60;

export interface CachedSessionPayload {
  userId: string;
  profile: UserProfile;
  house: UserHouse | null;
  houseRole: 'head' | 'member' | null;
  unreadChangeCount: number;
  pendingCount: number;
  unpaidBillCount?: number;
  missingProfileCount?: number;
  disabledMenus?: string[];
}

interface SignedEnvelope {
  v: 1;
  exp: number;
  tok: string;
  ctx: CachedSessionPayload;
}

/**
 * Computes a short fingerprint of the request's Supabase auth cookie(s).
 * Binding the cached session context to this fingerprint ensures logout,
 * account switch, or token rotation immediately invalidates the cache.
 */
export function computeAuthCookieFingerprint(cookieHeader: string): string {
  const sbParts = cookieHeader
    .split(';')
    .map((p) => p.trim())
    .filter((p) => p.startsWith('sb-'))
    .sort();
  if (sbParts.length === 0) return '';
  return createHash('sha256').update(sbParts.join(';')).digest('base64url').slice(0, 16);
}

function signPayload(payloadB64: string, secret: string): string {
  return createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function encodeSessionCacheCookie(
  ctx: CachedSessionPayload,
  authFingerprint: string,
  secret: string,
  nowMs: number = Date.now(),
): string {
  const envelope: SignedEnvelope = {
    v: 1,
    exp: Math.floor(nowMs / 1000) + SESSION_CACHE_TTL_SECONDS,
    tok: authFingerprint,
    ctx,
  };
  const payloadB64 = Buffer.from(JSON.stringify(envelope), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64, secret);
  return `${payloadB64}.${sig}`;
}

export function decodeSessionCacheCookie(
  rawCookie: string | undefined,
  expectedAuthFingerprint: string,
  secret: string,
  nowMs: number = Date.now(),
): CachedSessionPayload | null {
  if (!rawCookie || !expectedAuthFingerprint || !secret) return null;
  const dotIdx = rawCookie.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = rawCookie.slice(0, dotIdx);
  const sig = rawCookie.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return null;

  const expectedSig = signPayload(payloadB64, secret);
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SignedEnvelope;
    if (parsed.v !== 1) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp <= Math.floor(nowMs / 1000)) return null;
    if (parsed.tok !== expectedAuthFingerprint) return null;
    if (!parsed.ctx || !parsed.ctx.userId || !parsed.ctx.profile) return null;
    return parsed.ctx;
  } catch {
    return null;
  }
}

export function writeSessionCacheCookie(
  cookies: AstroCookies,
  ctx: CachedSessionPayload,
  authFingerprint: string,
  secret: string,
  isProd: boolean,
): void {
  if (!authFingerprint || !secret) return;
  const encoded = encodeSessionCacheCookie(ctx, authFingerprint, secret);
  cookies.set(SESSION_CACHE_COOKIE, encoded, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: SESSION_CACHE_TTL_SECONDS,
  });
}

export function clearSessionCacheCookie(cookies: AstroCookies): void {
  cookies.delete(SESSION_CACHE_COOKIE, { path: '/' });
}
