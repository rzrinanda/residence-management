import type { APIRoute } from 'astro';
import {
  isSameOriginPost,
  parseHouseCode,
  registerCheckSchema,
} from '../../../lib/domain';
import { createSupabaseAdminClient } from '../../../lib/supabase';

function redirectWith(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/daftar?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return redirectWith({
      status: 'error',
      message: 'Konfigurasi SUPABASE_SERVICE_ROLE_KEY di server belum diisi.',
    });
  }

  const form = await request.formData();
  const parsedInput = registerCheckSchema.safeParse({
    nik: String(form.get('nik') ?? ''),
    houseCode: String(form.get('house_code') ?? ''),
    applicantName: String(form.get('applicant_name') ?? ''),
  });

  if (!parsedInput.success) {
    const firstMsg = parsedInput.error.issues[0]?.message ?? 'Input tidak valid.';
    return redirectWith({
      status: 'error',
      message: firstMsg,
      nik: String(form.get('nik') ?? ''),
      house: String(form.get('house_code') ?? ''),
    });
  }

  const { nik, houseCode, applicantName } = parsedInput.data;
  const parsedHouse = parseHouseCode(houseCode);
  if (!parsedHouse) {
    return redirectWith({
      status: 'error',
      message: 'Format nomor rumah tidak valid. Contoh yang benar: D1 No 2 atau B No 11.',
      nik,
      house: houseCode,
    });
  }

  // 1. Find the house in master 240 units
  const { data: house, error: houseErr } = await admin
    .from('houses')
    .select('id, display_label, head_of_household_id, status')
    .eq('block', parsedHouse.block)
    .eq('house_number', parsedHouse.houseNumber)
    .maybeSingle();

  if (houseErr) {
    return redirectWith({
      status: 'error',
      message: 'Gagal memeriksa master data rumah. Coba beberapa saat lagi.',
      nik,
      house: parsedHouse.displayLabel,
    });
  }

  if (!house) {
    return redirectWith({
      status: 'error',
      message: `Unit ${parsedHouse.displayLabel} belum ada di master data perumahan. Hubungi Admin pengurus.`,
      nik,
      house: parsedHouse.displayLabel,
    });
  }

  // 2. Check existing registration records for this NIK
  const { data: existingByNik } = await admin
    .from('registration_requests')
    .select('id, house_id, status, rejection_reason')
    .eq('nik', nik)
    .in('status', ['pending_approval', 'approved_awaiting_password', 'active'])
    .maybeSingle();

  if (existingByNik) {
    if (existingByNik.house_id !== house.id) {
      return redirectWith({
        status: 'error',
        message: 'Nomor KTP ini sudah terhubung dengan unit rumah lain. Hubungi Admin jika ada perubahan data.',
        nik,
        house: parsedHouse.displayLabel,
      });
    }

    if (existingByNik.status === 'active') {
      return redirectWith({
        status: 'already_active',
        message: 'Akun dengan Nomor KTP ini sudah aktif. Silakan masuk di halaman Login menggunakan Nomor KTP dan Password.',
        nik,
        house: house.display_label,
      });
    }

    if (existingByNik.status === 'pending_approval') {
      return redirectWith({
        status: 'pending',
        message: `Pendaftaran untuk ${house.display_label} sudah tercatat dan sedang menunggu persetujuan Admin.`,
        nik,
        house: house.display_label,
      });
    }

    if (existingByNik.status === 'approved_awaiting_password') {
      return redirectWith({
        status: 'approved',
        step: 'password',
        nik,
        house: house.display_label,
      });
    }
  }

  // 3. Ensure NIK does not already belong to an active profile (e.g., Admin created directly)
  const { data: existingProfile } = await admin
    .from('profiles')
    .select('id')
    .eq('nik', nik)
    .maybeSingle();

  if (existingProfile) {
    return redirectWith({
      status: 'already_active',
      message: 'Nomor KTP ini sudah memiliki akun aktif. Silakan masuk di halaman Login.',
      nik,
      house: house.display_label,
    });
  }

  // 4. Enforce 1 House = 1 Head of Household (check active holder or another open request)
  if (house.head_of_household_id) {
    return redirectWith({
      status: 'error',
      message: `Unit ${house.display_label} sudah memiliki Kepala Keluarga terdaftar. Hubungi Admin jika terjadi pergantian penghuni.`,
      nik,
      house: house.display_label,
    });
  }

  const { data: existingByHouse } = await admin
    .from('registration_requests')
    .select('id, status')
    .eq('house_id', house.id)
    .in('status', ['pending_approval', 'approved_awaiting_password', 'active'])
    .maybeSingle();

  if (existingByHouse) {
    return redirectWith({
      status: 'error',
      message: `Unit ${house.display_label} sedang memiliki pengajuan pendaftaran aktif lain. Hubungi Admin untuk klarifikasi.`,
      nik,
      house: house.display_label,
    });
  }

  // 5. Create new pending registration request
  const { error: insertErr } = await admin.from('registration_requests').insert({
    nik,
    house_id: house.id,
    applicant_name: applicantName,
    status: 'pending_approval',
  });

  if (insertErr) {
    return redirectWith({
      status: 'error',
      message: 'Gagal menyimpan pendaftaran. Periksa kembali Nomor KTP dan Nomor Rumah Anda.',
      nik,
      house: house.display_label,
    });
  }

  return redirectWith({
    status: 'submitted',
    message: `Pendaftaran untuk ${house.display_label} berhasil dikirim. Setelah disetujui Admin, masukkan kembali Nomor KTP dan Nomor Rumah di halaman ini untuk membuat password.`,
    nik,
    house: house.display_label,
  });
};
