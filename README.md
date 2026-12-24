# Aplikasi Manajemen Komplek Perumahan GVUB LCS

Aplikasi web manajemen warga dan pengurus Perumahan GVUB LCS berbasis Astro SSR, TypeScript, Tailwind CSS versi 3.4 LTS, dan Supabase. Dirancang ringan di memori, cepat pada jaringan lambat, dan ramah browser versi lama.

## Fitur Sprint 1 yang Sudah Tersedia

1. Identitas visual resmi dari video GVUB LCS beserta logo vektor SVG 3,9 KB di `public/images/gvub-lcs-logo.svg`.
2. Skema PostgreSQL dan Row Level Security di `supabase/migrations/`:
   - Penegakan 1 rumah hanya memiliki 1 Kepala Keluarga aktif.
   - Format penomoran rumah fleksibel seperti `D1 No 2`, `D2 No 6`, `B No 11`, `B1 No 5`, dan `F4 No 3` dengan pengurutan alami terindeks.
   - Struktur siap meteran air (`water_billing_mode` dan tarif default) pada `app_settings`.
3. Alur pendaftaran dan login berbasis Nomor KTP 16 angka:
   - Warga baru input Nomor KTP dan Nomor Rumah di `/daftar`.
   - Admin menyetujui atau menolak di `/admin/pendaftaran`.
   - Setelah disetujui, warga input ulang Nomor KTP dan Nomor Rumah hingga kolom Password muncul.
   - Setelah submit Password, warga otomatis login dan masuk ke Beranda (`/`).
   - Login selanjutnya di `/login` cukup memakai Nomor KTP dan Password.
4. Panel Admin Master 240 Unit Rumah (`/admin/rumah`):
   - Pencarian, filter status aktif atau nonaktif, filter blok, dan pagination ringan 30 baris per halaman.
   - Tambah 1 unit dan impor massal CSV untuk 240+ rumah.
   - Nonaktifkan atau aktifkan rumah kosong agar rumah nonaktif dilewati dari tagihan bulanan.
   - Pengajuan penonaktifan atau pengaktifan rumah kosong oleh warga dari Beranda (`/`) untuk disetujui Admin.

## Menjalankan Secara Lokal

1. Pastikan `.env` berisi nilai dari project Supabase GVUB LCS:
   - `PUBLIC_SUPABASE_URL`
   - `PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (ambil dari Supabase Dashboard -> Project Settings -> API Keys)
2. Buat akun Admin pertama (bisa dijalankan berulang untuk beberapa username admin, tanpa perlu NIK):
   ```bash
   BOOTSTRAP_ADMIN_USERNAME=admin \
   BOOTSTRAP_ADMIN_NAME="Admin Pengurus GVUB LCS" \
   BOOTSTRAP_ADMIN_PASSWORD="PasswordKuat123" \
   node --env-file=.env scripts/bootstrap-admin.mjs
   ```
3. Jalankan server pengembangan lokal:
   ```bash
   npm run dev
   ```
4. Jalankan pengujian unit dan build produksi:
   ```bash
   npm test
   npm run build
   ```
