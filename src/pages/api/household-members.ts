import type { APIRoute } from 'astro';
import { isSameOriginPost, sanitizeNik } from '../../lib/domain';
import { recordResidentChangeLog } from '../../lib/history';
import { createSupabaseServerClient } from '../../lib/supabase';

const VALID_RELATIONS = new Set(['pasangan', 'anak', 'orang_tua', 'kerabat', 'art', 'lainnya']);

function redirectProfil(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/profil?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  const { profile, house } = locals.session;
  if (!profile || !house) {
    return new Response(null, { status: 303, headers: { Location: '/login' } });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return redirectProfil({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const action = String(form.get('action') ?? '');

  if (action === 'add') {
    const full_name = String(form.get('full_name') ?? '').trim().slice(0, 120);
    const rawRel = String(form.get('relationship') ?? 'lainnya');
    const relationship = VALID_RELATIONS.has(rawRel) ? rawRel : 'lainnya';
    const nik = sanitizeNik(String(form.get('nik') ?? ''));
    const phone = String(form.get('phone') ?? '').trim().slice(0, 30);

    if (full_name.length < 2) {
      return redirectProfil({ error: 'Nama penghuni minimal 2 karakter.' });
    }
    if (nik && nik.length !== 16) {
      return redirectProfil({ error: 'NIK penghuni harus 16 angka jika diisi.' });
    }

    const { error } = await supabase.from('household_members').insert({
      house_id: house.id,
      full_name,
      relationship,
      nik,
      phone,
      is_active: true,
    });

    if (error) {
      return redirectProfil({ error: `Gagal menambah penghuni: ${error.message}` });
    }

    await recordResidentChangeLog(supabase, {
      houseId: house.id,
      actorId: profile.id,
      category: 'penghuni',
      action: 'add_member',
      summary: `Menambahkan penghuni ${full_name} (${relationship}) di unit ${house.display_label}.`,
      afterData: { full_name, relationship, phone },
    });

    return redirectProfil({ notice: `${full_name} berhasil ditambahkan ke daftar penghuni rumah.` });
  }

  const memberId = String(form.get('member_id') ?? '');
  if (!memberId) {
    return redirectProfil({ error: 'ID penghuni tidak valid.' });
  }

  if (action === 'toggle') {
    const nextActive = String(form.get('next_active') ?? '') === 'true';
    const { error } = await supabase
      .from('household_members')
      .update({ is_active: nextActive })
      .eq('id', memberId)
      .eq('house_id', house.id);

    if (error) {
      return redirectProfil({ error: 'Gagal mengubah status penghuni.' });
    }

    await recordResidentChangeLog(supabase, {
      houseId: house.id,
      actorId: profile.id,
      category: 'penghuni',
      action: 'toggle_member',
      summary: nextActive
        ? `Mengaktifkan kembali salah satu penghuni di unit ${house.display_label}.`
        : `Menonaktifkan salah satu penghuni di unit ${house.display_label}.`,
      afterData: { member_id: memberId, is_active: nextActive },
    });

    return redirectProfil({
      notice: nextActive ? 'Penghuni diaktifkan kembali.' : 'Penghuni ditandai tidak lagi tinggal di rumah.',
    });
  }

  if (action === 'delete') {
    const { error } = await supabase
      .from('household_members')
      .delete()
      .eq('id', memberId)
      .eq('house_id', house.id);

    if (error) {
      return redirectProfil({ error: 'Gagal menghapus data penghuni.' });
    }

    await recordResidentChangeLog(supabase, {
      houseId: house.id,
      actorId: profile.id,
      category: 'penghuni',
      action: 'delete_member',
      summary: `Menghapus data penghuni tambahan dari unit ${house.display_label}.`,
      beforeData: { member_id: memberId },
    });

    return redirectProfil({ notice: 'Data penghuni dihapus.' });
  }

  return redirectProfil({ error: 'Aksi tidak dikenali.' });
};
