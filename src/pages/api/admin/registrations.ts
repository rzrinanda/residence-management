import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import {
  ACTIVATION_TTL_MS,
  generateActivationCode,
  hashActivationCode,
} from '../../../lib/activation-token';
import { isSameOriginPost } from '../../../lib/domain';
import { createSupabaseServerClient } from '../../../lib/supabase';

function redirectRegistrations(params: Record<string, string>): Response {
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
    return redirectRegistrations({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const action = String(form.get('action') ?? '');
  const requestId = String(form.get('request_id') ?? '');

  if (!requestId) {
    return redirectRegistrations({ error: 'ID pengajuan tidak valid.' });
  }

  if (action === 'approve') {
    const activationCode = generateActivationCode();
    const activationTokenHash = hashActivationCode(activationCode);
    const activationExpiresAt = new Date(Date.now() + ACTIVATION_TTL_MS).toISOString();

    const { error } = await supabase
      .from('registration_requests')
      .update({
        status: 'approved_awaiting_password',
        approved_by: locals.session.profile.id,
        approved_at: new Date().toISOString(),
        activation_token_hash: activationTokenHash,
        activation_expires_at: activationExpiresAt,
        rejection_reason: '',
      })
      .eq('id', requestId)
      .eq('status', 'pending_approval');

    if (error) {
      return redirectRegistrations({ error: `Gagal menyetujui pendaftaran: ${error.message}` });
    }

    return redirectRegistrations({
      notice: `Pendaftaran disetujui. Berikan Kode Aktivasi sekali pakai ini kepada warga (berlaku 24 jam): ${activationCode}`,
    });
  }

  if (action === 'reject') {
    const reason = String(form.get('rejection_reason') ?? '').trim().slice(0, 200);
    const { error } = await supabase
      .from('registration_requests')
      .update({
        status: 'rejected',
        approved_by: locals.session.profile.id,
        approved_at: new Date().toISOString(),
        rejection_reason: reason || 'Data tidak cocok dengan catatan pengurus.',
      })
      .eq('id', requestId)
      .in('status', ['pending_approval', 'approved_awaiting_password']);

    if (error) {
      return redirectRegistrations({ error: `Gagal menolak pendaftaran: ${error.message}` });
    }

    return redirectRegistrations({ notice: 'Pengajuan pendaftaran ditolak.' });
  }

  if (action === 'reset_password') {
    return redirectRegistrations({
      error:
        'Demi keamanan, gunakan menu Data Warga (/admin/warga) untuk mereset password warga dengan konfirmasi username Admin.',
    });
  }

  return redirectRegistrations({ error: 'Aksi tidak dikenali.' });
};
