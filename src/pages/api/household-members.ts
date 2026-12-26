import type { APIRoute } from 'astro';
import {
  ACTIVATION_TTL_MS,
  generateActivationCode,
  hashActivationCode,
} from '../../lib/activation-token';
import { isSameOriginPost, isValidNik, sanitizeNik } from '../../lib/domain';
import { recordResidentChangeLog } from '../../lib/history';
import { createSupabaseAdminClient, createSupabaseServerClient } from '../../lib/supabase';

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

  if (action === 'update_nik') {
    const nik = sanitizeNik(String(form.get('nik') ?? ''));
    if (nik && !isValidNik(nik)) {
      return redirectProfil({ error: 'Nomor KTP penghuni harus 16 angka jika diisi.' });
    }

    const { error } = await supabase
      .from('household_members')
      .update({ nik })
      .eq('id', memberId)
      .eq('house_id', house.id);

    if (error) {
      return redirectProfil({ error: 'Gagal menyimpan Nomor KTP penghuni.' });
    }

    await recordResidentChangeLog(supabase, {
      houseId: house.id,
      actorId: profile.id,
      category: 'penghuni',
      action: 'update_member_nik',
      summary: `Memperbarui Nomor KTP penghuni tambahan di unit ${house.display_label}.`,
    });

    return redirectProfil({ notice: 'Nomor KTP penghuni berhasil diperbarui.' });
  }

  if (action === 'promote_to_user') {
    if (locals.session.houseRole !== 'head') {
      return redirectProfil({
        error: 'Hanya Kepala Keluarga yang dapat menambahkan user tambahan untuk unit rumah ini.',
      });
    }

    const admin = createSupabaseAdminClient();
    if (!admin) {
      return redirectProfil({ error: 'Konfigurasi server belum lengkap.' });
    }

    const { data: member } = await supabase
      .from('household_members')
      .select('id, full_name, nik, is_active')
      .eq('id', memberId)
      .eq('house_id', house.id)
      .maybeSingle();

    if (!member) {
      return redirectProfil({ error: 'Data penghuni tidak ditemukan.' });
    }
    if (!member.is_active) {
      return redirectProfil({
        error: `Aktifkan kembali status penghuni ${member.full_name} sebelum menjadikannya user tambahan.`,
      });
    }
    if (!member.nik || !isValidNik(member.nik)) {
      return redirectProfil({
        error: `Isi Nomor KTP 16 angka untuk ${member.full_name} terlebih dahulu agar bisa dijadikan user tambahan.`,
      });
    }

    // Check Admin-configured max_users_per_house limit
    const [{ data: settings }, { count: currentHouseUsers }, { count: openMemberReqs }] = await Promise.all([
      admin.from('app_settings').select('max_users_per_house').eq('id', 1).maybeSingle(),
      admin.from('house_users').select('*', { count: 'exact', head: true }).eq('house_id', house.id),
      admin
        .from('registration_requests')
        .select('*', { count: 'exact', head: true })
        .eq('house_id', house.id)
        .eq('member_role', 'member')
        .in('status', ['pending_approval', 'approved_awaiting_password']),
    ]);

    const maxUsers = settings?.max_users_per_house ?? 2;
    const usedSlots = Math.max(1, currentHouseUsers ?? 1) + (openMemberReqs ?? 0);
    if (usedSlots >= maxUsers) {
      return redirectProfil({
        error: `Batas maksimal ${maxUsers} user per rumah sudah tercapai (pengaturan Admin).`,
      });
    }

    // Ensure NIK is not already registered elsewhere
    const [{ data: existingProfile }, { data: existingReq }] = await Promise.all([
      admin.from('profiles').select('id').eq('nik', member.nik).maybeSingle(),
      admin
        .from('registration_requests')
        .select('id, status')
        .eq('nik', member.nik)
        .in('status', ['pending_approval', 'approved_awaiting_password', 'active'])
        .maybeSingle(),
    ]);

    if (existingProfile || existingReq) {
      return redirectProfil({
        error: `Nomor KTP milik ${member.full_name} sudah terdaftar sebagai akun atau sedang menunggu pembuatan password.`,
      });
    }

    // Insert approved_awaiting_password with a one-time 24h activation code
    const activationCode = generateActivationCode();
    const activationTokenHash = hashActivationCode(activationCode);
    const activationExpiresAt = new Date(Date.now() + ACTIVATION_TTL_MS).toISOString();

    const { error: insErr } = await admin.from('registration_requests').insert({
      nik: member.nik,
      house_id: house.id,
      applicant_name: member.full_name,
      member_role: 'member',
      status: 'approved_awaiting_password',
      approved_at: new Date().toISOString(),
      activation_token_hash: activationTokenHash,
      activation_expires_at: activationExpiresAt,
    });

    if (insErr) {
      return redirectProfil({ error: `Gagal mengaktifkan akses user tambahan: ${insErr.message}` });
    }

    await recordResidentChangeLog(supabase, {
      houseId: house.id,
      actorId: profile.id,
      category: 'penghuni',
      action: 'promote_member_to_user',
      summary: `Menambahkan ${member.full_name} sebagai user tambahan unit ${house.display_label}.`,
      afterData: { member_name: member.full_name, member_role: 'member' },
    });

    return redirectProfil({
      notice: `${member.full_name} berhasil ditambahkan sebagai user rumah ${house.display_label}. Berikan Kode Aktivasi sekali pakai ini (berlaku 24 jam): ${activationCode}`,
    });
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
