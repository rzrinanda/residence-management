import { describe, expect, it } from 'vitest';
import {
  computeCompliancePercent,
  computeMonthlySeries,
  computeSvgBarHeights,
} from '../src/lib/finance';

describe('Sprint 5 finance dashboard engine and SVG bar scaling', () => {
  it('computes 6-month income, expense, and net cashflow series accurately', () => {
    const series = computeMonthlySeries({
      year: 2026,
      month: 12,
      count: 3,
      confirmedPayments: [
        { amount_paid: 150000, billing_year: 2026, billing_month: 11 },
        { amount_paid: 150000, billing_year: 2026, billing_month: 12 },
        { amount_paid: 150000, billing_year: 2026, billing_month: 12 },
      ],
      expenses: [
        { amount: 100000, expense_date: '2026-11-10' },
        { amount: 50000, expense_date: '2026-12-05' },
      ],
    });

    expect(series.map((s) => s.label)).toEqual(['Okt', 'Nov', 'Des']);
    expect(series[0]).toMatchObject({ income: 0, expense: 0, net: 0 });
    expect(series[1]).toMatchObject({ income: 150000, expense: 100000, net: 50000 });
    expect(series[2]).toMatchObject({ income: 300000, expense: 50000, net: 250000 });
  });

  it('computes compliance percentage safely including zero-bill edge case', () => {
    expect(computeCompliancePercent(0, 0)).toBe(0);
    expect(computeCompliancePercent(120, 240)).toBe(50);
    expect(computeCompliancePercent(240, 240)).toBe(100);
  });

  it('scales server-rendered SVG bar heights proportionally without NaN', () => {
    const bars = computeSvgBarHeights(
      [
        { year: 2026, month: 11, label: 'Nov', income: 100000, expense: 0, net: 100000 },
        { year: 2026, month: 12, label: 'Des', income: 200000, expense: 100000, net: 100000 },
      ],
      100,
    );
    expect(bars[0]).toMatchObject({ incomeH: 50, expenseH: 0 });
    expect(bars[1]).toMatchObject({ incomeH: 100, expenseH: 50 });
  });
});
