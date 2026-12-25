import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import { createSupabaseServerClient } from '../../../lib/supabase';

function redirectTarget(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/pendaftaran?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  if (!locals.session.profile || !isAdminRole(locals.session.profile.role)) {
    return new Response(null, { status: 303, headers: { Location: '/login' } });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return redirectTarget({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const reqId = String(form.get('status_request_id') ?? '');
  const decision = String(form.get('decision') ?? '') === 'approved' ? 'approved' : 'rejected';
  const reviewNotes = String(form.get('review_notes') ?? '').trim().slice(0, 200);

  if (!reqId) {
    return redirectTarget({ error: 'ID pengajuan status rumah tidak valid.' });
  }

  const { data: reqRow } = await supabase
    .from('house_status_requests')
    .select('id, house_id, target_status, reason, status')
    .eq('id', reqId)
    .eq('status', 'pending')
    .maybeSingle();

  if (!reqRow) {
    return redirectTarget({ error: 'Pengajuan sudah diproses sebelumnya.' });
  }

  const { error: updReqErr } = await supabase
    .from('house_status_requests')
    .update({
      status: decision,
      reviewed_by: locals.session.profile.id,
      reviewed_at: new Date().toISOString(),
      review_notes: reviewNotes,
    })
    .eq('id', reqId);

  if (updReqErr) {
    return redirectTarget({ error: 'Gagal menyimpan keputusan pengajuan.' });
  }

  if (decision === 'approved') {
    const houseUpdate =
      reqRow.target_status === 'inactive'
        ? {
            status: 'inactive',
            occupancy_type: 'vacant',
            deactivated_at: new Date().toISOString(),
            deactivated_reason: reqRow.reason || 'Pengajuan rumah kosong disetujui Admin',
          }
        : {
            status: 'active',
            occupancy_type: 'owner',
            deactivated_at: null,
            deactivated_reason: '',
          };

    await supabase.from('houses').update(houseUpdate).eq('id', reqRow.house_id);
  }

  return redirectTarget({
    notice:
      decision === 'approved'
        ? 'Pengajuan perubahan status rumah disetujui dan langsung diterapkan.'
        : 'Pengajuan perubahan status rumah ditolak.',
  });
};
