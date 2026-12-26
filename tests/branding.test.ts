import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMPLEX_NAME,
  DEFAULT_THEME_ID,
  THEME_PRESETS,
  buildThemeCssVars,
  formatComplexTitle,
  hexToRgbTriplet,
  isValidThemeId,
  resolveThemePreset,
  sanitizeComplexName,
} from '../src/core/branding/themes';
import { DEFAULT_LOGO_URL, resolveBrandingConfig } from '../src/lib/branding';

describe('Superadmin branding customization (logo, login background, theme, complex name)', () => {
  it('falls back to default GVUB LCS logo, theme, and complex name when unset', () => {
    const resolved = resolveBrandingConfig(null);
    expect(resolved.logoUrl).toBe(DEFAULT_LOGO_URL);
    expect(resolved.hasCustomLogo).toBe(false);
    expect(resolved.loginBgUrl).toBeNull();
    expect(resolved.themeId).toBe(DEFAULT_THEME_ID);
    expect(resolved.hasCustomTheme).toBe(false);
    expect(resolved.complexName).toBe(DEFAULT_COMPLEX_NAME);
    expect(resolved.hasCustomComplexName).toBe(false);
  });

  it('accepts valid HTTPS or root-relative image URLs, valid theme preset, and custom complex name', () => {
    const resolved = resolveBrandingConfig({
      custom_logo_url: 'https://example.supabase.co/storage/v1/object/public/public-media/branding/logo.png',
      login_bg_url: 'https://example.supabase.co/storage/v1/object/public/public-media/branding/bg.jpg',
      theme_preset: 'ocean-slate',
      complex_name: 'Pesona Asri Residence',
    });

    expect(resolved.logoUrl).toBe('https://example.supabase.co/storage/v1/object/public/public-media/branding/logo.png');
    expect(resolved.hasCustomLogo).toBe(true);
    expect(resolved.loginBgUrl).toBe('https://example.supabase.co/storage/v1/object/public/public-media/branding/bg.jpg');
    expect(resolved.themeId).toBe('ocean-slate');
    expect(resolved.hasCustomTheme).toBe(true);
    expect(resolved.complexName).toBe('Pesona Asri Residence');
    expect(resolved.hasCustomComplexName).toBe(true);
  });

  it('rejects unsafe image URLs, invalid themes, and hostile complex name inputs', () => {
    const resolved = resolveBrandingConfig({
      custom_logo_url: 'javascript:alert(1)',
      login_bg_url: 'data:text/html,<script>alert(1)</script>',
      theme_preset: 'hacker-theme; DROP TABLE app_settings',
      complex_name: '   ',
    });

    expect(resolved.logoUrl).toBe(DEFAULT_LOGO_URL);
    expect(resolved.hasCustomLogo).toBe(false);
    expect(resolved.loginBgUrl).toBeNull();
    expect(resolved.themeId).toBe(DEFAULT_THEME_ID);
    expect(resolved.hasCustomTheme).toBe(false);
    expect(resolved.complexName).toBe(DEFAULT_COMPLEX_NAME);
    expect(resolved.hasCustomComplexName).toBe(false);
  });

  it('provides exactly 5 valid theme presets with complete RGB CSS variable generation', () => {
    expect(THEME_PRESETS).toHaveLength(5);
    const ids = new Set(THEME_PRESETS.map((t) => t.id));
    expect(ids.size).toBe(5);

    for (const preset of THEME_PRESETS) {
      expect(isValidThemeId(preset.id)).toBe(true);
      expect(resolveThemePreset(preset.id).id).toBe(preset.id);
      const css = buildThemeCssVars(preset);
      expect(css.startsWith(':root{')).toBe(true);
      expect(css).toContain('--brand-pine:');
      expect(css).toContain('--brand-forest:');
      expect(css).toContain('--brand-cream:');
      expect(css).toContain('--brand-table-header:');
    }

    expect(isValidThemeId('unknown')).toBe(false);
    expect(isValidThemeId(null)).toBe(false);
    expect(hexToRgbTriplet('#14341B')).toBe('20 52 27');
    expect(hexToRgbTriplet('invalid')).toBe('20 52 27');
  });

  it('sanitizes complex name edge cases: strips HTML brackets, control chars, collapses whitespace, and enforces length bounds', () => {
    expect(sanitizeComplexName('  Taman   Melati  Indah  ')).toBe('Taman Melati Indah');
    expect(sanitizeComplexName('<script>Bumi Asri</script>')).toBe('scriptBumi Asri/script');
    expect(sanitizeComplexName('A')).toBe(DEFAULT_COMPLEX_NAME);
    expect(sanitizeComplexName('')).toBe(DEFAULT_COMPLEX_NAME);
    expect(sanitizeComplexName(null)).toBe(DEFAULT_COMPLEX_NAME);
    expect(sanitizeComplexName(undefined)).toBe(DEFAULT_COMPLEX_NAME);
    expect(sanitizeComplexName('X'.repeat(120)).length).toBe(60);

    // Prevents duplicate "Perumahan Perumahan ..." when user includes "Perumahan" in complex name
    expect(formatComplexTitle('GVUB LCS')).toBe('Perumahan GVUB LCS');
    expect(formatComplexTitle('Perumahan GVUB LCS')).toBe('Perumahan GVUB LCS');
    expect(formatComplexTitle('perumahan   pesona asri')).toBe('perumahan pesona asri');
    expect(formatComplexTitle('Pesona Asri Residence')).toBe('Perumahan Pesona Asri Residence');
  });

  it('handles 10,000 theme CSS generations and complex name sanitizations within 300ms', () => {
    const t0 = performance.now();
    for (let i = 0; i < 10000; i += 1) {
      const preset = resolveThemePreset(THEME_PRESETS[i % THEME_PRESETS.length].id);
      const css = buildThemeCssVars(preset);
      const name = sanitizeComplexName(`  Komplek Harmoni ${i}  `);
      if (i === 9999) {
        expect(css).toContain('--brand-pine:');
        expect(name).toBe('Komplek Harmoni 9999');
      }
    }
    expect(performance.now() - t0).toBeLessThan(300);
  });
});
