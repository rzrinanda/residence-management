import { describe, expect, it } from 'vitest';
import { DEFAULT_LOGO_URL, resolveBrandingConfig } from '../src/lib/branding';

describe('Superadmin branding customization (logo & login background)', () => {
  it('falls back to default GVUB LCS logo and no login background when unset', () => {
    expect(resolveBrandingConfig(null)).toEqual({
      logoUrl: DEFAULT_LOGO_URL,
      hasCustomLogo: false,
      loginBgUrl: null,
    });
  });

  it('accepts valid HTTPS or root-relative image URLs and rejects unsafe schemes', () => {
    expect(
      resolveBrandingConfig({
        custom_logo_url: 'https://example.supabase.co/storage/v1/object/public/public-media/branding/logo.png',
        login_bg_url: 'https://example.supabase.co/storage/v1/object/public/public-media/branding/bg.jpg',
      }),
    ).toEqual({
      logoUrl: 'https://example.supabase.co/storage/v1/object/public/public-media/branding/logo.png',
      hasCustomLogo: true,
      loginBgUrl: 'https://example.supabase.co/storage/v1/object/public/public-media/branding/bg.jpg',
    });

    expect(
      resolveBrandingConfig({
        custom_logo_url: 'javascript:alert(1)',
        login_bg_url: 'data:text/html,<script>alert(1)</script>',
      }),
    ).toEqual({
      logoUrl: DEFAULT_LOGO_URL,
      hasCustomLogo: false,
      loginBgUrl: null,
    });
  });
});
