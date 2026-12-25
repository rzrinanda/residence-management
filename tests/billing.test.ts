import { describe, expect, it } from 'vitest';
import {
  buildReceiptNumber,
  buildWhatsAppReminderUrl,
  calculateBillTotal,
  filterBillableActiveHouses,
  formatBillingPeriod,
  formatRupiah,
  formatTransferDateTime,
  getCurrentWibDateTimeLocal,
  isReminderInCooldown,
  normalizeIndonesianPhone,
  parseTransferDateTimeInput,
  renderWhatsAppReminderMessage,
} from '../src/lib/billing';

describe('Sprint 4 billing engine and receipt formatting', () => {
  it('calculates itemized totals for Air, Sampah, Keamanan, and optional other', () => {
    expect(calculateBillTotal({ air: 50000, sampah: 30000, keamanan: 70000 })).toBe(150000);
    expect(calculateBillTotal({ air: 50000, sampah: 30000, keamanan: 70000, other: 25000 })).toBe(175000);
    expect(calculateBillTotal({ air: -100, sampah: 0, keamanan: 50000 })).toBe(50000);
  });

  it('filters out inactive vacant houses from monthly bill generation', () => {
    const houses = [
      { id: '1', label: 'D1 No 2', status: 'active' },
      { id: '2', label: 'B No 11', status: 'inactive' },
      { id: '3', label: 'F4 No 3', status: 'active' },
    ];
    const billable = filterBillableActiveHouses(houses);
    expect(billable.map((h) => h.label)).toEqual(['D1 No 2', 'F4 No 3']);
  });

  it('formats Rupiah, Indonesian billing period, and sequential e-receipt numbers', () => {
    expect(formatRupiah(150000)).toBe('Rp 150.000');
    expect(formatBillingPeriod(2026, 12)).toBe('Desember 2026');
    expect(buildReceiptNumber(2026, 12, 1)).toBe('KWT-GVUB-202612-0001');
    expect(buildReceiptNumber(2026, 1, 42)).toBe('KWT-GVUB-202601-0042');
  });

  it('builds valid WhatsApp reminder links with normalized Indonesian phone prefix', () => {
    const url = buildWhatsAppReminderUrl({
      phone: '0812-3456-7890',
      houseLabel: 'D1 No 2',
      periodLabel: 'Desember 2026',
      totalAmount: 150000,
      airAmount: 50000,
      sampahAmount: 30000,
      keamananAmount: 70000,
    });
    expect(url).toContain('https://wa.me/6281234567890?text=');
    expect(decodeURIComponent(url ?? '')).toContain('D1 No 2');
    expect(buildWhatsAppReminderUrl({
      phone: '123',
      houseLabel: 'D1 No 2',
      periodLabel: 'Desember 2026',
      totalAmount: 150000,
      airAmount: 50000,
      sampahAmount: 30000,
      keamananAmount: 70000,
    })).toBeNull();
  });

  it('parses and formats transfer timestamps up to hour and minute in WIB', () => {
    expect(parseTransferDateTimeInput('2026-12-25T06:51')).toBe('2026-12-25T06:51:00+07:00');
    expect(parseTransferDateTimeInput('2026-12-25 14:35')).toBe('2026-12-25T14:35:00+07:00');
    expect(parseTransferDateTimeInput('2026-12-25')).toBe('2026-12-25T00:00:00+07:00');

    const formatted = formatTransferDateTime('2026-12-25T06:51:00+07:00');
    expect(formatted).toContain('25');
    expect(formatted).toContain('2026');
    expect(formatted).toMatch(/06[.:]51/);
    expect(formatted).toContain('WIB');

    const localDefault = getCurrentWibDateTimeLocal(new Date('2026-12-24T23:51:00.000Z'));
    expect(localDefault).toBe('2026-12-25T06:51');
  });

  it('normalizes Indonesian WhatsApp numbers, renders custom templates, and checks 24h cooldown', () => {
    expect(normalizeIndonesianPhone('0812-3456-7890')).toBe('6281234567890');
    expect(normalizeIndonesianPhone('+62 813 1111 2222')).toBe('6281311112222');
    expect(normalizeIndonesianPhone('8123456789')).toBe('628123456789');
    expect(normalizeIndonesianPhone('12345')).toBeNull();

    const msg = renderWhatsAppReminderMessage({
      residentName: 'Budi Santoso',
      houseLabel: 'D1 No 2',
      periodLabel: 'Desember 2026',
      totalAmount: 150000,
      airAmount: 50000,
      sampahAmount: 30000,
      keamananAmount: 70000,
      dueDate: '2026-12-20',
      bankSummary: 'BCA 1234567890 a.n. Paguyuban GVUB LCS',
      paymentUrl: 'https://gvub-lcs.vercel.app/pembayaran',
      template: 'Halo {nama} ({unit}): tagihan {periode} = {total}. Bayar via {rekening} di {link_bayar}.',
    });
    expect(msg).toBe(
      'Halo Budi Santoso (D1 No 2): tagihan Desember 2026 = Rp 150.000. Bayar via BCA 1234567890 a.n. Paguyuban GVUB LCS di https://gvub-lcs.vercel.app/pembayaran.',
    );

    const now = new Date('2026-12-25T08:00:00Z');
    expect(isReminderInCooldown('2026-12-25T02:00:00Z', now, 24)).toBe(true);
    expect(isReminderInCooldown('2026-12-24T07:59:00Z', now, 24)).toBe(false);
    expect(isReminderInCooldown(null, now, 24)).toBe(false);
  });
});
