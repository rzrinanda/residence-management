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
      .filter((e) => e.expense_date.startsWith(prefix))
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
