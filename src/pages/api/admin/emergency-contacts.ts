import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import { createSupabaseServerClient } from '../../../lib/supabase';

export interface EmergencyContact {
  id: string;
  label: string;
  phone: string;
  note: string;
}

function redirectBerita(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/berita?${qs}` },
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
    return redirectBerita({ error: 'Koneksi Supabase belum siap.' });
  }

  const { data: settings } = await supabase
    .from('app_settings')
    .select('emergency_contacts')
    .eq('id', 1)
    .maybeSingle();

  const currentList: EmergencyContact[] = Array.isArray(settings?.emergency_contacts)
    ? (settings.emergency_contacts as EmergencyContact[])
    : [];

  const form = await request.formData();
  const action = String(form.get('action') ?? '');

  if (action === 'add') {
    const label = String(form.get('label') ?? '').trim().slice(0, 80);
    const phone = String(form.get('phone') ?? '').trim().slice(0, 30);
    const note = String(form.get('note') ?? '').trim().slice(0, 120);

    if (!label || !phone) {
      return redirectBerita({ error: 'Nama layanan dan nomor telepon darurat wajib diisi.' });
    }

    const updated: EmergencyContact[] = [
      ...currentList,
      {
        id: `em-${Date.now().toString(36)}`,
        label,
        phone,
        note,
      },
    ];

    const { error } = await supabase
      .from('app_settings')
      .update({ emergency_contacts: updated })
      .eq('id', 1);

    if (error) {
      return redirectBerita({ error: `Gagal menambah nomor darurat: ${error.message}` });
    }
    return redirectBerita({ notice: `Nomor darurat ${label} berhasil ditambahkan.` });
  }

  if (action === 'delete') {
    const targetId = String(form.get('contact_id') ?? '');
    const updated = currentList.filter((item) => item.id !== targetId);

    const { error } = await supabase
      .from('app_settings')
      .update({ emergency_contacts: updated })
      .eq('id', 1);

    if (error) {
      return redirectBerita({ error: 'Gagal menghapus nomor darurat.' });
    }
    return redirectBerita({ notice: 'Nomor darurat dihapus.' });
  }

  return redirectBerita({ error: 'Aksi nomor darurat tidak dikenali.' });
};
