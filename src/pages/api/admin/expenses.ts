import type { APIRoute } from 'astro';
import { isSameOriginPost } from '../../../lib/domain';
import { EXPENSE_CATEGORIES } from '../../../lib/finance';
import { uploadPublicMediaImage } from '../../../lib/media';
import { createSupabaseServerClient } from '../../../lib/supabase';

function redirectKeuangan(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/keuangan?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, cookies, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }
  if (!locals.session.profile || locals.session.profile.role !== 'admin') {
    return new Response(null, { status: 303, headers: { Location: '/admin/login' } });
  }

  const supabase = createSupabaseServerClient(request, cookies);
  if (!supabase) {
    return redirectKeuangan({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const action = String(form.get('action') ?? '');

  if (action === 'add') {
    const expense_date = String(form.get('expense_date') ?? '').trim() || new Date().toISOString().slice(0, 10);
    const rawCat = String(form.get('category') ?? 'operasional');
    const category = Object.prototype.hasOwnProperty.call(EXPENSE_CATEGORIES, rawCat) ? rawCat : 'operasional';
    const amount = Number.parseInt(String(form.get('amount') ?? '0'), 10) || 0;
    const description = String(form.get('description') ?? '').trim().slice(0, 300);

    if (amount <= 0) {
      return redirectKeuangan({ error: 'Nominal pengeluaran harus lebih dari Rp 0.' });
    }
    if (description.length < 3) {
      return redirectKeuangan({ error: 'Keterangan pengeluaran minimal 3 karakter.' });
    }

    let receiptUrl: string | null = null;
    const receiptFile = form.get('receipt_file');
    if (receiptFile instanceof File && receiptFile.size > 0) {
      const uploaded = await uploadPublicMediaImage(supabase, receiptFile, 'announcements');
      if (uploaded.error) {
        return redirectKeuangan({ error: uploaded.error });
      }
      receiptUrl = uploaded.url;
    }

    const { error } = await supabase.from('expenses').insert({
      expense_date,
      category,
      amount,
      description,
      receipt_image_url: receiptUrl,
      created_by: locals.session.profile.id,
    });

    if (error) {
      return redirectKeuangan({ error: `Gagal mencatat pengeluaran: ${error.message}` });
    }

    return redirectKeuangan({ notice: 'Pengeluaran bulanan berhasil dicatat.' });
  }

  if (action === 'delete') {
    const id = String(form.get('expense_id') ?? '');
    if (!id) {
      return redirectKeuangan({ error: 'ID pengeluaran tidak valid.' });
    }
    const { error } = await supabase.from('expenses').delete().eq('id', id);
    if (error) {
      return redirectKeuangan({ error: 'Gagal menghapus catatan pengeluaran.' });
    }
    return redirectKeuangan({ notice: 'Catatan pengeluaran dihapus.' });
  }

  return redirectKeuangan({ error: 'Aksi tidak dikenali.' });
};
