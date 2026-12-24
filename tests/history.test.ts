import { describe, expect, it } from 'vitest';
import { buildHistoryHref, parseHistoryQuery } from '../src/lib/history';

describe('Sprint 6 history pagination, filter, and sort engine', () => {
  it('returns safe defaults when searchParams are empty or invalid', () => {
    const parsed = parseHistoryQuery(new URLSearchParams('page=-3&limit=999&category=hack&sort=bad'));
    expect(parsed).toEqual({
      page: 1,
      pageSize: 20,
      from: 0,
      to: 19,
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
    expect(buildHistoryHref('/admin/riwayat', { page: 1, limit: 20, category: 'all', sort: 'newest' })).toBe(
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
});
