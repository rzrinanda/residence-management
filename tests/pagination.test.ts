import { describe, expect, it } from 'vitest';
import {
  ALLOWED_PAGE_SIZES,
  compareLabelsNatural,
  paginateArray,
  parsePageNumber,
  parsePageSize,
  parseSortKey,
  sortBillItems,
  sortWargaItems,
  type BillSortKey,
  type WargaSortKey,
} from '../src/lib/pagination';

describe('Pagination and sorting unit + edge-case tests', () => {
  it('parses page sizes, page numbers, and sort keys safely against malformed or hostile input', () => {
    expect(parsePageSize(undefined)).toBe(10);
    expect(parsePageSize(null)).toBe(10);
    expect(parsePageSize('')).toBe(10);
    expect(parsePageSize('0')).toBe(10);
    expect(parsePageSize('-20')).toBe(10);
    expect(parsePageSize('15')).toBe(10);
    expect(parsePageSize('10; DROP TABLE houses')).toBe(10);
    for (const sz of ALLOWED_PAGE_SIZES) {
      expect(parsePageSize(String(sz))).toBe(sz);
    }

    expect(parsePageNumber(undefined)).toBe(1);
    expect(parsePageNumber('0')).toBe(1);
    expect(parsePageNumber('-999')).toBe(1);
    expect(parsePageNumber('abc')).toBe(1);
    expect(parsePageNumber('4')).toBe(4);

    const allowed = ['unit_asc', 'unit_desc'] as const;
    expect(parseSortKey('unit_desc', allowed, 'unit_asc')).toBe('unit_desc');
    expect(parseSortKey('  unit_desc ', allowed, 'unit_asc')).toBe('unit_desc');
    expect(parseSortKey('DROP TABLE', allowed, 'unit_asc')).toBe('unit_asc');
    expect(parseSortKey(null, allowed, 'unit_asc')).toBe('unit_asc');
  });

  it('handles empty, single-item, exact-boundary, and out-of-range pagination edge cases', () => {
    expect(paginateArray([], 1, 10)).toEqual({
      items: [],
      page: 1,
      pageSize: 10,
      totalItems: 0,
      totalPages: 1,
    });

    expect(paginateArray(['only'], 5, 10)).toEqual({
      items: ['only'],
      page: 1,
      pageSize: 10,
      totalItems: 1,
      totalPages: 1,
    });

    const exact20 = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(paginateArray(exact20, 2, 10)).toEqual({
      items: [11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
      page: 2,
      pageSize: 10,
      totalItems: 20,
      totalPages: 2,
    });

    // NaN / Infinity / invalid pageSize fallback safely
    expect(paginateArray(exact20, Number.NaN, 999).page).toBe(1);
    expect(paginateArray(exact20, Number.POSITIVE_INFINITY, 10).page).toBe(1);
    expect(paginateArray(exact20, -100, 10).page).toBe(1);
    expect(paginateArray(exact20, 99999, 10).page).toBe(2);
  });

  it('sorts residents across all sort modes including null profiles without mutating input', () => {
    const sample = [
      { item: { display_label: 'D1 No 10', profiles: { full_name: 'Citra' } }, completeness: { percentage: 60 } },
      { item: { display_label: 'B No 2', profiles: null }, completeness: { percentage: 100 } },
      { item: { display_label: 'D1 No 2', profiles: { full_name: 'Andi' } }, completeness: { percentage: 40 } },
      { item: { display_label: 'B No 11', profiles: { full_name: 'Budi' } }, completeness: { percentage: 100 } },
    ];
    const snapshot = sample.map((s) => s.item.display_label);

    expect(sortWargaItems(sample, 'unit_asc').map((s) => s.item.display_label)).toEqual([
      'B No 2',
      'B No 11',
      'D1 No 2',
      'D1 No 10',
    ]);
    expect(sortWargaItems(sample, 'unit_desc').map((s) => s.item.display_label)).toEqual([
      'D1 No 10',
      'D1 No 2',
      'B No 11',
      'B No 2',
    ]);
    expect(sortWargaItems(sample, 'completeness_desc').map((s) => s.item.display_label)).toEqual([
      'B No 2',
      'B No 11',
      'D1 No 10',
      'D1 No 2',
    ]);
    expect(sortWargaItems(sample, 'completeness_asc').map((s) => s.item.display_label)).toEqual([
      'D1 No 2',
      'D1 No 10',
      'B No 2',
      'B No 11',
    ]);
    expect(sortWargaItems(sample, 'name_asc').map((s) => s.item.profiles?.full_name ?? '')).toEqual([
      '',
      'Andi',
      'Budi',
      'Citra',
    ]);

    // Input array must remain untouched
    expect(sample.map((s) => s.item.display_label)).toEqual(snapshot);
  });

  it('sorts bills across all sort modes including null houses and unknown statuses', () => {
    const sample = [
      { total_amount: 150000, status: 'paid', houses: { display_label: 'D1 No 2' } },
      { total_amount: 200000, status: 'unpaid', houses: { display_label: 'B No 11' } },
      { total_amount: 100000, status: 'rejected', houses: null },
      { total_amount: 150000, status: 'pending_verification', houses: { display_label: 'B No 2' } },
    ];

    expect(sortBillItems(sample, 'total_desc').map((b) => b.total_amount)).toEqual([
      200000,
      150000,
      150000,
      100000,
    ]);
    expect(sortBillItems(sample, 'total_asc').map((b) => b.total_amount)).toEqual([
      100000,
      150000,
      150000,
      200000,
    ]);
    expect(sortBillItems(sample, 'status_asc').map((b) => b.status)).toEqual([
      'unpaid',
      'rejected',
      'pending_verification',
      'paid',
    ]);
    expect(compareLabelsNatural('B No 2', 'B No 11')).toBeLessThan(0);
  });
});

describe('Pagination & sorting stress test (10,000 rows)', () => {
  it('sorts and paginates 10,000 residents and 10,000 bills accurately within performance budget', () => {
    const blocks = ['A', 'B', 'B1', 'C', 'D1', 'D2', 'E1', 'E3', 'F4'];
    const statuses = ['unpaid', 'rejected', 'pending_verification', 'paid'];

    const warga10k = Array.from({ length: 10_000 }, (_, i) => ({
      item: {
        display_label: `${blocks[i % blocks.length]} No ${(i % 500) + 1}`,
        profiles: { full_name: `Warga ${10_000 - i}` },
      },
      completeness: { percentage: (i * 17) % 101 },
    }));

    const bills10k = Array.from({ length: 10_000 }, (_, i) => ({
      total_amount: 100_000 + ((i * 37) % 250_000),
      status: statuses[i % statuses.length],
      houses: { display_label: `${blocks[i % blocks.length]} No ${(i % 500) + 1}` },
    }));

    const start = performance.now();

    const wargaModes: WargaSortKey[] = [
      'unit_asc',
      'unit_desc',
      'completeness_desc',
      'completeness_asc',
      'name_asc',
    ];
    for (const mode of wargaModes) {
      const sorted = sortWargaItems(warga10k, mode);
      expect(sorted.length).toBe(10_000);
      const page50 = paginateArray(sorted, 50, 100);
      expect(page50.items.length).toBe(100);
      expect(page50.totalPages).toBe(100);
    }

    const billModes: BillSortKey[] = [
      'unit_asc',
      'unit_desc',
      'total_desc',
      'total_asc',
      'status_asc',
    ];
    for (const mode of billModes) {
      const sorted = sortBillItems(bills10k, mode);
      expect(sorted.length).toBe(10_000);
      if (mode === 'total_desc') {
        expect(sorted[0].total_amount).toBeGreaterThanOrEqual(sorted[9_999].total_amount);
      }
      if (mode === 'total_asc') {
        expect(sorted[0].total_amount).toBeLessThanOrEqual(sorted[9_999].total_amount);
      }
      const lastPage = paginateArray(sorted, 1000, 10);
      expect(lastPage.page).toBe(1000);
      expect(lastPage.items.length).toBe(10);
    }

    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(2000);
  });
});
