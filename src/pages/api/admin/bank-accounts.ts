import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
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

  if (action === 'update_rates') {
    const water_flat_rate = Math.max(0, Number.parseInt(String(form.get('water_flat_rate') ?? '0'), 10) || 0);
    const sampah_rate = Math.max(0, Number.parseInt(String(form.get('sampah_rate') ?? '0'), 10) || 0);
    const keamanan_rate = Math.max(0, Number.parseInt(String(form.get('keamanan_rate') ?? '0'), 10) || 0);
    const water_billing_mode = String(form.get('water_billing_mode') ?? 'flat') === 'metered' ? 'metered' : 'flat';
    const water_rate_per_m3 = Math.max(0, Number.parseInt(String(form.get('water_rate_per_m3') ?? '0'), 10) || 0);

    const { error } = await supabase
      .from('app_settings')
      .update({
        water_flat_rate,
        sampah_rate,
        keamanan_rate,
        water_billing_mode,
        water_rate_per_m3,
      })
      .eq('id', 1);

    if (error) {
      return redirectTagihan({ error: `Gagal menyimpan tarif default: ${error.message}` });
    }
    return redirectTagihan({ notice: 'Tarif default Air, Sampah, dan Keamanan berhasil disimpan.' });
  }

  if (action === 'add_bank') {
    const bank_name = String(form.get('bank_name') ?? '').trim().slice(0, 60);
    const account_number = String(form.get('account_number') ?? '').trim().slice(0, 40);
    const account_holder = String(form.get('account_holder') ?? '').trim().slice(0, 120);

    if (bank_name.length < 2 || account_number.length < 5 || account_holder.length < 2) {
      return redirectTagihan({ error: 'Lengkapi nama bank, nomor rekening, dan nama pemilik rekening.' });
    }

    const { error } = await supabase.from('bank_accounts').insert({
      bank_name,
      account_number,
      account_holder,
      is_active: true,
    });

    if (error) {
      return redirectTagihan({ error: `Gagal menambah rekening: ${error.message}` });
    }
    return redirectTagihan({ notice: `Rekening ${bank_name} berhasil ditambahkan.` });
  }

  const bankId = String(form.get('bank_id') ?? '');
  if (!bankId) {
    return redirectTagihan({ error: 'ID rekening tidak valid.' });
  }

  if (action === 'toggle_bank') {
    const nextActive = String(form.get('next_active') ?? '') === 'true';
    const { error } = await supabase
      .from('bank_accounts')
      .update({ is_active: nextActive })
      .eq('id', bankId);

    if (error) {
      return redirectTagihan({ error: 'Gagal mengubah status rekening.' });
    }
    return redirectTagihan({ notice: nextActive ? 'Rekening diaktifkan.' : 'Rekening dinonaktifkan.' });
  }

  if (action === 'delete_bank') {
    const { error } = await supabase.from('bank_accounts').delete().eq('id', bankId);
    if (error) {
      return redirectTagihan({ error: 'Gagal menghapus rekening.' });
    }
    return redirectTagihan({ notice: 'Rekening dihapus.' });
  }

  return redirectTagihan({ error: 'Aksi tidak dikenali.' });
};
