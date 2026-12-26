import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { randomBytes } from 'node:crypto';
import {
  ACTIVATION_TTL_MS,
  generateActivationCode,
  hashActivationCode,
} from '../../../lib/activation-token';
import {
  isSameOriginPost,
  maskNik,
  verifyAdminUsernameConfirmation,
} from '../../../lib/domain';
import { createSupabaseAdminClient } from '../../../lib/supabase';

function redirectWarga(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/warga?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  const { session } = locals;
  if (!session.profile || !isAdminRole(session.profile.role)) {
    return new Response(null, { status: 303, headers: { Location: '/admin/login' } });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return redirectWarga({
      error: 'Konfigurasi SUPABASE_SERVICE_ROLE_KEY di server belum diisi.',
    });
  }

  const form = await request.formData();
  const targetUserId = String(form.get('user_id') ?? '').trim();
  const houseId = String(form.get('house_id') ?? '').trim();
  const confirmUsername = String(form.get('confirm_username') ?? '');

  if (!targetUserId || !houseId) {
    return redirectWarga({
      error: 'Data akun warga atau unit rumah tidak lengkap.',
    });
  }

  // Strictly verify Admin typed their own username as explicit confirmation
  if (!verifyAdminUsernameConfirmation(confirmUsername, session.profile.username)) {
    return redirectWarga({
      error: 'Konfirmasi gagal. Username admin yang diketik tidak sesuai dengan akun Anda.',
    });
  }

  // Verify target user is an active resident linked to the house
  const { data: targetProfile } = await admin
    .from('profiles')
    .select('id, role, nik, full_name, is_active')
    .eq('id', targetUserId)
    .maybeSingle();

  if (!targetProfile || targetProfile.role !== 'user' || !targetProfile.nik) {
    return redirectWarga({
      error: 'Akun warga tidak ditemukan atau tidak memiliki Nomor KTP.',
    });
  }

  const [{ data: house }, { data: houseUser }] = await Promise.all([
    admin
      .from('houses')
      .select('id, display_label, head_of_household_id')
      .eq('id', houseId)
      .maybeSingle(),
    admin
      .from('house_users')
      .select('member_role')
      .eq('house_id', houseId)
      .eq('user_id', targetUserId)
      .maybeSingle(),
  ]);

  if (!house) {
    return redirectWarga({ error: 'Unit rumah tidak ditemukan.' });
  }

  const isHead = house.head_of_household_id === targetUserId;
  if (!isHead && !houseUser) {
    return redirectWarga({
      error: 'Akun warga tersebut tidak terhubung dengan unit rumah yang dipilih.',
    });
  }

  const memberRole: 'head' | 'member' =
    houseUser?.member_role === 'member' ? 'member' : 'head';

  // 1. Immediately invalidate the old password with a high-entropy random secret
  const lockedPassword = `Rst!${randomBytes(24).toString('base64url')}`;
  const { error: authUpdErr } = await admin.auth.admin.updateUserById(targetUserId, {
    password: lockedPassword,
  });

  if (authUpdErr) {
    return redirectWarga({
      error: 'Gagal mereset password di server autentikasi. Coba beberapa saat lagi.',
    });
  }

  // 2. Move registration_requests to approved_awaiting_password with a one-time 24h activation code
  const nowIso = new Date().toISOString();
  const activationCode = generateActivationCode();
  const activationTokenHash = hashActivationCode(activationCode);
  const activationExpiresAt = new Date(Date.now() + ACTIVATION_TTL_MS).toISOString();

  const { data: existingReg } = await admin
    .from('registration_requests')
    .select('id')
    .eq('nik', targetProfile.nik)
    .eq('house_id', house.id)
    .in('status', ['pending_approval', 'approved_awaiting_password', 'active'])
    .maybeSingle();

  if (existingReg) {
    const { error: regUpdErr } = await admin
      .from('registration_requests')
      .update({
        status: 'approved_awaiting_password',
        auth_user_id: targetUserId,
        approved_by: session.profile.id,
        approved_at: nowIso,
        activation_token_hash: activationTokenHash,
        activation_expires_at: activationExpiresAt,
        rejection_reason: null,
      })
      .eq('id', existingReg.id);

    if (regUpdErr) {
      return redirectWarga({
        error: 'Password lama sudah dinonaktifkan, tetapi status aktivasi gagal diperbarui.',
      });
    }
  } else {
    const { error: regInsErr } = await admin.from('registration_requests').insert({
      nik: targetProfile.nik,
      house_id: house.id,
      applicant_name: targetProfile.full_name || `Warga ${house.display_label}`,
      member_role: memberRole,
      status: 'approved_awaiting_password',
      auth_user_id: targetUserId,
      approved_by: session.profile.id,
      approved_at: nowIso,
      activation_token_hash: activationTokenHash,
      activation_expires_at: activationExpiresAt,
    });

    if (regInsErr) {
      return redirectWarga({
        error: 'Password lama sudah dinonaktifkan, tetapi tiket aktivasi ulang gagal dibuat.',
      });
    }
  }

  // 3. Record audit trail in resident_change_logs using actual schema columns
  const { error: logErr } = await admin.from('resident_change_logs').insert({
    house_id: house.id,
    actor_id: session.profile.id,
    category: 'profil',
    action: 'admin_reset_password',
    summary: `Admin mereset password akun ${targetProfile.full_name || 'Warga'} (NIK ${maskNik(targetProfile.nik)}) untuk aktivasi ulang`,
    after_data: {
      actor_name: session.profile.full_name || session.profile.username || 'Admin',
      target_user_id: targetUserId,
      target_nik_masked: maskNik(targetProfile.nik),
      confirmed_by_username: session.profile.username,
    },
    is_read_by_admin: true,
    read_by: session.profile.id,
    read_at: nowIso,
  });
  if (logErr) {
    console.error('[reset-user-password] failed to insert audit log:', logErr.message);
  }

  return redirectWarga({
    notice: `Password untuk ${targetProfile.full_name || 'Warga'} (${house.display_label}) berhasil direset. Berikan Kode Aktivasi sekali pakai ini kepada warga (berlaku 24 jam): ${activationCode}`,
  });
};
