import { describe, expect, it } from 'vitest';
import {
  buildArrearsCarouselSummary,
  extractInitials,
  formatShortPeriod,
  type ArrearsBillInput,
} from '../src/core/arrears/carousel';

describe('Arrears Card Carousel Engine: Unit, Edge-Case & Stress Tests', () => {
  it('groups multi-month arrears per active house, sorts naturally & chronologically, and hides Pay button when current user has no arrears', () => {
    const rows: ArrearsBillInput[] = [
      {
        house_id: 'h-d1-1',
        billing_year: 2026,
        billing_month: 12,
        total_amount: 130000,
        houses: {
          display_label: 'D1 No 1',
          status: 'active',
          profiles: { full_name: 'Budi Santoso', avatar_url: 'https://cdn.example/budi.jpg' },
        },
      },
      {
        house_id: 'h-d1-1',
        billing_year: 2026,
        billing_month: 10,
        total_amount: 130000,
        houses: {
          display_label: 'D1 No 1',
          status: 'active',
          profiles: { full_name: 'Budi Santoso', avatar_url: 'https://cdn.example/budi.jpg' },
        },
      },
      {
        house_id: 'h-b-2',
        billing_year: 2026,
        billing_month: 11,
        total_amount: 150000,
        houses: {
          display_label: 'B No 2',
          status: 'active',
          profiles: { full_name: 'Ani Wijaya', avatar_url: null },
        },
      },
      {
        house_id: 'h-inactive',
        billing_year: 2026,
        billing_month: 12,
        total_amount: 130000,
        houses: {
          display_label: 'A No 1',
          status: 'inactive',
          profiles: { full_name: 'Rumah Kosong', avatar_url: null },
        },
      },
    ];

    // Logged-in user is D1 No 2 (not in arrears)
    const forPaidUser = buildArrearsCarouselSummary(rows, 'h-d1-2');
    expect(forPaidUser.currentUserHasArrears).toBe(false);
    expect(forPaidUser.cards).toHaveLength(2);
    expect(forPaidUser.cards[0].houseLabel).toBe('B No 2');
    expect(forPaidUser.cards[1]).toMatchObject({
      houseLabel: 'D1 No 1',
      headName: 'Budi Santoso',
      initials: 'BS',
      avatarUrl: 'https://cdn.example/budi.jpg',
      monthCount: 2,
      months: ['Okt 2026', 'Des 2026'],
      totalAmount: 260000,
      isCurrentUserHouse: false,
    });

    // Logged-in user is D1 No 1 (in arrears) -> MUST automatically appear first (index 0) ahead of B No 2
    const forArrearsUser = buildArrearsCarouselSummary(rows, 'h-d1-1');
    expect(forArrearsUser.currentUserHasArrears).toBe(true);
    expect(forArrearsUser.cards[0].houseLabel).toBe('D1 No 1');
    expect(forArrearsUser.cards[0].isCurrentUserHouse).toBe(true);
    expect(forArrearsUser.cards[1].houseLabel).toBe('B No 2');
    expect(forArrearsUser.cards[1].isCurrentUserHouse).toBe(false);
  });

  it('handles edge cases: empty input, null profiles, unsafe avatar URLs, NaN amounts, duplicate months, and out-of-range months', () => {
    expect(buildArrearsCarouselSummary([], 'h1')).toEqual({
      cards: [],
      currentUserHasArrears: false,
    });

    const weirdRows: ArrearsBillInput[] = [
      {
        house_id: 'h-edge',
        billing_year: 2026,
        billing_month: 12,
        total_amount: Number.NaN,
        houses: {
          display_label: 'F4 No 3',
          status: 'active',
          profiles: { full_name: '   ', avatar_url: 'javascript:alert(1)' },
        },
      },
      {
        house_id: 'h-edge',
        billing_year: 2026,
        billing_month: 12,
        total_amount: 100000,
        houses: {
          display_label: 'F4 No 3',
          status: 'active',
          profiles: null,
        },
      },
      {
        house_id: 'h-null',
        billing_year: 2026,
        billing_month: 1,
        total_amount: 50000,
        houses: null,
      },
    ];

    const res = buildArrearsCarouselSummary(weirdRows, null);
    expect(res.cards).toHaveLength(1);
    expect(res.cards[0]).toMatchObject({
      houseLabel: 'F4 No 3',
      headName: 'Kepala Keluarga',
      avatarUrl: null,
      monthCount: 1,
      months: ['Des 2026'],
      totalAmount: 100000,
    });

    expect(formatShortPeriod(2026, 0)).toBe('Jan 2026');
    expect(formatShortPeriod(2026, 99)).toBe('Des 2026');
    expect(extractInitials('Rizal Zulfikar Rinanda')).toBe('RR');
    expect(extractInitials('Siti')).toBe('SI');
    expect(extractInitials('', 'D1')).toBe('D1');
  });

  it('groups and sorts 10,000 unpaid billing rows across 500 houses within 300ms', () => {
    const rows: ArrearsBillInput[] = Array.from({ length: 10000 }, (_, i) => {
      const hIdx = i % 500;
      return {
        house_id: `h-${hIdx}`,
        billing_year: 2025 + Math.floor((i % 24) / 12),
        billing_month: (i % 12) + 1,
        total_amount: 130000,
        houses: {
          display_label: `D${(hIdx % 5) + 1} No ${(hIdx % 100) + 1}`,
          status: 'active',
          profiles: {
            full_name: `Kepala Keluarga ${hIdx + 1}`,
            avatar_url: hIdx % 2 === 0 ? `https://cdn.example/u${hIdx}.jpg` : null,
          },
        },
      };
    });

    const t0 = performance.now();
    const summary = buildArrearsCarouselSummary(rows, 'h-42');
    const elapsed = performance.now() - t0;

    expect(summary.cards).toHaveLength(500);
    expect(summary.currentUserHasArrears).toBe(true);
    expect(elapsed).toBeLessThan(300);
  });
});
