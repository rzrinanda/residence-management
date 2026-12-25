import type { APIRoute } from 'astro';
import {
  adminUsernameToInternalEmail,
  isSameOriginPost,
  isValidUsername,
} from '../../../lib/domain';
import { createSupabaseAdminClient, getSupabaseConfig } from '../../../lib/supabase';

function redirectPengurus(params: Record<string, string>): Response {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: `/admin/pengurus?${qs}` },
  });
}

export const POST: APIRoute = async ({ request, locals, url }) => {
  if (!isSameOriginPost(request, url)) {
    return new Response('Permintaan tidak diizinkan.', { status: 403 });
  }

  const { profile } = locals.session;
  if (!profile || profile.role !== 'admin') {
    return new Response(null, { status: 303, headers: { Location: '/admin/login' } });
  }

  const admin = createSupabaseAdminClient();
  const { internalEmailDomain } = getSupabaseConfig();
  if (!admin) {
    return redirectPengurus({
      error: 'Konfigurasi SUPABASE_SERVICE_ROLE_KEY di server belum diisi.',
    });
  }

  const form = await request.formData();
  const action = String(form.get('action') ?? 'create_admin');

  if (action === 'toggle_active') {
    const targetId = String(form.get('admin_id') ?? '').trim();
    const nextActive = String(form.get('next_active') ?? '') === 'true';

    if (!targetId) {
      return redirectPengurus({ error: 'ID akun admin tidak valid.' });
    }
    if (targetId === profile.id) {
      return redirectPengurus({
        error: 'Anda tidak dapat menonaktifkan akun admin yang sedang Anda gunakan.',
      });
    }

    const { data: targetAdmin } = await admin
      .from('profiles')
      .select('id, role, username, full_name')
      .eq('id', targetId)
      .eq('role', 'admin')
      .maybeSingle();

    if (!targetAdmin) {
      return redirectPengurus({ error: 'Akun admin tidak ditemukan.' });
    }

    const { error: updErr } = await admin
      .from('profiles')
      .update({ is_active: nextActive })
      .eq('id', targetAdmin.id)
      .eq('role', 'admin');

    if (updErr) {
      return redirectPengurus({ error: `Gagal memperbarui status admin: ${updErr.message}` });
    }

    return redirectPengurus({
      notice: nextActive
        ? `Akun admin "${targetAdmin.username || targetAdmin.full_name}" diaktifkan kembali.`
        : `Akun admin "${targetAdmin.username || targetAdmin.full_name}" dinonaktifkan.`,
    });
  }

  if (action === 'update_admin') {
    const targetId = String(form.get('admin_id') ?? '').trim();
    const username = String(form.get('username') ?? '').trim().toLowerCase();
    const fullName = String(form.get('full_name') ?? '').trim().slice(0, 120);
    const password = String(form.get('password') ?? '');
    const confirmPassword = String(form.get('confirm_password') ?? '');

    if (!targetId) {
      return redirectPengurus({ error: 'ID akun admin tidak ditemukan.' });
    }
    if (!isValidUsername(username)) {
      return redirectPengurus({
        error: 'Username admin harus 3 sampai 40 karakter (huruf kecil, angka, titik, strip, atau garis bawah).',
      });
    }
    if (fullName.length < 2) {
      return redirectPengurus({ error: 'Nama lengkap admin minimal 2 karakter.' });
    }

    const wantsPasswordUpdate = password.length > 0 || confirmPassword.length > 0;
    if (wantsPasswordUpdate) {
      if (password.length < 8 || password.length > 72) {
        return redirectPengurus({ error: 'Password baru admin harus 8 sampai 72 karakter.' });
      }
      if (password !== confirmPassword) {
        return redirectPengurus({
          error: 'Konfirmasi password baru tidak sama dengan password yang dimasukkan.',
        });
      }
    }

    const { data: targetAdmin } = await admin
      .from('profiles')
      .select('id, username, full_name')
      .eq('id', targetId)
      .eq('role', 'admin')
      .maybeSingle();

    if (!targetAdmin) {
      return redirectPengurus({ error: 'Akun admin yang akan diubah tidak ditemukan.' });
    }

    const usernameChanged = (targetAdmin.username ?? '').toLowerCase() !== username;
    if (usernameChanged) {
      const { data: duplicate } = await admin
        .from('profiles')
        .select('id')
        .eq('username', username)
        .neq('id', targetAdmin.id)
        .maybeSingle();

      if (duplicate) {
        return redirectPengurus({
          error: `Username "${username}" sudah digunakan oleh akun admin lain.`,
        });
      }
    }

    if (usernameChanged || wantsPasswordUpdate) {
      const authUpdates: {
        email?: string;
        email_confirm?: boolean;
        password?: string;
        app_metadata?: { role: string; username: string };
      } = {};

      if (usernameChanged) {
        authUpdates.email = adminUsernameToInternalEmail(username, internalEmailDomain);
        authUpdates.email_confirm = true;
        authUpdates.app_metadata = { role: 'admin', username };
      }
      if (wantsPasswordUpdate) {
        authUpdates.password = password;
      }

      const { error: authUpdErr } = await admin.auth.admin.updateUserById(
        targetAdmin.id,
        authUpdates,
      );
      if (authUpdErr) {
        return redirectPengurus({
          error: `Gagal memperbarui data autentikasi admin: ${authUpdErr.message}`,
        });
      }
    }

    const { error: profUpdErr } = await admin
      .from('profiles')
      .update({
        username,
        full_name: fullName,
      })
      .eq('id', targetAdmin.id)
      .eq('role', 'admin');

    if (profUpdErr) {
      return redirectPengurus({
        error: `Gagal memperbarui profil admin: ${profUpdErr.message}`,
      });
    }

    return redirectPengurus({
      notice: wantsPasswordUpdate
        ? `Data dan password akun admin "${username}" (${fullName}) berhasil diperbarui.`
        : `Data akun admin "${username}" (${fullName}) berhasil diperbarui tanpa mengubah password.`,
    });
  }

  // Create a new Admin account with password directly assigned
  const username = String(form.get('username') ?? '').trim().toLowerCase();
  const fullName = String(form.get('full_name') ?? '').trim().slice(0, 120);
  const password = String(form.get('password') ?? '');
  const confirmPassword = String(form.get('confirm_password') ?? '');

  if (!isValidUsername(username)) {
    return redirectPengurus({
      error: 'Username admin harus 3 sampai 40 karakter (huruf kecil, angka, titik, strip, atau garis bawah).',
    });
  }
  if (fullName.length < 2) {
    return redirectPengurus({
      error: 'Nama lengkap admin minimal 2 karakter.',
    });
  }
  if (password.length < 8 || password.length > 72) {
    return redirectPengurus({
      error: 'Password admin harus 8 sampai 72 karakter.',
    });
  }
  if (password !== confirmPassword) {
    return redirectPengurus({
      error: 'Konfirmasi password tidak sama dengan password yang dimasukkan.',
    });
  }

  // Ensure username is not already used
  const { data: existingAdmin } = await admin
    .from('profiles')
    .select('id')
    .eq('username', username)
    .maybeSingle();

  if (existingAdmin) {
    return redirectPengurus({
      error: `Username "${username}" sudah digunakan oleh akun admin lain.`,
    });
  }

  const internalEmail = adminUsernameToInternalEmail(username, internalEmailDomain);
  const { data: createdAuth, error: createErr } = await admin.auth.admin.createUser({
    email: internalEmail,
    password,
    email_confirm: true,
    app_metadata: { role: 'admin', username },
  });

  if (createErr || !createdAuth.user) {
    return redirectPengurus({
      error: `Gagal membuat akun admin baru: ${createErr?.message ?? 'kesalahan server'}`,
    });
  }

  const { error: profErr } = await admin.from('profiles').upsert({
    id: createdAuth.user.id,
    role: 'admin',
    username,
    nik: null,
    full_name: fullName,
    is_active: true,
  });

  if (profErr) {
    // Roll back orphan auth user on profile write failure
    await admin.auth.admin.deleteUser(createdAuth.user.id).catch(() => {});
    return redirectPengurus({
      error: `Gagal menyimpan profil admin baru: ${profErr.message}`,
    });
  }

  return redirectPengurus({
    notice: `Akun admin baru "${username}" (${fullName}) berhasil dibuat dan langsung siap digunakan di Login Admin.`,
  });
};
