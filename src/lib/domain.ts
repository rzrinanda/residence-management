import { z } from 'zod';

export const NIK_REGEX = /^[0-9]{16}$/;
export const USERNAME_REGEX = /^[a-z0-9._-]{3,40}$/;
export const BLOCK_REGEX = /^[A-Z]+[0-9]*$/;

export interface ParsedHouseCode {
  block: string;
  houseNumber: number;
  displayLabel: string;
  blockPrefix: string;
  blockNum: number;
}

export function sanitizeNik(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function isValidNik(raw: string): boolean {
  return NIK_REGEX.test(sanitizeNik(raw));
}

export function maskNik(nik: string | null | undefined): string {
  if (!nik) return '-';
  const clean = sanitizeNik(nik);
  if (clean.length !== 16) return nik;
  return `${clean.slice(0, 4)}********${clean.slice(12)}`;
}

export function sanitizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidUsername(raw: string): boolean {
  return USERNAME_REGEX.test(sanitizeUsername(raw));
}

export function nikToInternalEmail(nik: string, domain = 'gvub-lcs.internal'): string {
  const clean = sanitizeNik(nik);
  if (!NIK_REGEX.test(clean)) {
    throw new Error('Format NIK tidak valid.');
  }
  return `nik.${clean}@${domain.toLowerCase().trim()}`;
}

export function adminUsernameToInternalEmail(username: string, domain = 'gvub-lcs.internal'): string {
  const clean = sanitizeUsername(username);
  if (!USERNAME_REGEX.test(clean)) {
    throw new Error('Format username admin tidak valid.');
  }
  return `admin.${clean}@${domain.toLowerCase().trim()}`;
}

export function loginIdentifierToInternalEmail(
  rawIdentifier: string,
  domain = 'gvub-lcs.internal',
): { kind: 'nik' | 'admin'; normalized: string; email: string } | null {
  const trimmed = rawIdentifier.trim();
  if (!trimmed) return null;

  const digitsOnly = sanitizeNik(trimmed);
  if (/^[0-9\s-]+$/.test(trimmed)) {
    if (!NIK_REGEX.test(digitsOnly)) return null;
    return {
      kind: 'nik',
      normalized: digitsOnly,
      email: nikToInternalEmail(digitsOnly, domain),
    };
  }

  const normalizedUser = sanitizeUsername(trimmed);
  if (!USERNAME_REGEX.test(normalizedUser)) return null;
  return {
    kind: 'admin',
    normalized: normalizedUser,
    email: adminUsernameToInternalEmail(normalizedUser, domain),
  };
}

export function splitBlockForSort(block: string): { blockPrefix: string; blockNum: number } {
  const normalized = block.trim().toUpperCase();
  const match = normalized.match(/^([A-Z]+)([0-9]*)$/);
  if (!match) {
    return { blockPrefix: normalized, blockNum: 0 };
  }
  return {
    blockPrefix: match[1],
    blockNum: match[2] ? Number.parseInt(match[2], 10) : 0,
  };
}

/**
 * Parses house code formats used in Perumahan GVUB LCS:
 * - "D1 No 2", "D2 No 6", "B No 11", "B1 No 5", "F4 No 3"
 * Also tolerates variations like "d1 no. 2", "D1-2", "D1 2", "b/11".
 */
export function parseHouseCode(raw: string): ParsedHouseCode | null {
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) return null;

  const match = trimmed.match(/^([A-Z]+[0-9]*)\s*(?:NO\.?\s*|[-/\s]+)\s*0*([1-9][0-9]{0,3})$/);
  if (!match) return null;

  const block = match[1];
  const houseNumber = Number.parseInt(match[2], 10);
  if (!BLOCK_REGEX.test(block) || !Number.isInteger(houseNumber) || houseNumber < 1 || houseNumber > 9999) {
    return null;
  }

  const { blockPrefix, blockNum } = splitBlockForSort(block);
  return {
    block,
    houseNumber,
    displayLabel: `${block} No ${houseNumber}`,
    blockPrefix,
    blockNum,
  };
}

export function buildHouseCode(blockRaw: string, numberRaw: string | number): ParsedHouseCode | null {
  const block = blockRaw.trim().toUpperCase().replace(/\s+/g, '');
  const numStr = String(numberRaw).trim().replace(/^0+/, '');
  const houseNumber = Number.parseInt(numStr, 10);

  if (!BLOCK_REGEX.test(block) || !Number.isInteger(houseNumber) || houseNumber < 1 || houseNumber > 9999) {
    return null;
  }

  const { blockPrefix, blockNum } = splitBlockForSort(block);
  return {
    block,
    houseNumber,
    displayLabel: `${block} No ${houseNumber}`,
    blockPrefix,
    blockNum,
  };
}

export function compareHousesNatural(
  a: { block: string; houseNumber?: number; house_number?: number },
  b: { block: string; houseNumber?: number; house_number?: number },
): number {
  const aParts = splitBlockForSort(a.block);
  const bParts = splitBlockForSort(b.block);

  if (aParts.blockPrefix !== bParts.blockPrefix) {
    return aParts.blockPrefix.localeCompare(bParts.blockPrefix, 'id');
  }
  if (aParts.blockNum !== bParts.blockNum) {
    return aParts.blockNum - bParts.blockNum;
  }
  const aNum = a.houseNumber ?? a.house_number ?? 0;
  const bNum = b.houseNumber ?? b.house_number ?? 0;
  return aNum - bNum;
}

export interface CsvHouseRow {
  block: string;
  house_number: number;
  display_label: string;
  status: 'active' | 'inactive';
  occupancy_type: 'owner' | 'tenant' | 'vacant';
  notes: string;
}

export interface CsvParseResult {
  rows: CsvHouseRow[];
  errors: string[];
}

function normalizeStatus(raw: string | undefined): 'active' | 'inactive' {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'inactive' || v === 'nonaktif' || v === 'kosong_nonaktif' || v === 'tidak aktif') {
    return 'inactive';
  }
  return 'active';
}

function normalizeOccupancy(raw: string | undefined, status: 'active' | 'inactive'): 'owner' | 'tenant' | 'vacant' {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'tenant' || v === 'kontrak' || v === 'dikontrakkan' || v === 'sewa') return 'tenant';
  if (v === 'vacant' || v === 'kosong') return 'vacant';
  if (v === 'owner' || v === 'pemilik' || v === 'dihuni') return 'owner';
  return status === 'inactive' ? 'vacant' : 'owner';
}

/**
 * Parses CSV or newline-separated house list for bulk import of ~240 units.
 * Supported formats:
 * 1) Single column label: "D1 No 2"
 * 2) Multi-column CSV: "block,house_number,status,occupancy_type,notes" or "nomor_rumah,status,hunian,catatan"
 */
export function parseHousesCsv(csvText: string): CsvParseResult {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const rows: CsvHouseRow[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();

  if (lines.length === 0) {
    return { rows, errors: ['Daftar CSV kosong. Masukkan minimal satu nomor rumah.'] };
  }

  let startIndex = 0;
  const firstLower = lines[0].toLowerCase();
  const isHeader =
    firstLower.includes('blok') ||
    firstLower.includes('block') ||
    firstLower.includes('nomor_rumah') ||
    firstLower.includes('house_number') ||
    firstLower.includes('label');

  if (isHeader) {
    startIndex = 1;
  }

  for (let i = startIndex; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const delimiter = lines[i].includes(';') && !lines[i].includes(',') ? ';' : ',';
    const cols = lines[i].split(delimiter).map((col) => col.trim().replace(/^["']|["']$/g, ''));

    let parsed: ParsedHouseCode | null = null;
    let statusRaw: string | undefined;
    let occupancyRaw: string | undefined;
    let notes = '';

    // Try combined code in column 0 first (e.g. "D1 No 2,aktif,pemilik,catatan")
    const combined = parseHouseCode(cols[0] ?? '');
    if (combined) {
      parsed = combined;
      statusRaw = cols[1];
      occupancyRaw = cols[2];
      notes = cols[3] ?? '';
    } else if (cols.length >= 2) {
      // Try split block + house_number (e.g. "D1,2,aktif,pemilik,catatan")
      parsed = buildHouseCode(cols[0] ?? '', cols[1] ?? '');
      statusRaw = cols[2];
      occupancyRaw = cols[3];
      notes = cols[4] ?? '';
    }

    if (!parsed) {
      errors.push(`Baris ${lineNo}: format "${lines[i]}" tidak dikenali. Contoh benar: D1 No 2 atau D1,2.`);
      continue;
    }

    if (seen.has(parsed.displayLabel)) {
      errors.push(`Baris ${lineNo}: duplikat unit ${parsed.displayLabel} dilewati.`);
      continue;
    }
    seen.add(parsed.displayLabel);

    const status = normalizeStatus(statusRaw);
    const occupancy_type = normalizeOccupancy(occupancyRaw, status);

    rows.push({
      block: parsed.block,
      house_number: parsed.houseNumber,
      display_label: parsed.displayLabel,
      status,
      occupancy_type,
      notes: notes.slice(0, 200),
    });
  }

  rows.sort((a, b) => compareHousesNatural(a, b));
  return { rows, errors };
}

export const registerCheckSchema = z.object({
  nik: z
    .string()
    .transform((v) => sanitizeNik(v))
    .refine((v) => NIK_REGEX.test(v), 'Nomor KTP harus terdiri dari tepat 16 angka.'),
  houseCode: z.string().trim().min(2, 'Nomor rumah wajib diisi.'),
  applicantName: z.string().trim().max(120).optional().default(''),
});

export const activatePasswordSchema = z
  .object({
    nik: z
      .string()
      .transform((v) => sanitizeNik(v))
      .refine((v) => NIK_REGEX.test(v), 'Nomor KTP harus terdiri dari tepat 16 angka.'),
    houseCode: z.string().trim().min(2, 'Nomor rumah wajib diisi.'),
    password: z.string().min(8, 'Password minimal 8 karakter.').max(72, 'Password maksimal 72 karakter.'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Konfirmasi password tidak sama dengan password.',
    path: ['confirmPassword'],
  });

export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Masukkan Nomor KTP 16 angka atau username Admin.')
    .refine(
      (v) => loginIdentifierToInternalEmail(v) !== null,
      'Masukkan Nomor KTP 16 angka untuk warga, atau username Admin (3-40 huruf/angka/titik/garis bawah).',
    ),
  password: z.string().min(1, 'Password wajib diisi.'),
});

export function verifyAdminUsernameConfirmation(
  typedUsername: string,
  expectedUsername: string | null | undefined,
): boolean {
  const expected = (expectedUsername ?? '').trim().toLowerCase();
  const typed = typedUsername.trim().toLowerCase();
  if (!expected || !typed) return false;
  return typed === expected;
}

export function isSameOriginPost(request: Request, url: URL): boolean {
  const allowedOrigins = new Set<string>([url.origin]);

  const rawProto = (request.headers.get('x-forwarded-proto') ?? '').split(',')[0]?.trim();
  const proto = rawProto ? `${rawProto.replace(/:$/, '')}:` : url.protocol;

  const hostHeader = (request.headers.get('host') ?? '').trim();
  if (hostHeader) {
    allowedOrigins.add(`${url.protocol}//${hostHeader}`);
    allowedOrigins.add(`${proto}//${hostHeader}`);
  }

  const fwdHost = (request.headers.get('x-forwarded-host') ?? '').split(',')[0]?.trim();
  if (fwdHost) {
    allowedOrigins.add(`${proto}//${fwdHost}`);
  }

  // In local development, treat localhost and 127.0.0.1 on the exact same port as equivalent loopback origins
  if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') {
    const portSuffix = url.port ? `:${url.port}` : '';
    allowedOrigins.add(`${url.protocol}//localhost${portSuffix}`);
    allowedOrigins.add(`${url.protocol}//127.0.0.1${portSuffix}`);
  }

  const origin = request.headers.get('origin');
  if (origin) {
    return allowedOrigins.has(origin);
  }
  const referer = request.headers.get('referer');
  if (!referer) {
    return false;
  }
  try {
    return allowedOrigins.has(new URL(referer).origin);
  } catch {
    return false;
  }
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(raw: string): boolean {
  const s = raw.trim();
  if (!ISO_DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function getWibTodayIso(now: Date = new Date()): string {
  const wibMs = now.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMs).toISOString().slice(0, 10);
}

export function getNextMonthStartIso(year: number, month: number): string {
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;
}

export function sanitizeCsvCell(value: unknown): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  let str = String(value ?? '').replace(/\r?\n/g, ' ');
  // Prevent Excel/Sheets formula injection on text cells
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
