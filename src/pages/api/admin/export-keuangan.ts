import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { formatTransferDateTime } from '../../../lib/billing';
import { getNextMonthStartIso, sanitizeCsvCell } from '../../../lib/domain';
import { createSupabaseServerClient } from '../../../lib/supabase';

export const GET: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!locals.session.profile || !isAdminRole(locals.session.profile.role)) {
    return new Response('Akses khusus Admin.', { status: 403 });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return new Response('Koneksi Supabase belum siap.', { status: 500 });
  }

  const now = new Date();
  const parsedYear = Number.parseInt(url.searchParams.get('year') ?? String(now.getFullYear()), 10);
  const parsedMonth = Number.parseInt(url.searchParams.get('month') ?? String(now.getMonth() + 1), 10);
  const year = Number.isInteger(parsedYear) && parsedYear >= 2020 && parsedYear <= 2100 ? parsedYear : now.getFullYear();
  const month = Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth : now.getMonth() + 1;
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
  const nextMonthStart = getNextMonthStartIso(year, month);

  const [paymentsRes, expensesRes] = await Promise.all([
    supabase
      .from('payments')
      .select(
        'receipt_number, transfer_date, amount_paid, sender_name, houses:house_id(display_label), billing_items:billing_item_id!inner(billing_year, billing_month, air_amount, sampah_amount, keamanan_amount)',
      )
      .eq('status', 'confirmed')
      .eq('billing_items.billing_year', year)
      .eq('billing_items.billing_month', month)
      .order('verified_at', { ascending: true })
      .limit(2000),
    supabase
      .from('expenses')
      .select('expense_date, category, description, amount')
      .gte('expense_date', `${monthPrefix}-01`)
      .lt('expense_date', nextMonthStart)
      .order('expense_date', { ascending: true })
      .limit(2000),
  ]);

  if (paymentsRes.error || expensesRes.error) {
    return new Response('Gagal mengambil data laporan keuangan.', { status: 500 });
  }

  const lines = ['Jenis,Tanggal,Referensi,Unit atau Kategori,Keterangan,Nominal'];

  for (const p of (paymentsRes.data ?? []) as unknown as Array<{
    receipt_number: string | null;
    transfer_date: string;
    amount_paid: number;
    sender_name: string;
    houses: { display_label: string } | null;
    billing_items: { billing_year: number; billing_month: number; air_amount: number; sampah_amount: number; keamanan_amount: number } | null;
  }>) {
    lines.push(
      [
        'PEMASUKAN',
        formatTransferDateTime(p.transfer_date),
        p.receipt_number ?? '',
        p.houses?.display_label ?? '',
        `Iuran (${p.sender_name || '-'})`,
        p.amount_paid,
      ]
        .map(sanitizeCsvCell)
        .join(','),
    );
  }

  for (const e of (expensesRes.data ?? []) as Array<{
    expense_date: string;
    category: string;
    description: string;
    amount: number;
  }>) {
    lines.push(
      ['PENGELUARAN', e.expense_date, '', e.category, e.description, -e.amount]
        .map(sanitizeCsvCell)
        .join(','),
    );
  }

  return new Response('\uFEFF' + lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="laporan-keuangan-gvub-lcs-${monthPrefix}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
};
