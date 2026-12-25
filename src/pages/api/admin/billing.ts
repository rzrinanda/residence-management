import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { filterBillableActiveHouses, formatBillingPeriod } from '../../../lib/billing';
import { isSameOriginPost, isValidIsoDate } from '../../../lib/domain';
import { createSupabaseServerClient } from '../../../lib/supabase';

function redirectTagihan(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/tagihan?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }
  if (!locals.session.profile || !isAdminRole(locals.session.profile.role)) {
    return new Response(null, { status: 303, headers: { Location: '/admin/login' } });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return redirectTagihan({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const action = String(form.get('action') ?? '');

  if (action === 'generate_monthly') {
    const billingYear = Number.parseInt(String(form.get('billing_year') ?? ''), 10);
    const billingMonth = Number.parseInt(String(form.get('billing_month') ?? ''), 10);
    const airAmount = Math.max(0, Number.parseInt(String(form.get('air_amount') ?? '0'), 10) || 0);
    const sampahAmount = Math.max(0, Number.parseInt(String(form.get('sampah_amount') ?? '0'), 10) || 0);
    const keamananAmount = Math.max(0, Number.parseInt(String(form.get('keamanan_amount') ?? '0'), 10) || 0);
    const dueDateRaw = String(form.get('due_date') ?? '').trim();

    if (!Number.isInteger(billingYear) || billingYear < 2020 || billingYear > 2100 || !Number.isInteger(billingMonth) || billingMonth < 1 || billingMonth > 12) {
      return redirectTagihan({ error: 'Periode bulan dan tahun tagihan tidak valid.' });
    }
    if (airAmount + sampahAmount + keamananAmount <= 0) {
      return redirectTagihan({ error: 'Total tarif Air, Sampah, dan Keamanan harus lebih dari Rp 0.' });
    }

    const { data: allHouses, error: housesErr } = await supabase
      .from('houses')
      .select('id, status')
      .limit(500);

    if (housesErr || !allHouses) {
      return redirectTagihan({ error: 'Gagal mengambil daftar rumah.' });
    }

    const activeHouses = filterBillableActiveHouses(allHouses as Array<{ id: string; status: string }>);
    const skippedInactive = allHouses.length - activeHouses.length;

    if (activeHouses.length === 0) {
      return redirectTagihan({ error: 'Tidak ada rumah berstatus Aktif untuk dibuatkan tagihan.' });
    }

    const periodLabel = formatBillingPeriod(billingYear, billingMonth);
    if (dueDateRaw && !isValidIsoDate(dueDateRaw)) {
      return redirectTagihan({ error: 'Format tanggal jatuh tempo tidak valid (YYYY-MM-DD).' });
    }
    const dueDate = dueDateRaw || `${billingYear}-${String(billingMonth).padStart(2, '0')}-20`;

    // Check existing monthly bills for this period to avoid duplicates cleanly
    const { data: existingBills } = await supabase
      .from('billing_items')
      .select('house_id')
      .eq('billing_year', billingYear)
      .eq('billing_month', billingMonth)
      .eq('billing_type', 'monthly');

    const alreadyBilled = new Set((existingBills ?? []).map((b) => b.house_id as string));
    const toInsert = activeHouses
      .filter((h) => !alreadyBilled.has(h.id))
      .map((h) => ({
        house_id: h.id,
        billing_year: billingYear,
        billing_month: billingMonth,
        billing_type: 'monthly',
        title: `Iuran Bulanan ${periodLabel}`,
        air_amount: airAmount,
        sampah_amount: sampahAmount,
        keamanan_amount: keamananAmount,
        other_amount: 0,
        status: 'unpaid',
        due_date: dueDate,
        created_by: locals.session.profile!.id,
      }));

    if (toInsert.length === 0) {
      return redirectTagihan({
        year: String(billingYear),
        month: String(billingMonth),
        notice: `Seluruh ${activeHouses.length} rumah aktif sudah memiliki tagihan periode ${periodLabel}. ${skippedInactive} rumah nonaktif dilewati.`,
      });
    }

    const { error: insErr } = await supabase.from('billing_items').insert(toInsert);
    if (insErr) {
      if (insErr.code === '23505') {
        return redirectTagihan({
          year: String(billingYear),
          month: String(billingMonth),
          notice: `Sebagian atau seluruh tagihan periode ${periodLabel} sudah dibuat oleh permintaan lain secara bersamaan.`,
        });
      }
      return redirectTagihan({ error: `Gagal membuat tagihan massal: ${insErr.message}` });
    }

    return redirectTagihan({
      year: String(billingYear),
      month: String(billingMonth),
      notice: `${toInsert.length} tagihan periode ${periodLabel} berhasil dibuat untuk rumah aktif (${skippedInactive} rumah nonaktif otomatis dilewati).`,
    });
  }

  return redirectTagihan({ error: 'Aksi penagihan tidak dikenali.' });
};
