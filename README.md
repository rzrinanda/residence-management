# Aplikasi Manajemen Komplek Perumahan GVUB LCS

Aplikasi web manajemen warga dan pengurus Perumahan GVUB LCS berbasis Astro 5 SSR, TypeScript, Tailwind CSS 3.4 LTS, dan Supabase PostgreSQL + Auth + Storage. Dirancang ringan di memori (bundle JS klien 1,01 kB gzip), cepat pada jaringan lambat, ramah perangkat lama, dan aman dengan Row Level Security serta media privat terautentikasi.

## Ringkasan Fitur Terimplementasi (Sprint 1 - Sprint 9 & Hardening)

### 1. Autentikasi, Akses, Multi-Admin, dan Master Rumah (Sprint 1 & Sprint 8)
- Login terpisah untuk Warga (`/login`, NIK 16 angka + Password) dan Admin/Superadmin (`/admin/login`, Username + Password tanpa NIK).
- Alur pendaftaran dan aktivasi mandiri warga (`/daftar`) dengan pemilih blok dan nomor rumah terstruktur serta persetujuan Admin (`/admin/pendaftaran`).
- Multi-user per rumah (`house_users`) dengan promosi anggota keluarga oleh Kepala Keluarga sesuai batas `max_users_per_house`.
- Pembuatan akun admin tambahan, edit inline akun admin (dengan password opsional), penonaktifan admin langsung memblokir sesi Auth, dan reset password warga dengan konfirmasi username Admin.
- Master 240+ Unit Rumah (`/admin/rumah`) dengan pengurutan alami (`B No 2`, `B No 11`, `D1 No 2`), pencarian, filter blok/status, sortir klik per kolom, pagination `10/20/30/50/100` (default `10`), impor CSV massal, dan status aktif/nonaktif untuk rumah kosong.

### 2. Informasi Komplek, Carousel Tunggakan, Darurat, dan Kepengurusan (Sprint 2 & Sprint 9)
- Beranda warga (`/`) dengan ringkasan tagihan, carousel tunggakan auto-scroll ringan (`ArrearsCarousel.astro`) yang memprioritaskan kartu tunggakan unit user login di posisi pertama dan otomatis berhenti saat di luar layar atau `prefers-reduced-motion`, berita/pengumuman (gambar dan video MP4/WebM hingga 20 MB dengan `preload="none"`), kontak darurat compact (dengan tombol salin nomor dan ikon WhatsApp otomatis konversi awalan `0` ke `62`), serta kartu Info Kepengurusan pop-up light-dismiss.
- Manajemen berita, kontak darurat (`/admin/berita`), dan struktur pengurus (`/admin/pengurus`).

### 3. Data Keluarga, Foto Kepala Keluarga, Dokumen Privat, dan Kelengkapan Data (Sprint 3 & Sprint 9)
- Manajemen anggota keluarga (`/profil`) dengan checklist, progress bar kelengkapan data warga (termasuk status persetujuan Foto Kepala Keluarga), serta badge notifikasi jumlah data yang belum dilengkapi di sisi kanan menu Data Keluarga.
- Alur unggah Foto Kepala Keluarga dengan persetujuan/penolakan beralasan oleh Admin di `/admin/pendaftaran`.
- Unggah KTP, KK, dan seluruh media internal ke private bucket Supabase Storage yang disalurkan lewat proxy streaming server terautentikasi (`/api/media`, `/api/documents/[id]`, `/api/payments/proof/[id]`) dengan `Cache-Control: private` dan kompresi foto global rendah memori (`URL.createObjectURL`).
- Verifikasi dokumen warga dan ekspor CSV data warga (`/admin/warga`, `/api/admin/export-warga`) dengan proteksi CSV formula injection.

### 4. Penagihan Itemized, Pembayaran, Pengingat WhatsApp, dan E-Kuitansi (Sprint 4 & Sprint 8)
- Pembuatan tagihan bulanan massal untuk rumah aktif (`/admin/tagihan`) dengan rincian Air, Sampah, dan Keamanan (siap mode meteran air).
- Antrean pengingat tagihan WhatsApp terkelola (`WhatsAppReminderPanel.astro`) dengan template pesan kustom dan pengaman anti-duplikat 24 jam di sisi server dan klien.
- Pembayaran warga (`/pembayaran`) dengan badge notifikasi jumlah tagihan belum dibayar di sisi kanan menu, salin nomor rekening, unggah bukti transfer, pencatatan waktu transfer hingga jam dan menit, verifikasi bukti transfer di modal light-dismiss, dan E-Kuitansi cetak (`/kuitansi/[id]`).

### 5. Keuangan Transparan, Kas Komplek, dan Pengeluaran (Sprint 5 & Hardening)
- Dashboard keuangan Admin (`/admin/keuangan`) dan Kas Komplek warga (`/kas`) dengan grafik SVG arus kas 6 bulan (`CashflowChart.astro`) yang mengikuti variabel CSS 5 tema dinamis, label sumbu Y Rupiah, pencatatan pengeluaran bulanan, dan ekspor CSV keuangan (`/api/admin/export-keuangan`).

### 6. Status Hunian, Notifikasi Perubahan, dan Riwayat (Sprint 6 & Sprint 9)
- Pengaturan status hunian rumah (`owner`, `tenant`, `vacant`), riwayat perubahan data warga yang memakai mesin tabel dinamis Clean Architecture (pencarian, filter, sortir klik per kolom, pagination `10/20/30/50/100`), serta badge notifikasi belum dibaca untuk Admin.

### 7. Kesepakatan Warga dan Logistik Komplek (Sprint 7)
- Kesepakatan Warga (`/kesepakatan`, `/admin/kesepakatan`) dengan lampiran gambar/video, pratinjau pop-up light-dismiss (`MediaPopupModal.astro`), dan rekap suara Setuju/Tolak per rumah.
- Inventaris dan peminjaman logistik komplek (`/logistik`, `/admin/logistik`) dengan foto wajib, video opsional, pengajuan warga, persetujuan Admin, dan pemotongan/pemulihan stok atomik.

### 8. Governance Superadmin, Audit Log Partisi, dan Kustomisasi Branding (Sprint 8 & Sprint 9)
- Peran `superadmin` dengan trigger audit log presisi milidetik untuk 20 tabel dalam tabel terpartisi bulanan (`RANGE`) di skema `app_private` (`/admin/audit-log`).
- Menu Manager (`/admin/menu-config`) untuk mengaktifkan/menonaktifkan menu warga dan admin secara dinamis (ditegakkan pada halaman maupun API).
- Kustomisasi 5 palet tema warna WCAG AA, nama komplek dinamis, logo header/login, dan gambar background login dengan reset satu klik.

### 9. Performa, Transisi Halus, dan Keamanan (Hardening)
- Cookie sesi HTTP-only bertanda tangan HMAC-SHA256 (`gvub_ctx`, TTL 60 detik) yang di-pre-warm saat login untuk perpindahan antar menu dan akses media privat tanpa round-trip Auth berulang.
- Cross-document View Transitions (`@view-transition`), Astro hover prefetch, dan debounced scroll restoration untuk transisi menu tanpa celah.
- Hardening keamanan: private media streaming, CSRF same-origin check (`strict-origin-when-cross-origin` + dukungan `X-Forwarded-Host`), dan trigger RLS pelindung `profiles`, `billing_items`, serta `app_settings`.

## Dokumentasi Perencanaan

- Rencana Pengembangan (Arsitektur, Skema, Keamanan, dan Roadmap): [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md)
- Rencana Sprint (Sprint 1 - Sprint 9 & Hardening Selesai + Backlog Sprint 10): [docs/SPRINT_PLAN.md](docs/SPRINT_PLAN.md)

## Menjalankan Secara Lokal

1. Pastikan `.env` berisi konfigurasi Supabase (lihat `.env.example`):
   - `PUBLIC_SUPABASE_URL`
   - `PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `AUTH_INTERNAL_EMAIL_DOMAIN` (opsional, default `gvub-lcs.internal`)
2. Jalankan migrasi SQL di folder `supabase/migrations/` secara berurutan (25 berkas, `202612250001` hingga `202612260003`).
3. Buat akun Admin pertama (bisa dijalankan berulang untuk beberapa username admin):
   ```bash
   BOOTSTRAP_ADMIN_USERNAME=admin \
   BOOTSTRAP_ADMIN_NAME="Admin Pengurus GVUB LCS" \
   BOOTSTRAP_ADMIN_PASSWORD="PasswordKuat123" \
   node --env-file=.env scripts/bootstrap-admin.mjs
   ```
4. Jalankan server pengembangan lokal:
   ```bash
   npm run dev
   ```
5. Jalankan gerbang verifikasi lengkap (unit, edge-case, stress 20k baris, audit Clean Architecture & >=44px tap target, `astro check`, dan `astro build`):
   ```bash
   npm run verify:major
   ```
6. Jalankan uji beban 50 pengguna bersamaan (dengan server lokal aktif):
   ```bash
   LOAD_TEST_URL=http://127.0.0.1:4321 STRESS_WAVES=3 node --env-file=.env scripts/load-test-50-users.mjs
   ```

## Deployment (Vercel)

- URL produksi utama: `https://gvub-lcs.vercel.app` (region function `sin1` Singapura, sejajar dengan database Supabase `ap-southeast-1`).
- Runtime Node.js dipin pada versi `22.x` (`package.json`) dengan adapter `@astrojs/vercel` v9 (`output: "server"`).
- Pastikan seluruh environment variable pada `.env` juga dipasang pada Vercel Project Settings.
