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

export function buildWhatsAppReminderUrl(params: {
  phone: string;
  houseLabel: string;
  periodLabel: string;
  totalAmount: number;
  airAmount: number;
  sampahAmount: number;
  keamananAmount: number;
}): string | null {
  const digits = params.phone.replace(/\D/g, '');
  if (digits.length < 9) return null;

  const normalized = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('62')
      ? digits
      : `62${digits}`;

  const message = [
    `Halo Bapak/Ibu warga Perumahan GVUB LCS unit ${params.houseLabel},`,
    `Mengingatkan tagihan iuran periode ${params.periodLabel} sebesar ${formatRupiah(params.totalAmount)}`,
    `(Air ${formatRupiah(params.airAmount)}, Sampah ${formatRupiah(params.sampahAmount)}, Keamanan ${formatRupiah(params.keamananAmount)}).`,
    `Silakan unggah bukti pembayaran melalui portal warga GVUB LCS. Terima kasih.`,
  ].join('\n');

  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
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
