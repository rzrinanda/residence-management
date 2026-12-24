/**
 * Local CLI helper to create or update an Admin account for GVUB LCS (supports multiple admins).
 * Usage:
 *   BOOTSTRAP_ADMIN_USERNAME=admin \
 *   BOOTSTRAP_ADMIN_NAME="Admin Pengurus GVUB LCS" \
 *   BOOTSTRAP_ADMIN_PASSWORD="PasswordKuat123" \
 *   node --env-file=.env scripts/bootstrap-admin.mjs
 */
import { createClient } from '@supabase/supabase-js';

const url = (process.env.PUBLIC_SUPABASE_URL || '').trim();
const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const domain = (process.env.AUTH_INTERNAL_EMAIL_DOMAIN || 'gvub-lcs.internal').trim().toLowerCase();
const username = (process.env.BOOTSTRAP_ADMIN_USERNAME || '').trim().toLowerCase();
const fullName = (process.env.BOOTSTRAP_ADMIN_NAME || 'Admin Pengurus GVUB LCS').trim();
const password = (process.env.BOOTSTRAP_ADMIN_PASSWORD || '').trim();

if (!url || !serviceKey) {
  console.error('Error: PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY harus diisi di .env');
  process.exit(1);
}
if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
  console.error('Error: BOOTSTRAP_ADMIN_USERNAME harus 3-40 karakter (huruf kecil, angka, titik, strip, garis bawah).');
  process.exit(1);
}
if (password.length < 8) {
  console.error('Error: BOOTSTRAP_ADMIN_PASSWORD minimal 8 karakter.');
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const internalEmail = `admin.${username}@${domain}`;

const { data: existingProfile } = await supabase
  .from('profiles')
  .select('id')
  .eq('username', username)
  .maybeSingle();

let userId = existingProfile?.id;

if (userId) {
  const { error } = await supabase.auth.admin.updateUserById(userId, {
    password,
    email_confirm: true,
    app_metadata: { role: 'admin', username },
  });
  if (error) {
    console.error('Gagal update user auth:', error.message);
    process.exit(1);
  }
} else {
  const { data, error } = await supabase.auth.admin.createUser({
    email: internalEmail,
    password,
    email_confirm: true,
    app_metadata: { role: 'admin', username },
  });
  if (error || !data.user) {
    console.error('Gagal membuat user auth:', error?.message);
    process.exit(1);
  }
  userId = data.user.id;
}

const { error: profErr } = await supabase.from('profiles').upsert({
  id: userId,
  role: 'admin',
  username,
  nik: null,
  full_name: fullName,
  is_active: true,
});

if (profErr) {
  console.error('Gagal menyimpan profil admin:', profErr.message);
  process.exit(1);
}

console.log(`Admin siap digunakan. Login dengan username "${username}" (${fullName}).`);
