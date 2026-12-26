import { describe, expect, it } from 'vitest';
import {
  computeAuthCookieFingerprint,
  decodeSessionCacheCookie,
  encodeSessionCacheCookie,
  type CachedSessionPayload,
} from '../src/lib/session-cache';

const SAMPLE_CTX: CachedSessionPayload = {
  userId: 'user-123',
  profile: {
    id: 'user-123',
    role: 'user',
    nik: '3273010101900001',
    username: null,
    full_name: 'Budi Santoso',
    phone: '081234567890',
    kk_number: '3273010101900002',
    is_active: true,
  },
  house: {
    id: 'house-1',
    block: 'D1',
    house_number: 2,
    display_label: 'D1 No 2',
    status: 'active',
    occupancy_type: 'owner',
    deactivated_reason: '',
  },
  houseRole: 'head',
  unreadChangeCount: 0,
  pendingCount: 0,
  unpaidBillCount: 2,
  missingProfileCount: 3,
};

describe('Signed HTTP-only session context cookie cache', () => {
  const secret = 'test-hmac-secret-key';

  it('encodes and decodes valid session payload bound to auth cookie fingerprint', () => {
    const fp = computeAuthCookieFingerprint('foo=bar; sb-proj-auth-token=abc123; theme=light');
    expect(fp.length).toBe(16);

    const now = 1_700_000_000_000;
    const token = encodeSessionCacheCookie(SAMPLE_CTX, fp, secret, now);
    const decoded = decodeSessionCacheCookie(token, fp, secret, now + 30_000);
    expect(decoded).toEqual(SAMPLE_CTX);
  });

  it('rejects tampered cookies, mismatched auth token fingerprints, or expired cookies', () => {
    const fp1 = computeAuthCookieFingerprint('sb-proj-auth-token=abc123');
    const fp2 = computeAuthCookieFingerprint('sb-proj-auth-token=xyz789');
    const now = 1_700_000_000_000;
    const token = encodeSessionCacheCookie(SAMPLE_CTX, fp1, secret, now);

    // Tampered signature
    expect(decodeSessionCacheCookie(`${token}x`, fp1, secret, now + 1000)).toBeNull();
    // Different Supabase session cookie (e.g. account switch or rotation)
    expect(decodeSessionCacheCookie(token, fp2, secret, now + 1000)).toBeNull();
    // Expired after 60s TTL
    expect(decodeSessionCacheCookie(token, fp1, secret, now + 61_000)).toBeNull();
    // Wrong secret
    expect(decodeSessionCacheCookie(token, fp1, 'other-secret', now + 1000)).toBeNull();
  });
});
