import { describe, expect, it } from 'vitest';
import {
  buildYAxisScale,
  computeCompliancePercent,
  computeMonthlySeries,
  computeSvgBarHeights,
  formatCompactRupiah,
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

  it('builds clean rounded Y-axis ticks and compact Rupiah labels', () => {
    expect(formatCompactRupiah(0)).toBe('Rp 0');
    expect(formatCompactRupiah(250000)).toBe('Rp 250 rb');
    expect(formatCompactRupiah(1500000)).toBe('Rp 1,5 jt');
    expect(formatCompactRupiah(2000000, false)).toBe('2 jt');

    const scale = buildYAxisScale(1850000, 4);
    expect(scale.scaleMax).toBe(2000000);
    expect(scale.ticks.map((t) => t.value)).toEqual([0, 500000, 1000000, 1500000, 2000000]);
    expect(scale.ticks[0].label).toBe('Rp 0');
    expect(scale.ticks[4].label).toBe('Rp 2 jt');

    const zeroScale = buildYAxisScale(0, 4);
    expect(zeroScale.scaleMax).toBe(100000);
    expect(zeroScale.ticks.length).toBe(5);
  });

  it('handles null or malformed expense_date rows without crashing', () => {
    const series = computeMonthlySeries({
      year: 2026,
      month: 12,
      count: 2,
      confirmedPayments: [],
      expenses: [
        { amount: 50000, expense_date: null as unknown as string },
        { amount: 75000, expense_date: '2026-12-10' },
      ],
    });
    expect(series[1]).toMatchObject({ income: 0, expense: 75000, net: -75000 });
  });
});
