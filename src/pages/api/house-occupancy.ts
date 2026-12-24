import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../lib/domain';
import { OCCUPANCY_LABELS, recordResidentChangeLog } from '../../lib/history';
import { createSupabaseAdminClient, createSupabaseServerClient } from '../../lib/supabase';

const VALID_OCCUPANCY = new Set(['owner', 'tenant', 'vacant']);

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

  const admin = createSupabaseAdminClient();
  const userSupabase = createSupabaseServerClient(request, cookies);
  if (!admin || !userSupabase) {
    return redirectProfil({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const nextOccupancy = String(form.get('occupancy_type') ?? '').trim();
  if (!VALID_OCCUPANCY.has(nextOccupancy)) {
    return redirectProfil({ error: 'Pilihan status penempatan tidak valid.' });
  }

  if (nextOccupancy === house.occupancy_type) {
    return redirectProfil({ notice: 'Status penempatan rumah sudah sesuai.' });
  }

  // Update ONLY occupancy_type via server-verified house ownership (cannot alter billing status directly)
  const { error } = await admin
    .from('houses')
    .update({ occupancy_type: nextOccupancy })
    .eq('id', house.id)
    .eq('head_of_household_id', profile.id);

  if (error) {
    return redirectProfil({ error: `Gagal memperbarui status penempatan: ${error.message}` });
  }

  const prevLabel = OCCUPANCY_LABELS[house.occupancy_type] ?? house.occupancy_type;
  const nextLabel = OCCUPANCY_LABELS[nextOccupancy] ?? nextOccupancy;

  await recordResidentChangeLog(userSupabase, {
    houseId: house.id,
    actorId: profile.id,
    category: 'hunian',
    action: 'update_occupancy',
    summary: `Mengubah status penempatan unit ${house.display_label} dari ${prevLabel} menjadi ${nextLabel}.`,
    beforeData: { occupancy_type: house.occupancy_type },
    afterData: { occupancy_type: nextOccupancy },
  });

  return redirectProfil({
    notice: `Status penempatan rumah diubah menjadi ${nextLabel} dan notifikasi telah dikirim ke Admin.`,
  });
};
