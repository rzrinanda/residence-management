import type { APIRoute } from 'astro';
import { isAdminRole } from '../../../lib/auth';
import { isSameOriginPost } from '../../../lib/domain';
import { deleteStorageObjectSafe } from '../../../lib/media';
import { createSupabaseAdminClient } from '../../../lib/supabase';

function redirectApproval(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/pendaftaran?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  const { profile } = locals.session;
  if (!profile || !isAdminRole(profile.role)) {
    return new Response(null, { status: 303, headers: { Location: '/admin/login' } });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return redirectApproval({ error: 'Koneksi admin Supabase belum siap.' });
  }

  const form = await request.formData();
  const targetProfileId = String(form.get('profile_id') ?? '').trim();
  const decision = String(form.get('decision') ?? '').trim();
  const rejectionReason = String(form.get('rejection_reason') ?? '').trim().slice(0, 240);

  if (!targetProfileId || (decision !== 'approved' && decision !== 'rejected')) {
    return redirectApproval({ error: 'Parameter persetujuan foto tidak valid.' });
  }

  const { data: targetRow, error: fetchErr } = await admin
    .from('profiles')
    .select('id, full_name, avatar_url, pending_avatar_url, avatar_status')
    .eq('id', targetProfileId)
    .maybeSingle();

  if (fetchErr || !targetRow) {
    return redirectApproval({ error: 'Data profil warga tidak ditemukan.' });
  }

  const nowIso = new Date().toISOString();

  if (decision === 'rejected') {
    if (rejectionReason.length < 3) {
      return redirectApproval({
        error: 'Alasan penolakan foto wajib diisi (minimal 3 karakter) agar warga dapat mengunggah ulang dengan benar.',
      });
    }

    const { error: rejErr } = await admin
      .from('profiles')
      .update({
        pending_avatar_url: null,
        avatar_status: 'rejected',
        avatar_rejection_reason: rejectionReason,
        avatar_reviewed_by: profile.id,
        avatar_reviewed_at: nowIso,
      })
      .eq('id', targetProfileId);

    if (rejErr) {
      return redirectApproval({ error: `Gagal menolak foto: ${rejErr.message}` });
    }

    if (targetRow.pending_avatar_url) {
      await deleteStorageObjectSafe(admin, targetRow.pending_avatar_url as string);
    }

    return redirectApproval({
      notice: `Foto Kepala Keluarga ${targetRow.full_name || 'warga'} ditolak dengan alasan: "${rejectionReason}". Warga dapat mengunggah ulang.`,
    });
  }

  // Approve: promote pending_avatar_url -> avatar_url
  const pendingUrl = (targetRow.pending_avatar_url as string | null) ?? null;
  if (!pendingUrl) {
    return redirectApproval({ error: 'Tidak ada foto tertunda untuk disetujui pada profil ini.' });
  }

  const { error: appErr } = await admin
    .from('profiles')
    .update({
      avatar_url: pendingUrl,
      pending_avatar_url: null,
      avatar_status: 'approved',
      avatar_rejection_reason: '',
      avatar_reviewed_by: profile.id,
      avatar_reviewed_at: nowIso,
    })
    .eq('id', targetProfileId);

  if (appErr) {
    return redirectApproval({ error: `Gagal menyetujui foto: ${appErr.message}` });
  }

  if (targetRow.avatar_url && targetRow.avatar_url !== pendingUrl) {
    await deleteStorageObjectSafe(admin, targetRow.avatar_url as string);
  }

  return redirectApproval({
    notice: `Foto Kepala Keluarga ${targetRow.full_name || 'warga'} berhasil disetujui dan diterapkan.`,
  });
};
