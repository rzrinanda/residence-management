import { isAdminRole } from '../../../lib/auth';
import type { APIRoute } from 'astro';
import {
  buildHouseCode,
  isSameOriginPost,
  parseHouseCode,
  parseHousesCsv,
} from '../../../lib/domain';
import { createSupabaseServerClient } from '../../../lib/supabase';

function redirectHouses(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/rumah?${qs}` },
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
    return redirectHouses({ error: 'Koneksi Supabase belum siap.' });
  }

  const form = await request.formData();
  const action = String(form.get('action') ?? '');

  if (action === 'create') {
    const rawCode = String(form.get('house_code') ?? '').trim();
    const rawBlock = String(form.get('block') ?? '').trim();
    const rawNumber = String(form.get('house_number') ?? '').trim();
    const status = String(form.get('status') ?? 'active') === 'inactive' ? 'inactive' : 'active';
    const occRaw = String(form.get('occupancy_type') ?? 'owner');
    const occupancy_type =
      occRaw === 'tenant' || occRaw === 'vacant' ? occRaw : status === 'inactive' ? 'vacant' : 'owner';
    const notes = String(form.get('notes') ?? '').trim().slice(0, 200);

    const parsed = rawCode ? parseHouseCode(rawCode) : buildHouseCode(rawBlock, rawNumber);
    if (!parsed) {
      return redirectHouses({
        error: 'Format unit rumah tidak valid. Contoh benar: D1 No 2 atau B No 11.',
      });
    }

    const { error } = await supabase.from('houses').insert({
      block: parsed.block,
      house_number: parsed.houseNumber,
      status,
      occupancy_type,
      notes,
      deactivated_at: status === 'inactive' ? new Date().toISOString() : null,
      deactivated_reason: status === 'inactive' ? notes || 'Rumah kosong dinonaktifkan Admin' : '',
    });

    if (error) {
      if (error.code === '23505') {
        return redirectHouses({ error: `Unit ${parsed.displayLabel} sudah ada di master rumah.` });
      }
      return redirectHouses({ error: `Gagal menambah unit: ${error.message}` });
    }

    return redirectHouses({ notice: `Unit ${parsed.displayLabel} berhasil ditambahkan.` });
  }

  if (action === 'import_csv') {
    let csvText = String(form.get('csv_text') ?? '');
    const csvFile = form.get('csv_file');
    if (csvFile instanceof File && csvFile.size > 0) {
      if (csvFile.size > 512 * 1024) {
        return redirectHouses({ error: 'Ukuran file CSV maksimal 512 KB.' });
      }
      csvText = await csvFile.text();
    }

    const { rows, errors } = parseHousesCsv(csvText);
    if (rows.length === 0) {
      return redirectHouses({
        error: errors[0] ?? 'Tidak ada baris unit rumah valid yang dapat diimpor.',
      });
    }

    if (rows.length > 500) {
      return redirectHouses({
        error: 'Maksimal 500 unit rumah dalam satu kali impor CSV.',
      });
    }

    const payload = rows.map((row) => ({
      block: row.block,
      house_number: row.house_number,
      status: row.status,
      occupancy_type: row.occupancy_type,
      notes: row.notes,
      deactivated_at: row.status === 'inactive' ? new Date().toISOString() : null,
      deactivated_reason: row.status === 'inactive' ? row.notes || 'Impor awal rumah kosong' : '',
    }));

    // Upsert by (block, house_number) while ignoring existing rows so assigned Head of Household is never overwritten
    const { error } = await supabase
      .from('houses')
      .upsert(payload, { onConflict: 'block,house_number', ignoreDuplicates: true });

    if (error) {
      return redirectHouses({ error: `Gagal mengimpor CSV: ${error.message}` });
    }

    const skippedNote = errors.length > 0 ? ` (${errors.length} baris dilewati karena format/duplikat)` : '';
    return redirectHouses({
      notice: `${rows.length} unit rumah dari CSV berhasil diproses${skippedNote}.`,
    });
  }

  if (action === 'toggle_status') {
    const houseId = String(form.get('house_id') ?? '');
    const nextStatus = String(form.get('next_status') ?? '') === 'inactive' ? 'inactive' : 'active';
    const reason = String(form.get('reason') ?? '').trim().slice(0, 200);
    const returnQuery = String(form.get('return_query') ?? '');

    if (!houseId) {
      return redirectHouses({ error: 'ID rumah tidak valid.' });
    }

    const updatePayload =
      nextStatus === 'inactive'
        ? {
            status: 'inactive',
            occupancy_type: 'vacant',
            deactivated_at: new Date().toISOString(),
            deactivated_reason: reason || 'Rumah kosong dinonaktifkan oleh Admin',
          }
        : {
            status: 'active',
            occupancy_type: 'owner',
            deactivated_at: null,
            deactivated_reason: '',
          };

    const { data: updated, error } = await supabase
      .from('houses')
      .update(updatePayload)
      .eq('id', houseId)
      .select('display_label')
      .maybeSingle();

    if (error || !updated) {
      return redirectHouses({ error: 'Gagal mengubah status unit rumah.' });
    }

    const qs = new URLSearchParams(returnQuery);
    qs.set(
      'notice',
      nextStatus === 'inactive'
        ? `Unit ${updated.display_label} dinonaktifkan. Rumah ini tidak akan masuk tagihan bulanan.`
        : `Unit ${updated.display_label} diaktifkan kembali dan masuk tagihan bulanan.`,
    );
    return new Response(null, {
      status: 303,
      headers: { Location: `/admin/rumah?${qs.toString()}` },
    });
  }

  if (action === 'delete') {
    const houseId = String(form.get('house_id') ?? '');
    if (!houseId) {
      return redirectHouses({ error: 'ID rumah tidak valid.' });
    }

    const { error } = await supabase
      .from('houses')
      .delete()
      .eq('id', houseId)
      .is('head_of_household_id', null);

    if (error) {
      return redirectHouses({ error: 'Unit yang sudah memiliki Kepala Keluarga tidak dapat dihapus.' });
    }

    return redirectHouses({ notice: 'Unit rumah kosong berhasil dihapus dari master data.' });
  }

  return redirectHouses({ error: 'Aksi tidak dikenali.' });
};
