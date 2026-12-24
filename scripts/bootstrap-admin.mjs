/**
 * One-time local CLI helper to create or update the initial Admin account for GVUB LCS.
 * Usage:
 *   node --env-file=.env scripts/bootstrap-admin.mjs
 */
import { createClient } from '@supabase/supabase-js';

const url = (process.env.PUBLIC_SUPABASE_URL || '').trim();
const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const domain = (process.env.AUTH_INTERNAL_EMAIL_DOMAIN || 'gvub-lcs.internal').trim().toLowerCase();
const nik = (process.env.BOOTSTRAP_ADMIN_NIK || '').replace(/\D/g, '');
const fullName = (process.env.BOOTSTRAP_ADMIN_NAME || 'Admin Pengurus GVUB LCS').trim();
const password = (process.env.BOOTSTRAP_ADMIN_PASSWORD || '').trim();

if (!url || !serviceKey) {
  console.error('Error: PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY harus diisi di .env');
  process.exit(1);
}
if (!/^[0-9]{16}$/.test(nik)) {
  console.error('Error: BOOTSTRAP_ADMIN_NIK harus berupa tepat 16 angka.');
  process.exit(1);
}
if (password.length < 8) {
  console.error('Error: BOOTSTRAP_ADMIN_PASSWORD minimal 8 karakter.');
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const internalEmail = `nik.${nik}@${domain}`;

const { data: existingProfile } = await supabase
  .from('profiles')
  .select('id')
  .eq('nik', nik)
  .maybeSingle();

let userId = existingProfile?.id;

if (userId) {
  const { error } = await supabase.auth.admin.updateUserById(userId, {
    password,
    email_confirm: true,
    app_metadata: { role: 'admin', nik },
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
    app_metadata: { role: 'admin', nik },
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
  nik,
  full_name: fullName,
  is_active: true,
});

if (profErr) {
  console.error('Gagal menyimpan profil admin:', profErr.message);
  process.exit(1);
}

console.log(`Admin siap digunakan. Login dengan NIK ${nik} (${fullName}).`);
