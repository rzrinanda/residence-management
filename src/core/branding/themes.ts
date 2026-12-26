export type ThemePresetId =
  | 'forest-cream'
  | 'ocean-slate'
  | 'warm-terracotta'
  | 'teal-emerald'
  | 'royal-indigo';

export interface ThemeColorTokens {
  pine: string;
  ink: string;
  forest: string;
  gevi: string;
  lecis: string;
  cream: string;
  sky: string;
  skyDeep: string;
  terracotta: string;
  alert: string;
  gold: string;
  stone: string;
  muted: string;
  tableHeader: string;
  tableBorder: string;
  inputBorder: string;
}

export interface ThemePreset {
  id: ThemePresetId;
  name: string;
  tagline: string;
  themeColor: string;
  tokens: ThemeColorTokens;
}

export const DEFAULT_THEME_ID: ThemePresetId = 'forest-cream';
export const DEFAULT_COMPLEX_NAME = 'GVUB LCS';
export const MIN_COMPLEX_NAME_LEN = 2;
export const MAX_COMPLEX_NAME_LEN = 60;

export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: 'forest-cream',
    name: 'Hijau Asri (Bawaan)',
    tagline: 'Nuansa hijau rimbun dengan latar krem hangat.',
    themeColor: '#1F5829',
    tokens: {
      pine: '#14341B',
      ink: '#1F5829',
      forest: '#2E7635',
      gevi: '#4CAC54',
      lecis: '#95D46E',
      cream: '#FCFCF3',
      sky: '#EDF7FD',
      skyDeep: '#9FD6F4',
      terracotta: '#AF3C08',
      alert: '#B91C1C',
      gold: '#FDC926',
      stone: '#C6C2B6',
      muted: '#435A47',
      tableHeader: '#F4F7F1',
      tableBorder: '#D5E0D4',
      inputBorder: '#6B7F6E',
    },
  },
  {
    id: 'ocean-slate',
    name: 'Biru Samudra',
    tagline: 'Tampilan modern biru laut dengan latar porselen bersih.',
    themeColor: '#16406B',
    tokens: {
      pine: '#0F2744',
      ink: '#16406B',
      forest: '#1D5A96',
      gevi: '#3B82C4',
      lecis: '#93C5FD',
      cream: '#F5F9FC',
      sky: '#EBF4FF',
      skyDeep: '#A5C9F7',
      terracotta: '#B45309',
      alert: '#B91C1C',
      gold: '#F59E0B',
      stone: '#C4CFD9',
      muted: '#42586E',
      tableHeader: '#ECF3F9',
      tableBorder: '#D0DDE8',
      inputBorder: '#647D94',
    },
  },
  {
    id: 'warm-terracotta',
    name: 'Sandi Hangat',
    tagline: 'Warna terakota dan kayu hangat bernuansa klasik Nusantara.',
    themeColor: '#5E2E16',
    tokens: {
      pine: '#361F14',
      ink: '#5E2E16',
      forest: '#8F3E16',
      gevi: '#C06435',
      lecis: '#E6A984',
      cream: '#FDF9F4',
      sky: '#FAF0E6',
      skyDeep: '#EBC8AA',
      terracotta: '#1E5631',
      alert: '#B91C1C',
      gold: '#D97706',
      stone: '#D4C5B6',
      muted: '#664D3E',
      tableHeader: '#F6EFE6',
      tableBorder: '#E3D5C5',
      inputBorder: '#8A7162',
    },
  },
  {
    id: 'teal-emerald',
    name: 'Toska Teduh',
    tagline: 'Palet hijau toska segar dan menenangkan untuk keseharian.',
    themeColor: '#134E4A',
    tokens: {
      pine: '#103133',
      ink: '#134E4A',
      forest: '#0F6A63',
      gevi: '#24968C',
      lecis: '#7ED8CE',
      cream: '#F4FAF9',
      sky: '#E6F7F5',
      skyDeep: '#99DDD5',
      terracotta: '#B4450E',
      alert: '#B91C1C',
      gold: '#EAB308',
      stone: '#BDD0CD',
      muted: '#3F5D5B',
      tableHeader: '#EAF4F2',
      tableBorder: '#CBE0DD',
      inputBorder: '#5F7E7B',
    },
  },
  {
    id: 'royal-indigo',
    name: 'Indigo Elegan',
    tagline: 'Nuansa indigo eksekutif dengan kontras baca tinggi.',
    themeColor: '#312E81',
    tokens: {
      pine: '#1E1B4B',
      ink: '#312E81',
      forest: '#4338CA',
      gevi: '#6366F1',
      lecis: '#A5B4FC',
      cream: '#F7F7FC',
      sky: '#EEF0FF',
      skyDeep: '#C7CEFA',
      terracotta: '#B4450E',
      alert: '#B91C1C',
      gold: '#EAB308',
      stone: '#C8C8DA',
      muted: '#4A4A6A',
      tableHeader: '#EFEFF9',
      tableBorder: '#D6D6EA',
      inputBorder: '#6E6E8F',
    },
  },
] as const;

const THEME_MAP = new Map<string, ThemePreset>(THEME_PRESETS.map((t) => [t.id, t]));

export function isValidThemeId(raw: unknown): raw is ThemePresetId {
  return typeof raw === 'string' && THEME_MAP.has(raw.trim());
}

export function resolveThemePreset(raw: unknown): ThemePreset {
  if (typeof raw === 'string') {
    const found = THEME_MAP.get(raw.trim());
    if (found) return found;
  }
  return THEME_PRESETS[0];
}

/**
 * Sanitizes a user-supplied complex name for safe display across titles, headers, and receipts.
 * Strips HTML angle brackets and control chars, collapses whitespace, and enforces 2..60 chars.
 */
export function sanitizeComplexName(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_COMPLEX_NAME;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_COMPLEX_NAME_LEN);

  if (cleaned.length < MIN_COMPLEX_NAME_LEN) {
    return DEFAULT_COMPLEX_NAME;
  }
  return cleaned;
}

/**
 * Prevents duplicate "Perumahan Perumahan ..." when the configured complex name
 * already starts with "Perumahan".
 */
export function formatComplexTitle(complexName: string | null | undefined): string {
  const safe = sanitizeComplexName(complexName);
  if (/^perumahan\b/i.test(safe)) {
    return safe;
  }
  return `Perumahan ${safe}`;
}

export function hexToRgbTriplet(hex: string): string {
  const normalized = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return '20 52 27';
  }
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

export function buildThemeCssVars(preset: ThemePreset): string {
  const t = preset.tokens;
  return `:root{--brand-pine:${hexToRgbTriplet(t.pine)};--brand-ink:${hexToRgbTriplet(t.ink)};--brand-forest:${hexToRgbTriplet(t.forest)};--brand-gevi:${hexToRgbTriplet(t.gevi)};--brand-lecis:${hexToRgbTriplet(t.lecis)};--brand-cream:${hexToRgbTriplet(t.cream)};--brand-sky:${hexToRgbTriplet(t.sky)};--brand-sky-deep:${hexToRgbTriplet(t.skyDeep)};--brand-terracotta:${hexToRgbTriplet(t.terracotta)};--brand-alert:${hexToRgbTriplet(t.alert)};--brand-gold:${hexToRgbTriplet(t.gold)};--brand-stone:${hexToRgbTriplet(t.stone)};--brand-muted:${hexToRgbTriplet(t.muted)};--brand-table-header:${hexToRgbTriplet(t.tableHeader)};--brand-table-border:${hexToRgbTriplet(t.tableBorder)};--brand-input-border:${hexToRgbTriplet(t.inputBorder)};}`;
}
