import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import { isSameOriginPost, isValidIsoDate } from '../../../lib/domain';
import {
  deleteStorageObjectSafe,
  uploadPrivateMediaImage,
  uploadPrivateMediaVideo,
} from '../../../lib/media';
import { createSupabaseServerClient } from '../../../lib/supabase';

const VALID_CATEGORIES = new Set(['kesepakatan', 'aturan', 'kegiatan', 'anggaran']);

function redirectAdminTasks(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/kesepakatan?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  const { profile } = locals.session;
  if (!profile || !isAdminRole(profile.role)) {
    return new Response(null, { status: 303, headers: { Location: '/admin/login' } });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return redirectAdminTasks({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const action = String(form.get('action') ?? '');

  if (action === 'create') {
    const title = String(form.get('title') ?? '').trim().slice(0, 160);
    const description = String(form.get('description') ?? '').trim().slice(0, 4000);
    const categoryRaw = String(form.get('category') ?? 'kesepakatan').trim();
    const category = VALID_CATEGORIES.has(categoryRaw) ? categoryRaw : 'kesepakatan';
    const dueDateRaw = String(form.get('due_date') ?? '').trim();
    if (dueDateRaw && !isValidIsoDate(dueDateRaw)) {
      return redirectAdminTasks({ error: 'Format batas waktu tidak valid (YYYY-MM-DD).' });
    }
    const dueDate = dueDateRaw || null;

    if (title.length < 3 || description.length < 5) {
      return redirectAdminTasks({
        error: 'Judul minimal 3 karakter dan isi kesepakatan minimal 5 karakter.',
      });
    }

    let imageUrl: string | null = null;
    const imageFile = form.get('image_file');
    if (imageFile instanceof File && imageFile.size > 0) {
      const uploadedImg = await uploadPrivateMediaImage(supabase, imageFile, 'tasks');
      if (uploadedImg.error) {
        return redirectAdminTasks({ error: uploadedImg.error });
      }
      imageUrl = uploadedImg.url;
    }

    let videoUrl: string | null = null;
    const videoFile = form.get('video_file');
    if (videoFile instanceof File && videoFile.size > 0) {
      const uploadedVid = await uploadPrivateMediaVideo(supabase, videoFile, 'tasks');
      if (uploadedVid.error) {
        return redirectAdminTasks({ error: uploadedVid.error });
      }
      videoUrl = uploadedVid.url;
    }

    const { error } = await supabase.from('tasks').insert({
      title,
      description,
      category,
      due_date: dueDate,
      image_url: imageUrl,
      video_url: videoUrl,
      status: 'open',
      created_by: profile.id,
    });

    if (error) {
      return redirectAdminTasks({ error: `Gagal membuat kesepakatan: ${error.message}` });
    }

    return redirectAdminTasks({
      notice: `Kesepakatan "${title}" berhasil dipublikasikan ke seluruh warga.`,
    });
  }

  if (action === 'toggle_status') {
    const taskId = String(form.get('task_id') ?? '').trim();
    const nextStatus = String(form.get('next_status') ?? '') === 'closed' ? 'closed' : 'open';

    if (!taskId) {
      return redirectAdminTasks({ error: 'ID task tidak ditemukan.' });
    }

    const { error } = await supabase
      .from('tasks')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', taskId);

    if (error) {
      return redirectAdminTasks({ error: `Gagal mengubah status task: ${error.message}` });
    }

    return redirectAdminTasks({
      notice:
        nextStatus === 'closed'
          ? 'Task persetujuan ditutup. Warga tidak lagi dapat mengubah suara.'
          : 'Task persetujuan dibuka kembali.',
    });
  }

  if (action === 'delete') {
    const taskId = String(form.get('task_id') ?? '').trim();
    if (!taskId) {
      return redirectAdminTasks({ error: 'ID task tidak ditemukan.' });
    }

    const { data: existingTask } = await supabase
      .from('tasks')
      .select('image_url, video_url')
      .eq('id', taskId)
      .maybeSingle();

    const { error } = await supabase.from('tasks').delete().eq('id', taskId);
    if (error) {
      return redirectAdminTasks({ error: `Gagal menghapus task: ${error.message}` });
    }

    await Promise.all([
      deleteStorageObjectSafe(supabase, existingTask?.image_url as string | null | undefined),
      deleteStorageObjectSafe(supabase, existingTask?.video_url as string | null | undefined),
    ]);

    return redirectAdminTasks({ notice: 'Task persetujuan berhasil dihapus.' });
  }

  return redirectAdminTasks({ error: 'Aksi tidak dikenali.' });
};
