import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../lib/domain';
import { recordResidentChangeLog } from '../../lib/history';
import { createSupabaseServerClient } from '../../lib/supabase';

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
  if (!profile) {
    return new Response(null, { status: 303, headers: { Location: '/login' } });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return redirectProfil({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const full_name = String(form.get('full_name') ?? '').trim().slice(0, 120);
  const phone = String(form.get('phone') ?? '').trim().slice(0, 30);
  const kk_number = String(form.get('kk_number') ?? '').replace(/\D/g, '').slice(0, 16);

  if (full_name.length < 2) {
    return redirectProfil({ error: 'Nama lengkap minimal 2 karakter.' });
  }
  if (kk_number && kk_number.length !== 16) {
    return redirectProfil({ error: 'Nomor Kartu Keluarga harus terdiri dari 16 angka jika diisi.' });
  }

  const { error } = await supabase
    .from('profiles')
    .update({
      full_name,
      phone,
      kk_number,
    })
    .eq('id', profile.id);

  if (error) {
    return redirectProfil({ error: `Gagal memperbarui profil: ${error.message}` });
  }

  if (house) {
    await recordResidentChangeLog(supabase, {
      houseId: house.id,
      actorId: profile.id,
      category: 'profil',
      action: 'update_profile',
      summary: `Memperbarui data Kepala Keluarga unit ${house.display_label} (${full_name}).`,
      beforeData: {
        full_name: profile.full_name,
        phone: profile.phone,
        kk_number: profile.kk_number,
      },
      afterData: { full_name, phone, kk_number },
    });
  }

  return redirectProfil({ notice: 'Data Kepala Keluarga berhasil diperbarui.' });
};
