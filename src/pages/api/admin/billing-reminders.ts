import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { formatTransferDateTime, normalizeIndonesianPhone } from '../../../lib/billing';
import { isSameOriginPost } from '../../../lib/domain';
import { createSupabaseServerClient } from '../../../lib/supabase';

export const POST: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response(JSON.stringify({ ok: false, error: 'Permintaan tidak diizinkan.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const { profile } = locals.session;
  if (!profile || !isAdminRole(profile.role)) {
    return new Response(JSON.stringify({ ok: false, error: 'Akses khusus Admin.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return new Response(JSON.stringify({ ok: false, error: 'Koneksi Supabase belum siap.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let billingItemId = '';
  let houseId = '';
  let recipientUserId: string | null = null;
  let recipientName = '';
  let recipientPhone = '';
  let messagePreview = '';

  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    billingItemId = String(body.billing_item_id ?? '').trim();
    houseId = String(body.house_id ?? '').trim();
    recipientUserId = String(body.recipient_user_id ?? '').trim() || null;
    recipientName = String(body.recipient_name ?? '').trim().slice(0, 120);
    recipientPhone = String(body.recipient_phone ?? '').trim();
    messagePreview = String(body.message_preview ?? '').trim().slice(0, 1500);
  } else {
    const form = await request.formData();
    billingItemId = String(form.get('billing_item_id') ?? '').trim();
    houseId = String(form.get('house_id') ?? '').trim();
    recipientUserId = String(form.get('recipient_user_id') ?? '').trim() || null;
    recipientName = String(form.get('recipient_name') ?? '').trim().slice(0, 120);
    recipientPhone = String(form.get('recipient_phone') ?? '').trim();
    messagePreview = String(form.get('message_preview') ?? '').trim().slice(0, 1500);
  }

  const normalizedPhone = normalizeIndonesianPhone(recipientPhone);
  if (!billingItemId || !houseId || !normalizedPhone) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Data tagihan, unit rumah, atau nomor WhatsApp tidak valid.' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } },
    );
  }

  const sentByName = profile.full_name || profile.username || 'Admin';
  const sentAt = new Date().toISOString();

  const { error } = await supabase.from('billing_reminders').insert({
    billing_item_id: billingItemId,
    house_id: houseId,
    recipient_user_id: recipientUserId,
    recipient_name: recipientName,
    recipient_phone: normalizedPhone,
    sent_by: profile.id,
    sent_by_name: sentByName,
    channel: 'whatsapp_click_to_chat',
    message_preview: messagePreview,
    sent_at: sentAt,
  });

  if (error) {
    return new Response(JSON.stringify({ ok: false, error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new Response(
    JSON.stringify({
      ok: true,
      sentAt,
      sentAtFormatted: formatTransferDateTime(sentAt),
      sentByName,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
};
