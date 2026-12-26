import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import {
  deleteStorageObjectSafe,
  uploadPrivateMediaImage,
  uploadPrivateMediaVideo,
} from '../../../lib/media';
import { createSupabaseServerClient } from '../../../lib/supabase';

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

  const form = await request.formData();
  const action = String(form.get('action') ?? '');

  if (action === 'create') {
    const title = String(form.get('title') ?? '').trim();
    const body = String(form.get('body') ?? '').trim();
    const rawCat = String(form.get('category') ?? 'pengumuman');
    const category =
      rawCat === 'berita' || rawCat === 'kegiatan' || rawCat === 'penting' ? rawCat : 'pengumuman';
    const is_pinned = form.get('is_pinned') === 'on';
    const is_published = form.get('is_published') !== 'draft';

    if (title.length < 3 || title.length > 180) {
      return redirectBerita({ error: 'Judul berita harus 3 sampai 180 karakter.' });
    }
    if (body.length < 5) {
      return redirectBerita({ error: 'Isi berita minimal 5 karakter.' });
    }

    let imageUrl: string | null = null;
    const imageFile = form.get('image_file');
    if (imageFile instanceof File && imageFile.size > 0) {
      const uploaded = await uploadPrivateMediaImage(supabase, imageFile, 'announcements');
      if (uploaded.error) {
        return redirectBerita({ error: uploaded.error });
      }
      imageUrl = uploaded.url;
    }

    let videoUrl: string | null = null;
    const videoFile = form.get('video_file');
    if (videoFile instanceof File && videoFile.size > 0) {
      const uploadedVid = await uploadPrivateMediaVideo(supabase, videoFile, 'announcements');
      if (uploadedVid.error) {
        return redirectBerita({ error: uploadedVid.error });
      }
      videoUrl = uploadedVid.url;
    }

    const { error } = await supabase.from('announcements').insert({
      title,
      body,
      category,
      image_url: imageUrl,
      video_url: videoUrl,
      is_pinned,
      is_published,
      author_id: locals.session.profile.id,
    });

    if (error) {
      return redirectBerita({ error: `Gagal menyimpan berita: ${error.message}` });
    }

    return redirectBerita({ notice: 'Berita berhasil diterbitkan ke halaman Beranda.' });
  }

  const id = String(form.get('announcement_id') ?? '');
  if (!id) {
    return redirectBerita({ error: 'ID berita tidak valid.' });
  }

  if (action === 'toggle_pin') {
    const nextPinned = String(form.get('next_pinned') ?? '') === 'true';
    const { error } = await supabase
      .from('announcements')
      .update({ is_pinned: nextPinned })
      .eq('id', id);

    if (error) {
      return redirectBerita({ error: 'Gagal mengubah status sematan.' });
    }
    return redirectBerita({
      notice: nextPinned ? 'Berita disematkan di paling atas Beranda.' : 'Sematan berita dilepas.',
    });
  }

  if (action === 'toggle_publish') {
    const nextPublished = String(form.get('next_published') ?? '') === 'true';
    const { error } = await supabase
      .from('announcements')
      .update({ is_published: nextPublished })
      .eq('id', id);

    if (error) {
      return redirectBerita({ error: 'Gagal mengubah status tayang.' });
    }
    return redirectBerita({
      notice: nextPublished ? 'Berita ditayangkan ke warga.' : 'Berita disembunyikan sebagai draf.',
    });
  }

  if (action === 'delete') {
    const { data: existingAnn } = await supabase
      .from('announcements')
      .select('image_url, video_url')
      .eq('id', id)
      .maybeSingle();
    const { error } = await supabase.from('announcements').delete().eq('id', id);
    if (error) {
      return redirectBerita({ error: 'Gagal menghapus berita.' });
    }
    await Promise.all([
      deleteStorageObjectSafe(supabase, existingAnn?.image_url as string | null | undefined),
      deleteStorageObjectSafe(supabase, existingAnn?.video_url as string | null | undefined),
    ]);
    return redirectBerita({ notice: 'Berita berhasil dihapus.' });
  }

  return redirectBerita({ error: 'Aksi tidak dikenali.' });
};
