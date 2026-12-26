import type { APIRoute } from 'astro';
import { verifyActivationCode } from '../../../lib/activation-token';
import {
  activatePasswordSchema,
  isSameOriginPost,
  nikToInternalEmail,
  parseHouseCode,
} from '../../../lib/domain';
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
  getSupabaseConfig,
} from '../../../lib/supabase';

function redirectDaftar(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/daftar?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, cookies, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  const admin = createSupabaseAdminClient();
  const serverSupabase = createSupabaseServerClient(request, cookies);
  const { internalEmailDomain } = getSupabaseConfig();

  if (!admin || !serverSupabase) {
    return redirectDaftar({
      status: 'error',
      message: 'Konfigurasi Supabase di server belum lengkap.',
    });
  }

  const form = await request.formData();
  const activationCode = String(form.get('activation_code') ?? '').trim();
  const parsed = activatePasswordSchema.safeParse({
    nik: String(form.get('nik') ?? ''),
    houseCode: String(form.get('house_code') ?? ''),
    password: String(form.get('password') ?? ''),
    confirmPassword: String(form.get('confirm_password') ?? ''),
  });

  if (!parsed.success) {
    return redirectDaftar({
      status: 'error',
      step: 'password',
      message: parsed.error.issues[0]?.message ?? 'Password tidak valid.',
      house: String(form.get('house_code') ?? ''),
    });
  }

  const { nik, houseCode, password } = parsed.data;
  const parsedHouse = parseHouseCode(houseCode);
  if (!parsedHouse) {
    return redirectDaftar({
      status: 'error',
      message: 'Format nomor rumah tidak valid.',
      house: houseCode,
    });
  }

  const { data: house } = await admin
    .from('houses')
    .select('id, display_label, head_of_household_id')
    .eq('block', parsedHouse.block)
    .eq('house_number', parsedHouse.houseNumber)
    .maybeSingle();

  if (!house) {
    return redirectDaftar({
      status: 'error',
      message: 'Unit rumah tidak ditemukan.',
      house: parsedHouse.displayLabel,
    });
  }

  // Strictly require status = approved_awaiting_password so active accounts can never be hijacked
  const { data: regReq } = await admin
    .from('registration_requests')
    .select(
      'id, nik, house_id, applicant_name, status, auth_user_id, member_role, activation_token_hash, activation_expires_at',
    )
    .eq('nik', nik)
    .eq('house_id', house.id)
    .eq('status', 'approved_awaiting_password')
    .maybeSingle();

  if (!regReq) {
    return redirectDaftar({
      status: 'error',
      message: 'Pendaftaran belum disetujui Admin atau akun sudah aktif. Silakan cek status terlebih dahulu.',
      house: house.display_label,
    });
  }

  // Enforce one-time activation code verification whenever a token hash was issued on approval/reset
  if (regReq.activation_token_hash) {
    const validCode = verifyActivationCode(
      activationCode,
      regReq.activation_token_hash as string,
      regReq.activation_expires_at as string | null,
    );
    if (!validCode) {
      return redirectDaftar({
        status: 'error',
        step: 'password',
        message: 'Kode Aktivasi tidak valid atau sudah kedaluwarsa. Minta kode baru dari Admin.',
        house: house.display_label,
      });
    }
  }

  // Atomically claim the approved_awaiting_password row before mutating Auth to prevent race conditions
  const { data: claimedReg, error: claimErr } = await admin
    .from('registration_requests')
    .update({
      status: 'active',
      activation_token_hash: null,
      activation_expires_at: null,
      activated_at: new Date().toISOString(),
    })
    .eq('id', regReq.id)
    .eq('status', 'approved_awaiting_password')
    .select('id')
    .maybeSingle();

  if (claimErr || !claimedReg) {
    return redirectDaftar({
      status: 'error',
      message: 'Pendaftaran sudah diaktifkan sebelumnya. Silakan masuk di halaman Login.',
      house: house.display_label,
    });
  }

  const rollbackClaim = async () => {
    await admin
      .from('registration_requests')
      .update({
        status: 'approved_awaiting_password',
        activation_token_hash: regReq.activation_token_hash,
        activation_expires_at: regReq.activation_expires_at,
        activated_at: null,
      })
      .eq('id', regReq.id);
  };

  const internalEmail = nikToInternalEmail(nik, internalEmailDomain);
  let authUserId = regReq.auth_user_id as string | null;

  if (authUserId) {
    // Admin triggered a password reset for an existing resident account
    const { error: updAuthErr } = await admin.auth.admin.updateUserById(authUserId, {
      password,
      email_confirm: true,
    });
    if (updAuthErr) {
      await rollbackClaim();
      return redirectDaftar({
        status: 'error',
        step: 'password',
        message: 'Gagal memperbarui password akun. Coba lagi.',
        house: house.display_label,
      });
    }
  } else {
    // First-time activation: create Supabase Auth user with internal email alias
    const { data: createdAuth, error: createAuthErr } = await admin.auth.admin.createUser({
      email: internalEmail,
      password,
      email_confirm: true,
      app_metadata: { role: 'user', nik },
    });

    if (createAuthErr || !createdAuth.user) {
      await rollbackClaim();
      return redirectDaftar({
        status: 'error',
        step: 'password',
        message: 'Gagal mengaktifkan akun login. Hubungi Admin jika masalah berlanjut.',
        house: house.display_label,
      });
    }

    authUserId = createdAuth.user.id;

    // Create profile
    const { error: profErr } = await admin.from('profiles').upsert({
      id: authUserId,
      role: 'user',
      nik,
      full_name: regReq.applicant_name || `Kepala Keluarga ${house.display_label}`,
      is_active: true,
    });

    if (profErr) {
      await rollbackClaim();
      return redirectDaftar({
        status: 'error',
        step: 'password',
        message: 'Gagal menyimpan profil warga. Hubungi Admin.',
        house: house.display_label,
      });
    }

    const memberRole = regReq.member_role === 'member' ? 'member' : 'head';

    // Link user to house_users; only update houses.head_of_household_id for 'head'
    if (memberRole === 'head') {
      if (!house.head_of_household_id || house.head_of_household_id === authUserId) {
        const { error: houseLinkErr } = await admin
          .from('houses')
          .update({ head_of_household_id: authUserId })
          .eq('id', house.id);

        if (houseLinkErr) {
          await rollbackClaim();
          return redirectDaftar({
            status: 'error',
            step: 'password',
            message: 'Unit rumah sudah ditautkan ke Kepala Keluarga lain. Hubungi Admin.',
            house: house.display_label,
          });
        }
      }
    }

    await admin.from('house_users').upsert(
      {
        house_id: house.id,
        user_id: authUserId,
        member_role: memberRole,
      },
      { onConflict: 'user_id' },
    );

    await admin
      .from('registration_requests')
      .update({ auth_user_id: authUserId })
      .eq('id', regReq.id);
  }

  cookies.delete('gvub_reg_ctx', { path: '/daftar' });

  // Automatically sign the resident in and redirect straight to Home
  const { error: signInErr } = await serverSupabase.auth.signInWithPassword({
    email: internalEmail,
    password,
  });

  if (signInErr) {
    return new Response(null, {
      status: 303,
      headers: {
        Location: '/login?status=activated',
      },
    });
  }

  return new Response(null, {
    status: 303,
    headers: { Location: '/?welcome=1' },
  });
};
