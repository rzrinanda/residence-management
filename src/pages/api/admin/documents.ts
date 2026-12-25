import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import { createSupabaseServerClient } from '../../../lib/supabase';

function redirectWarga(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/warga?${qs}` },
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
    return redirectWarga({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const docId = String(form.get('doc_id') ?? '').trim();
  const decisionRaw = String(form.get('decision') ?? '').trim();
  const notes = String(form.get('notes') ?? '').trim().slice(0, 200);

  if (!docId || (decisionRaw !== 'verified' && decisionRaw !== 'rejected')) {
    return redirectWarga({ error: 'ID dokumen atau pilihan verifikasi tidak valid.' });
  }
  const decision = decisionRaw;

  const { error } = await supabase
    .from('resident_documents')
    .update({
      verification_status: decision,
      verified_by: locals.session.profile.id,
      verified_at: new Date().toISOString(),
      notes,
    })
    .eq('id', docId);

  if (error) {
    return redirectWarga({ error: `Gagal memperbarui status dokumen: ${error.message}` });
  }

  return redirectWarga({
    notice:
      decision === 'verified'
        ? 'Dokumen warga ditandai Terverifikasi.'
        : 'Dokumen ditolak agar warga dapat mengunggah ulang.',
  });
};
