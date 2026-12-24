import { describe, expect, it } from 'vitest';
import {
  buildReceiptNumber,
  buildWhatsAppReminderUrl,
  calculateBillTotal,
  filterBillableActiveHouses,
  formatBillingPeriod,
  formatRupiah,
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
});
