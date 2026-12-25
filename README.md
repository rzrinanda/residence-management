# Aplikasi Manajemen Komplek Perumahan GVUB LCS

Aplikasi web manajemen warga dan pengurus Perumahan GVUB LCS berbasis Astro 5 SSR, TypeScript, Tailwind CSS 3.4 LTS, dan Supabase PostgreSQL + Auth + Storage. Dirancang ringan di memori, cepat pada jaringan lambat, ramah perangkat lama, dan aman dengan Row Level Security.

## Ringkasan Fitur Terimplementasi (Sprint 1 - Sprint 7)

### 1. Autentikasi, Akses, dan Master Rumah (Sprint 1 & Enhancement)
- Login terpisah untuk Warga (`/login`, NIK 16 angka + Password) dan Admin Pengurus (`/admin/login`, Username + Password tanpa NIK).
- Alur pendaftaran dan aktivasi mandiri warga (`/daftar`) dengan pemilih blok dan nomor rumah terstruktur serta persetujuan Admin (`/admin/pendaftaran`).
- Multi-user per rumah (`house_users`) dengan promosi anggota keluarga oleh Kepala Keluarga sesuai batas `max_users_per_house`.
- Reset password warga oleh Admin (`/admin/warga`) dengan konfirmasi username Admin dan audit log.
- Master 240+ Unit Rumah (`/admin/rumah`) dengan pengurutan alami (`B No 2`, `B No 11`, `D1 No 2`), pencarian, filter blok/status, pagination, impor CSV massal, dan status aktif/nonaktif untuk rumah kosong.

### 2. Informasi Komplek, Darurat, dan Kepengurusan (Sprint 2 & Enhancement)
- Beranda warga (`/`) dengan ringkasan tagihan, status tunggakan (toggle Admin), berita/pengumuman komplek (mendukung gambar dan video MP4/WebM hingga 20 MB), kontak darurat, serta kartu ringkas Info Kepengurusan yang membuka pop-up light-dismiss (menu Kepengurusan dihapus dari navigasi warga agar lebih lega).
- Manajemen berita, kontak darurat (`/admin/berita`), dan struktur pengurus (`/admin/pengurus`).

### 3. Data Keluarga, Dokumen Privat, dan Kelengkapan Data (Sprint 3)
- Manajemen anggota keluarga (`/profil`) dengan checklist dan progress bar kelengkapan data warga.
- Unggah KTP dan KK ke private bucket Supabase Storage dengan kompresi foto di sisi klien dan akses aman menggunakan Signed URL.
- Verifikasi dokumen warga dan ekspor CSV data warga (`/admin/warga`, `/api/admin/export-warga`).

### 4. Penagihan Itemized, Pembayaran, dan E-Kuitansi (Sprint 4)
- Pembuatan tagihan bulanan massal untuk rumah aktif (`/admin/tagihan`) dengan rincian Air, Sampah, dan Keamanan (siap mode meteran air).
- Pembayaran warga (`/pembayaran`) dengan salin nomor rekening, unggah bukti transfer, pencatatan waktu transfer hingga jam dan menit, serta kompresi otomatis.
- Verifikasi bukti transfer di modal light-dismiss (`/admin/tagihan`) dan penerbitan E-Kuitansi cetak (`/kuitansi/[id]`).

### 5. Keuangan Transparan, Kas Komplek, dan Pengeluaran (Sprint 5 & Enhancement)
- Dashboard keuangan Admin (`/admin/keuangan`) dengan grafik SVG arus kas 6 bulan (`CashflowChart.astro`) lengkap dengan label sumbu Y dalam Rupiah, garis kisi horizontal, label nilai batang, dan legenda, pencatatan pengeluaran bulanan, pengingat tunggakan via WhatsApp, dan ekspor CSV keuangan (`/api/admin/export-keuangan`).
- Halaman transparansi Kas Komplek (`/kas`) untuk seluruh warga dengan grafik arus kas 6 bulan yang sama dan pratinjau nota pengeluaran via pop-up light-dismiss.

### 6. Status Hunian, Notifikasi Perubahan, dan Riwayat (Sprint 6)
- Pengaturan status hunian rumah (`owner`, `tenant`, `vacant`).
- Pencatatan riwayat perubahan data warga yang terpaginasi, dapat difilter dan diurutkan (`/riwayat`, `/admin/riwayat`) beserta badge notifikasi belum dibaca untuk Admin.

### 7. Kesepakatan Warga, Logistik Komplek, dan Responsivitas 6,1 Inci (Sprint 7 & Polish)
- Kesepakatan Warga (`/kesepakatan`, `/admin/kesepakatan`) dengan lampiran gambar dan video MP4/WebM, pratinjau pop-up light-dismiss, serta rekap suara Setuju/Tolak per rumah.
- Inventaris dan peminjaman logistik komplek (`/logistik`, `/admin/logistik`) dengan unggah foto barang wajib dan video opsional, pratinjau pop-up light-dismiss, pengajuan warga, persetujuan Admin, pengurangan stok otomatis, dan pencatatan pengembalian.
- Komponen pop-up media universal (`MediaPopupModal.astro`) di seluruh sisi warga sehingga pratinjau foto, video, nota, dan dokumen KTP/KK terbuka dalam dialog native tanpa berpindah halaman (klik di luar dialog atau Esc untuk menutup).
- Audit dan perbaikan responsivitas layar ponsel 6,1 inci (`390x844` & `360x780`): seluruh target sentuh minimal 44px, kontras WCAG AA (4,96:1–13,25:1), fokus aman dari sticky header/keyboard, dan 0 overflow horizontal.

## Dokumentasi Perencanaan

- Rencana Pengembangan (Arsitektur, Skema, Keamanan, dan Roadmap): [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md)
- Rencana Sprint (Sprint 1 - Sprint 7 Selesai + Backlog Sprint 8): [docs/SPRINT_PLAN.md](docs/SPRINT_PLAN.md)

## Menjalankan Secara Lokal

1. Pastikan `.env` berisi konfigurasi Supabase (lihat `.env.example`):
   - `PUBLIC_SUPABASE_URL`
   - `PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `AUTH_INTERNAL_EMAIL_DOMAIN` (opsional, default `gvub-lcs.internal`)
2. Jalankan migrasi SQL di folder `supabase/migrations/` secara berurutan (16 berkas, `202612250001` hingga `202612250015`).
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
5. Jalankan pengujian unit, pemeriksaan tipe, dan build produksi:
   ```bash
   npm test
   npm run check
   npm run build
   ```
6. Jalankan uji beban 50 pengguna bersamaan (dengan server lokal aktif):
   ```bash
   LOAD_TEST_URL=http://127.0.0.1:4321 node --env-file=.env scripts/load-test-50-users.mjs
   ```

## Deployment (Vercel)

- Runtime Node.js dipin pada versi `22.x` (`package.json`) dengan adapter `@astrojs/vercel` v9 (`output: "server"`).
- Pastikan seluruh environment variable pada `.env` juga dipasang pada Vercel Project Settings.
