import { describe, expect, it } from 'vitest';
import {
  ACTIVATION_TTL_MS,
  generateActivationCode,
  hashActivationCode,
  verifyActivationCode,
} from '../src/lib/activation-token';
import { isSameOriginPost } from '../src/lib/domain';
import {
  buildPrivateMediaProxyUrl,
  extractStoragePathFromUrlOrPath,
  isSafeMediaPath,
  validateMediaMagicBytes,
} from '../src/lib/media';

describe('Media magic-bytes validation', () => {
  it('accepts valid JPEG, PNG, WebP, MP4, and WebM headers', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const mp4 = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0, 0, 0]);

    expect(validateMediaMagicBytes(jpeg, 'image/jpeg')).toBe(true);
    expect(validateMediaMagicBytes(png, 'image/png')).toBe(true);
    expect(validateMediaMagicBytes(webp, 'image/webp')).toBe(true);
    expect(validateMediaMagicBytes(mp4, 'video/mp4')).toBe(true);
    expect(validateMediaMagicBytes(webm, 'video/webm')).toBe(true);
  });

  it('rejects spoofed HTML/SVG payloads disguised as image/jpeg or truncated buffers', () => {
    const svg = new TextEncoder().encode('<svg onload=alert(1)></svg>');
    const html = new TextEncoder().encode('<!doctype html><script>alert(1)</script>');
    const tiny = new Uint8Array([0xff, 0xd8, 0xff]);

    expect(validateMediaMagicBytes(svg, 'image/jpeg')).toBe(false);
    expect(validateMediaMagicBytes(html, 'image/png')).toBe(false);
    expect(validateMediaMagicBytes(tiny, 'image/jpeg')).toBe(false);
    expect(validateMediaMagicBytes(svg, 'image/svg+xml')).toBe(false);
  });
});

describe('Private media path safety and extraction', () => {
  it('accepts valid private media paths and rejects traversal or invalid folders', () => {
    expect(isSafeMediaPath('avatars/1700000-abc123.jpg')).toBe(true);
    expect(isSafeMediaPath('expenses/1700000-xyz.png')).toBe(true);
    expect(isSafeMediaPath('announcements/video-123.mp4')).toBe(true);

    expect(isSafeMediaPath('../resident-documents/house/ktp.jpg')).toBe(false);
    expect(isSafeMediaPath('avatars/../../etc/passwd.jpg')).toBe(false);
    expect(isSafeMediaPath('/avatars/123.jpg')).toBe(false);
    expect(isSafeMediaPath('branding/logo.jpg')).toBe(false);
    expect(isSafeMediaPath('avatars/evil.svg')).toBe(false);
    expect(isSafeMediaPath('avatars/test.jpg\0.png')).toBe(false);
  });

  it('extracts storage bucket and path from proxy URLs and legacy public URLs', () => {
    const proxy = buildPrivateMediaProxyUrl('avatars/123-abc.webp');
    expect(extractStoragePathFromUrlOrPath(proxy)).toEqual({
      bucket: 'private-media',
      path: 'avatars/123-abc.webp',
    });

    const legacy =
      'https://proj.supabase.co/storage/v1/object/public/public-media/expenses/999-abc.jpg';
    expect(extractStoragePathFromUrlOrPath(legacy)).toEqual({
      bucket: 'public-media',
      path: 'expenses/999-abc.jpg',
    });

    expect(extractStoragePathFromUrlOrPath('https://evil.com/a.jpg')).toBeNull();
    expect(extractStoragePathFromUrlOrPath('/api/media?path=..%2Fsecret.jpg')).toBeNull();
  });
});

describe('Strict CSRF Origin/Referer check', () => {
  const url = new URL('https://gvub.example.com/api/profile');

  it('rejects POST when both Origin and Referer are missing', () => {
    const req = new Request(url, { method: 'POST' });
    expect(isSameOriginPost(req, url)).toBe(false);
  });

  it('accepts matching Origin and rejects mismatched Origin', () => {
    const okReq = new Request(url, {
      method: 'POST',
      headers: { origin: 'https://gvub.example.com' },
    });
    const badReq = new Request(url, {
      method: 'POST',
      headers: { origin: 'https://attacker.example.com' },
    });
    expect(isSameOriginPost(okReq, url)).toBe(true);
    expect(isSameOriginPost(badReq, url)).toBe(false);
  });

  it('accepts localhost vs 127.0.0.1 loopback origin on the same port and reverse-proxy forwarded host', () => {
    const devUrl = new URL('http://127.0.0.1:4321/api/auth/login');
    const localhostReq = new Request(devUrl, {
      method: 'POST',
      headers: {
        origin: 'http://localhost:4321',
        host: 'localhost:4321',
      },
    });
    const wrongPortReq = new Request(devUrl, {
      method: 'POST',
      headers: {
        origin: 'http://localhost:9999',
      },
    });
    expect(isSameOriginPost(localhostReq, devUrl)).toBe(true);
    expect(isSameOriginPost(wrongPortReq, devUrl)).toBe(false);
  });
});

describe('One-time activation token verification', () => {
  it('generates and verifies 8-char activation code with expiry enforcement', () => {
    const now = Date.now();
    const code = generateActivationCode();
    expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const hash = hashActivationCode(code);
    const expiresAt = new Date(now + ACTIVATION_TTL_MS).toISOString();

    expect(verifyActivationCode(code, hash, expiresAt, now)).toBe(true);
    expect(verifyActivationCode(code.toLowerCase().replace('-', ''), hash, expiresAt, now)).toBe(
      true,
    );
    expect(verifyActivationCode('WRONG-CODE', hash, expiresAt, now)).toBe(false);
    expect(verifyActivationCode(code, hash, new Date(now - 1000).toISOString(), now)).toBe(false);
    expect(verifyActivationCode(code, null, expiresAt, now)).toBe(false);
  });
});
