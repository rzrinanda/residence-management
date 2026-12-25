export const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

export function formatBillingPeriod(year: number, month: number): string {
  const name = INDONESIAN_MONTHS[month - 1] ?? `Bulan ${month}`;
  return `${name} ${year}`;
}

export function buildReceiptNumber(year: number, month: number, sequenceNumber: number): string {
  const ym = `${year}${String(month).padStart(2, '0')}`;
  const seq = String(Math.max(1, Math.floor(sequenceNumber))).padStart(4, '0');
  return `KWT-GVUB-${ym}-${seq}`;
}

export function calculateBillTotal(components: {
  air: number;
  sampah: number;
  keamanan: number;
  other?: number;
}): number {
  const air = Math.max(0, Math.round(components.air || 0));
  const sampah = Math.max(0, Math.round(components.sampah || 0));
  const keamanan = Math.max(0, Math.round(components.keamanan || 0));
  const other = Math.max(0, Math.round(components.other || 0));
  return air + sampah + keamanan + other;
}

export function filterBillableActiveHouses<T extends { status: string }>(houses: T[]): T[] {
  return houses.filter((h) => h.status === 'active');
}

export const DEFAULT_WA_REMINDER_TEMPLATE = [
  'Halo Bapak/Ibu {nama} (Unit {unit}),',
  '',
  'Mengingatkan tagihan iuran Perumahan GVUB LCS periode {periode} sebesar {total}.',
  'Rincian: Air {air}, Sampah {sampah}, Keamanan {keamanan}.',
  'Jatuh tempo: {jatuh_tempo}.',
  '',
  'Rekening tujuan: {rekening}',
  'Unggah bukti transfer di portal warga: {link_bayar}',
  '',
  'Terima kasih.',
].join('\n');

export function normalizeIndonesianPhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 15) return null;

  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('62')) {
    return digits;
  }
  return `62${digits}`;
}

export interface WhatsAppReminderParams {
  phone: string;
  houseLabel: string;
  periodLabel: string;
  totalAmount: number;
  airAmount: number;
  sampahAmount: number;
  keamananAmount: number;
  residentName?: string;
  dueDate?: string | null;
  bankSummary?: string;
  paymentUrl?: string;
  template?: string;
}

export function renderWhatsAppReminderMessage(params: Omit<WhatsAppReminderParams, 'phone'>): string {
  const tpl = (params.template ?? '').trim() || DEFAULT_WA_REMINDER_TEMPLATE;
  const replacements: Record<string, string> = {
    '{nama}': (params.residentName ?? '').trim() || `Warga ${params.houseLabel}`,
    '{unit}': params.houseLabel,
    '{periode}': params.periodLabel,
    '{total}': formatRupiah(params.totalAmount),
    '{air}': formatRupiah(params.airAmount),
    '{sampah}': formatRupiah(params.sampahAmount),
    '{keamanan}': formatRupiah(params.keamananAmount),
    '{jatuh_tempo}': (params.dueDate ?? '').trim() || 'Akhir bulan berjalan',
    '{rekening}': (params.bankSummary ?? '').trim() || 'Lihat di menu Pembayaran portal warga',
    '{link_bayar}': (params.paymentUrl ?? '').trim() || 'https://gvub-lcs.vercel.app/pembayaran',
  };

  let output = tpl;
  for (const [token, value] of Object.entries(replacements)) {
    output = output.split(token).join(value);
  }
  return output.replace(/\n{3,}/g, '\n\n').trim();
}

export function buildWhatsAppReminderUrl(params: WhatsAppReminderParams): string | null {
  const normalized = normalizeIndonesianPhone(params.phone);
  if (!normalized) return null;

  const message = renderWhatsAppReminderMessage(params);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function isReminderInCooldown(
  lastSentAtIso: string | null | undefined,
  now: Date = new Date(),
  cooldownHours = 24,
): boolean {
  if (!lastSentAtIso) return false;
  const sentMs = Date.parse(lastSentAtIso);
  if (Number.isNaN(sentMs)) return false;
  const diffMs = now.getTime() - sentMs;
  return diffMs >= 0 && diffMs < cooldownHours * 60 * 60 * 1000;
}

const WIB_LOCAL_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const WIB_DISPLAY_FMT = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/**
 * Returns current WIB time formatted as YYYY-MM-DDTHH:mm for <input type="datetime-local">.
 */
export function getCurrentWibDateTimeLocal(date: Date = new Date()): string {
  const parts = WIB_LOCAL_PARTS.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

/**
 * Parses a datetime-local value (YYYY-MM-DDTHH:mm), space-separated date+time,
 * or legacy YYYY-MM-DD string as Asia/Jakarta (+07:00) into an ISO timestamp string.
 */
export function parseTransferDateTimeInput(raw: string, fallback: Date = new Date()): string {
  const trimmed = raw.trim();
  const dtMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (dtMatch) {
    const [, datePart, hh, mm, ss] = dtMatch;
    const candidate = `${datePart}T${hh}:${mm}:${ss ?? '00'}+07:00`;
    if (!Number.isNaN(Date.parse(candidate))) {
      return candidate;
    }
  }

  const dateOnlyMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})$/);
  if (dateOnlyMatch) {
    const candidate = `${dateOnlyMatch[1]}T00:00:00+07:00`;
    if (!Number.isNaN(Date.parse(candidate))) {
      return candidate;
    }
  }

  if (trimmed && !Number.isNaN(Date.parse(trimmed))) {
    return new Date(trimmed).toISOString();
  }

  return fallback.toISOString();
}

/**
 * Formats a stored transfer timestamp in WIB up to hour and minute (e.g. "25 Des 2026, 06.51 WIB").
 */
export function formatTransferDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return value;
  return `${WIB_DISPLAY_FMT.format(new Date(parsed))} WIB`;
}
