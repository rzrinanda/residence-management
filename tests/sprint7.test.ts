import { describe, expect, it } from 'vitest';
import {
  calculateNextAvailableQuantity,
  summarizeTaskResponses,
  validateLogisticsLoanRequest,
} from '../src/lib/sprint7';

describe('Sprint 7 agreements and logistics helpers', () => {
  it('summarizes task approval participation and percentages accurately', () => {
    const summary = summarizeTaskResponses(
      [
        { decision: 'approved' },
        { decision: 'approved' },
        { decision: 'approved' },
        { decision: 'rejected' },
      ],
      10,
    );
    expect(summary).toEqual({
      approvedCount: 3,
      rejectedCount: 1,
      totalResponded: 4,
      pendingCount: 6,
      participationPercent: 40,
      approvalPercent: 75,
    });

    const empty = summarizeTaskResponses([], 0);
    expect(empty.participationPercent).toBe(0);
    expect(empty.approvalPercent).toBe(0);
  });

  it('validates logistics loan quantity and date ranges', () => {
    expect(
      validateLogisticsLoanRequest({
        availableQuantity: 5,
        requestedQuantity: 2,
        borrowDate: '2026-12-26',
        returnDate: '2026-12-28',
      }),
    ).toEqual({ ok: true });

    expect(
      validateLogisticsLoanRequest({
        availableQuantity: 1,
        requestedQuantity: 3,
        borrowDate: '2026-12-26',
        returnDate: '2026-12-27',
      }).ok,
    ).toBe(false);

    expect(
      validateLogisticsLoanRequest({
        availableQuantity: 5,
        requestedQuantity: 1,
        borrowDate: '2026-12-28',
        returnDate: '2026-12-26',
      }).ok,
    ).toBe(false);
  });

  it('clamps inventory available quantity safely between 0 and totalQuantity', () => {
    expect(calculateNextAvailableQuantity(10, 6, -2)).toBe(4);
    expect(calculateNextAvailableQuantity(10, 2, -5)).toBe(0);
    expect(calculateNextAvailableQuantity(10, 9, 3)).toBe(10);
  });
});
