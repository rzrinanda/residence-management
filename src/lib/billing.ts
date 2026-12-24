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
