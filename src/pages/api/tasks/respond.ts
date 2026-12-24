import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import { createSupabaseServerClient } from '../../../lib/supabase';

function redirectTasks(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/kesepakatan?${qs}` },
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
    return redirectTasks({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const taskId = String(form.get('task_id') ?? '').trim();
  const decisionRaw = String(form.get('decision') ?? '').trim();
  const note = String(form.get('note') ?? '').trim().slice(0, 300);

  if (!taskId || (decisionRaw !== 'approved' && decisionRaw !== 'rejected')) {
    return redirectTasks({ error: 'Pilihan persetujuan tidak valid.' });
  }

  const { data: task } = await supabase
    .from('tasks')
    .select('id, title, status')
    .eq('id', taskId)
    .maybeSingle();

  if (!task) {
    return redirectTasks({ error: 'Task kesepakatan tidak ditemukan.' });
  }
  if (task.status !== 'open') {
    return redirectTasks({ error: 'Task kesepakatan ini sudah ditutup oleh Admin.' });
  }

  const { error } = await supabase.from('task_responses').upsert(
    {
      task_id: task.id,
      house_id: house.id,
      responded_by: profile.id,
      decision: decisionRaw,
      note,
      responded_at: new Date().toISOString(),
    },
    { onConflict: 'task_id,house_id' },
  );

  if (error) {
    return redirectTasks({ error: `Gagal menyimpan keputusan: ${error.message}` });
  }

  return redirectTasks({
    notice: `Keputusan ${decisionRaw === 'approved' ? 'Setuju' : 'Tolak'} untuk "${task.title}" berhasil tercatat untuk unit ${house.display_label}.`,
  });
};
