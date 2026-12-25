import { describe, expect, it } from 'vitest';
import { buildHistoryHref, parseHistoryQuery } from '../src/lib/history';
import { paginateArray, parsePageSize } from '../src/lib/pagination';

describe('Sprint 6 history pagination, filter, and sort engine', () => {
  it('returns safe defaults when searchParams are empty or invalid', () => {
    const parsed = parseHistoryQuery(new URLSearchParams('page=-3&limit=999&category=hack&sort=bad'));
    expect(parsed).toEqual({
      page: 1,
      pageSize: 10,
      from: 0,
      to: 9,
      category: 'all',
      readState: 'all',
      houseId: '',
      q: '',
      sort: 'newest',
    });
  });

  it('computes accurate pagination offsets, filters, and sorts', () => {
    const parsed = parseHistoryQuery(
      new URLSearchParams('page=3&limit=10&category=hunian&read=unread&house=abc&q=kontrak&sort=oldest'),
    );
    expect(parsed).toEqual({
      page: 3,
      pageSize: 10,
      from: 20,
      to: 29,
      category: 'hunian',
      readState: 'unread',
      houseId: 'abc',
      q: 'kontrak',
      sort: 'oldest',
    });
  });

  it('builds clean pagination URLs omitting default query values', () => {
    expect(buildHistoryHref('/admin/riwayat', { page: 1, limit: 10, category: 'all', sort: 'newest' })).toBe(
      '/admin/riwayat',
    );
    expect(
      buildHistoryHref('/admin/riwayat', {
        page: 2,
        limit: 50,
        category: 'dokumen',
        read: 'unread',
        sort: 'category_asc',
      }),
    ).toBe('/admin/riwayat?category=dokumen&read=unread&sort=category_asc&limit=50&page=2');
  });

  it('parses allowed page sizes (10/20/30/50/100, default 10) and paginates arrays safely', () => {
    expect(parsePageSize(null)).toBe(10);
    expect(parsePageSize('30')).toBe(30);
    expect(parsePageSize('100')).toBe(100);
    expect(parsePageSize('999')).toBe(10);

    const nums = Array.from({ length: 25 }, (_, i) => i + 1);
    const p2 = paginateArray(nums, 2, 10);
    expect(p2.page).toBe(2);
    expect(p2.totalPages).toBe(3);
    expect(p2.items).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);

    const clamped = paginateArray(nums, 99, 10);
    expect(clamped.page).toBe(3);
    expect(clamped.items).toEqual([21, 22, 23, 24, 25]);
  });
});
