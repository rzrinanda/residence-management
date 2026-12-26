import { INDONESIAN_MONTHS } from './billing';

export const EXPENSE_CATEGORIES: Record<string, string> = {
  air: 'Operasional Air',
  sampah: 'Pengangkutan Sampah',
  keamanan: 'Keamanan & Satpam',
  listrik_fasum: 'Listrik Fasilitas Umum',
  perbaikan: 'Perbaikan Lingkungan',
  kegiatan: 'Kegiatan Warga',
  operasional: 'Operasional Pengurus',
  lainnya: 'Lainnya',
};

export interface MonthlyPoint {
  year: number;
  month: number;
  label: string;
  income: number;
  expense: number;
  net: number;
}

export function getRecentMonthSlots(year: number, month: number, count = 6): Array<{ year: number; month: number; label: string }> {
  const slots: Array<{ year: number; month: number; label: string }> = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(year, month - 1 - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    slots.push({
      year: y,
      month: m,
      label: (INDONESIAN_MONTHS[m - 1] ?? '').slice(0, 3),
    });
  }
  return slots;
}

export function computeMonthlySeries(params: {
  year: number;
  month: number;
  count?: number;
  confirmedPayments: Array<{ amount_paid: number; billing_year: number; billing_month: number }>;
  expenses: Array<{ amount: number; expense_date: string }>;
}): MonthlyPoint[] {
  const slots = getRecentMonthSlots(params.year, params.month, params.count ?? 6);
  return slots.map((slot) => {
    const income = params.confirmedPayments
      .filter((p) => p.billing_year === slot.year && p.billing_month === slot.month)
      .reduce((sum, p) => sum + (p.amount_paid || 0), 0);

    const prefix = `${slot.year}-${String(slot.month).padStart(2, '0')}`;
    const expense = params.expenses
      .filter((e) => (e.expense_date ?? '').startsWith(prefix))
      .reduce((sum, e) => sum + (e.amount || 0), 0);

    return {
      ...slot,
      income,
      expense,
      net: income - expense,
    };
  });
}

export function computeCompliancePercent(paidCount: number, totalActiveBilled: number): number {
  if (totalActiveBilled <= 0) return 0;
  return Math.min(100, Math.round((paidCount / totalActiveBilled) * 100));
}

export function computeSvgBarHeights(series: MonthlyPoint[], maxBarHeight = 120): Array<MonthlyPoint & { incomeH: number; expenseH: number }> {
  const maxVal = series.reduce((m, p) => Math.max(m, p.income, p.expense), 0);
  return series.map((p) => ({
    ...p,
    incomeH: maxVal > 0 ? Math.max(p.income > 0 ? 4 : 0, Math.round((p.income / maxVal) * maxBarHeight)) : 0,
    expenseH: maxVal > 0 ? Math.max(p.expense > 0 ? 4 : 0, Math.round((p.expense / maxVal) * maxBarHeight)) : 0,
  }));
}

/**
 * Formats Rupiah values concisely for SVG Y-axis ticks and bar labels.
 */
export function formatCompactRupiah(amount: number, withPrefix = true): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  const prefix = withPrefix ? 'Rp ' : '';
  if (safe === 0) return `${prefix}0`;
  if (safe >= 1_000_000_000) {
    const val = (safe / 1_000_000_000).toFixed(safe % 1_000_000_000 === 0 ? 0 : 1).replace('.', ',');
    return `${prefix}${val} M`;
  }
  if (safe >= 1_000_000) {
    const val = (safe / 1_000_000).toFixed(safe % 1_000_000 === 0 ? 0 : 1).replace('.', ',');
    return `${prefix}${val} jt`;
  }
  if (safe >= 1_000) {
    const val = Math.round(safe / 1_000).toLocaleString('id-ID');
    return `${prefix}${val} rb`;
  }
  return `${prefix}${safe.toLocaleString('id-ID')}`;
}

export interface YAxisScale {
  scaleMax: number;
  ticks: Array<{ value: number; label: string; ratio: number }>;
}

/**
 * Computes a clean, rounded Y-axis ceiling and evenly spaced ticks for SVG bar charts.
 */
export function buildYAxisScale(maxValue: number, intervals = 4): YAxisScale {
  const safeMax = Number.isFinite(maxValue) && maxValue > 0 ? maxValue : 100_000;
  const roughStep = safeMax / intervals;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const normalized = roughStep / magnitude;

  let niceNormalized = 1;
  if (normalized <= 1) niceNormalized = 1;
  else if (normalized <= 2) niceNormalized = 2;
  else if (normalized <= 2.5) niceNormalized = 2.5;
  else if (normalized <= 5) niceNormalized = 5;
  else niceNormalized = 10;

  const step = Math.max(1, Math.round(niceNormalized * magnitude));
  const scaleMax = step * intervals;

  const ticks: Array<{ value: number; label: string; ratio: number }> = [];
  for (let i = 0; i <= intervals; i += 1) {
    const value = step * i;
    ticks.push({
      value,
      label: formatCompactRupiah(value, true),
      ratio: i / intervals,
    });
  }

  return { scaleMax, ticks };
}
