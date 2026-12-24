import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../lib/domain';
import { recordResidentChangeLog } from '../../lib/history';
import { createSupabaseServerClient } from '../../lib/supabase';

function redirectHome(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/?${qs}` },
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
    return redirectHome({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const targetStatus = String(form.get('target_status') ?? '') === 'active' ? 'active' : 'inactive';
  const reason = String(form.get('reason') ?? '').trim().slice(0, 250);

  if (!reason) {
    return redirectHome({
      error: 'Tuliskan alasan pengajuan perubahan status rumah terlebih dahulu.',
    });
  }

  const { data: existingPending } = await supabase
    .from('house_status_requests')
    .select('id')
    .eq('house_id', house.id)
    .eq('status', 'pending')
    .maybeSingle();

  if (existingPending) {
    return redirectHome({
      error: 'Pengajuan perubahan status untuk rumah Anda sedang menunggu peninjauan Admin.',
    });
  }

  const { error } = await supabase.from('house_status_requests').insert({
    house_id: house.id,
    requested_by: profile.id,
    target_status: targetStatus,
    reason,
    status: 'pending',
  });

  if (error) {
    return redirectHome({ error: 'Gagal mengirim pengajuan. Coba kembali.' });
  }

  await recordResidentChangeLog(supabase, {
    houseId: house.id,
    actorId: profile.id,
    category: 'hunian',
    action: 'request_house_status',
    summary:
      targetStatus === 'inactive'
        ? `Mengajukan penonaktifan rumah kosong unit ${house.display_label}: ${reason}`
        : `Mengajukan pengaktifan kembali unit ${house.display_label}: ${reason}`,
    afterData: { target_status: targetStatus, reason },
  });

  return redirectHome({
    notice:
      targetStatus === 'inactive'
        ? `Pengajuan penonaktifan rumah kosong ${house.display_label} sudah dikirim ke Admin.`
        : `Pengajuan pengaktifan kembali ${house.display_label} sudah dikirim ke Admin.`,
  });
};
