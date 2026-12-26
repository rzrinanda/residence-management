import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { sanitizeCsvCell } from '../../../lib/domain';
import { evaluateProfileCompleteness } from '../../../lib/profile-completeness';
import { createSupabaseServerClient } from '../../../lib/supabase';

export const GET: APIRoute = async ({ request, cookies, locals }) => {
  if (!locals.session.profile || !isAdminRole(locals.session.profile.role)) {
    return new Response('Akses khusus Admin.', { status: 403 });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return new Response('Koneksi Supabase belum siap.', { status: 500 });
  }

  const { data: houses, error } = await supabase
    .from('houses')
    .select(
      'display_label, status, occupancy_type, profiles:head_of_household_id(full_name, nik, phone, kk_number, avatar_url, avatar_status), household_members(id, is_active), resident_documents(doc_type, verification_status)',
    )
    .order('block_prefix', { ascending: true })
    .order('block_num', { ascending: true })
    .order('house_number', { ascending: true })
    .limit(500);

  if (error || !houses) {
    return new Response('Gagal mengambil data warga.', { status: 500 });
  }

  const header = [
    'Unit Rumah',
    'Status Tagihan',
    'Hunian',
    'Nama Kepala Keluarga',
    'NIK',
    'No HP',
    'No KK',
    'Jumlah Penghuni Tambahan Aktif',
    'Kelengkapan Data (%)',
    'Status KTP',
    'Status KK',
  ];

  const lines = [header.join(',')];

  for (const row of houses as unknown as Array<{
    display_label: string;
    status: string;
    occupancy_type: string;
    profiles: {
      full_name: string;
      nik: string | null;
      phone: string;
      kk_number: string;
      avatar_url: string | null;
      avatar_status: string | null;
    } | null;
    household_members: Array<{ id: string; is_active: boolean }>;
    resident_documents: Array<{ doc_type: string; verification_status: string }>;
  }>) {
    const p = row.profiles;
    const activeMembers = (row.household_members ?? []).filter((m) => m.is_active).length;
    const ktp = (row.resident_documents ?? []).find((d) => d.doc_type === 'ktp');
    const kk = (row.resident_documents ?? []).find((d) => d.doc_type === 'kk');
    const completeness = p
      ? evaluateProfileCompleteness({
          fullName: p.full_name,
          phone: p.phone,
          kkNumber: p.kk_number,
          documents: row.resident_documents ?? [],
          avatarUrl: p.avatar_url,
          avatarStatus: p.avatar_status,
        }).percentage
      : 0;

    lines.push(
      [
        row.display_label,
        row.status,
        row.occupancy_type,
        p?.full_name ?? '',
        p?.nik ?? '',
        p?.phone ?? '',
        p?.kk_number ?? '',
        activeMembers,
        `${completeness}%`,
        ktp ? ktp.verification_status : 'belum_unggah',
        kk ? kk.verification_status : 'belum_unggah',
      ]
        .map(sanitizeCsvCell)
        .join(','),
    );
  }

  const bom = '\uFEFF';
  const fileDate = new Date().toISOString().slice(0, 10);
  return new Response(bom + lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="data-warga-gvub-lcs-${fileDate}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
};
