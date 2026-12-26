import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ACTIVATION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Generates an unambiguous 8-character one-time activation code formatted as XXXX-XXXX.
 */
export function generateActivationCode(): string {
  const bytes = randomBytes(8);
  let raw = '';
  for (let i = 0; i < 8; i++) {
    raw += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

export function normalizeActivationCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashActivationCode(rawCode: string): string {
  const normalized = normalizeActivationCode(rawCode);
  return createHash('sha256').update(normalized).digest('hex');
}

export function verifyActivationCode(
  inputCode: string,
  expectedHash: string | null | undefined,
  expiresAtIso: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!expectedHash) return false;
  if (expiresAtIso) {
    const expMs = Date.parse(expiresAtIso);
    if (!Number.isFinite(expMs) || expMs <= nowMs) {
      return false;
    }
  }
  const normalized = normalizeActivationCode(inputCode);
  if (normalized.length < 6) return false;

  const actualHash = hashActivationCode(normalized);
  const aBuf = Buffer.from(actualHash, 'utf8');
  const bBuf = Buffer.from(expectedHash, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}
