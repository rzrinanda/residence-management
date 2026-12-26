# Sprint Plan - Aplikasi Manajemen Komplek Perumahan GVUB LCS

Dokumen ini mencatat status aktual seluruh sprint yang telah selesai hingga Sprint 9 beserta tahap hardening performa, keamanan, dan UI/UX, serta backlog untuk Sprint 10.

## Ringkasan Status Sprint

| Sprint | Fokus Utama | Status | Commit Referensi |
| --- | --- | --- | --- |
| Sprint 1 | Fondasi Astro SSR, Branding GVUB LCS, RLS, Auth NIK & Admin, Master 240 Rumah | Selesai | `e40ba77`, `28c2b62` |
| Sprint 2 | Beranda Berita & Video, Kontak Darurat, Kepengurusan, Login Terpisah | Selesai | `5735d9e`, `19c4a13`, `8e30c47` |
| Sprint 3 | Anggota Keluarga, Dokumen Privat KTP/KK, Verifikasi, Ekspor CSV | Selesai | `f5f1d1a`, `a5b45ac` |
| Sprint 4 | Tagihan Itemized, Bukti Transfer (Jam/Menit + Modal Popup), E-Kuitansi | Selesai | `c304033`, `c768939`, `c86c91a` |
| Sprint 5 | Dashboard Keuangan Admin, Grafik SVG, Pengeluaran, Kas Transparan, WA Reminder | Selesai | `e1b890b` |
| Sprint 6 | Status Hunian, Notifikasi Perubahan Admin, Riwayat Paginasi/Filter/Sort | Selesai | `4d140bc` |
| Post-S6 | Multi-User per Rumah, Selector Rumah Terstruktur, Reset Password Admin, Vercel Node 22 | Selesai | `eb300ef`, `ab684f0`, `e2b8384` |
| Sprint 7 | Kesepakatan Warga (Gambar/Video) dan Logistik Komplek (Foto Wajib/Video) | Selesai | `39a5ddc`, `010e25f`, `dcc5a55` |
| UI/UX Polish | Pop-up Media Universal, Responsivitas 6,1 Inci, Info Kepengurusan di Home, Grafik Sumbu Y | Selesai | `dd125c2`, `3f52bef`, `f5212b7` |
| Sprint 8 | Antrean WA 24 Jam, Multi-Admin Edit, Superadmin Audit Log Partisi & Menu Config, Branding Logo/BG | Selesai | `5b346f0`, `fe39b53`, `4b41490`, `0e3b965`, `424a0e9`, `ce1b6c3`, `7a409c3` |
| Hardening v1 | Cookie Sesi Bertanda Tangan `gvub_ctx`, View Transitions, Prefetch, Trigger RLS Superadmin, Uji Beban 50 User | Selesai | `d03643b` |
| Sprint 9 | Clean Architecture Dynamic Table Per-Column Sort, 5 Tema Warna & Nama Komplek, Carousel Tunggakan Auto-Scroll, Persetujuan Foto KK, Private Media Streaming | Selesai | `2ca3368`, `ad083e5`, `23536d4`, `948a45e`, `0433bb5`, `9658ad3`, `75eaf60`, `ae682cc`, `d023cf1`, `4b201dd`, `270b03c`, `a0f21d4` |
| Hardening v2 | Audit Menyeluruh UI/UX & Performa: Streaming Media Cache, Carousel Observer, Grafik 5 Tema, Kompresi Global Anti-Crash, 74/74 Test | Selesai | `0268695` |
| Sprint 10 | Agregasi Keuangan SQL View/RPC, Rate Limiting Auth, Drawer Mobile Admin, Meteran Air | Direncanakan | Backlog |

## Detail Pencapaian per Sprint

### Sprint 1 - Fondasi dan Master Rumah (Selesai)
- Scaffolding Astro SSR, Tailwind CSS 3.4, logo vektor GVUB LCS, dan konfigurasi Supabase.
- Skema PostgreSQL + RLS (`202612250001` - `202612250003`) untuk `profiles`, `houses`, `registration_requests`, `house_status_requests`, `app_settings`.
- Pendaftaran NIK 16 angka, aktivasi password, login multi-admin dengan username, dan panel master 240+ rumah dengan CSV import.

### Sprint 2 - Komunikasi Komplek dan Kepengurusan (Selesai)
- Feed pengumuman dengan dukungan gambar serta video MP4/WebM hingga 20 MB (`202612250004`, `202612250006`).
- Kontak darurat komplek, manajemen struktur pengurus, dan pemisahan halaman login warga (`/login`) dan admin (`/admin/login`).

### Sprint 3 - Data Keluarga dan Dokumen Privat (Selesai)
- Pengelolaan penghuni rumah (`/profil`) dan checklist kelengkapan data warga dengan progress bar persentase.
- Unggah KTP/KK ke private storage, verifikasi admin (`/admin/warga`), dan ekspor CSV warga (`202612250005`).

### Sprint 4 - Penagihan dan E-Kuitansi (Selesai)
- Tagihan bulanan itemized Air, Sampah, dan Keamanan untuk rumah aktif (`202612250007`).
- Unggah bukti transfer dengan pencatatan jam dan menit (`202612250012`), pratinjau bukti transfer dalam modal light-dismiss, dan E-Kuitansi cetak (`/kuitansi/[id]`).

### Sprint 5 - Keuangan dan Transparansi Kas (Selesai)
- Dashboard keuangan Admin (`/admin/keuangan`), grafik arus kas SVG 6 bulan, pencatatan pengeluaran bulanan (`202612250008`), toggle tunggakan di Beranda, pengingat WhatsApp, kas transparan warga (`/kas`), dan ekspor CSV keuangan.

### Sprint 6 & Enhancement - Hunian, Notifikasi, Riwayat & Multi-User (Selesai)
- Status hunian (`owner`, `tenant`, `vacant`), log perubahan data warga dengan notifikasi badge admin (`202612250009`).
- Promosi penghuni menjadi user tambahan per rumah (`202612250010`, `202612250011`), pemilih rumah terstruktur pada pendaftaran, reset password admin dengan konfirmasi username, dan upgrade Node 22.x + `@astrojs/vercel` v9.

### Sprint 7 & UI/UX Polish - Kesepakatan, Logistik, Pop-up Media & Grafik Sumbu Y (Selesai)
- Kesepakatan Warga dengan gambar/video (`202612250014_tasks_media_upload.sql`) dan Logistik Komplek dengan foto wajib/video opsional (`202612250013`, `202612250015`).
- Pop-up media light-dismiss universal (`MediaPopupModal.astro`), audit responsivitas 6,1 inci, kartu Info Kepengurusan di Beranda, dan grafik arus kas 6 bulan dengan sumbu Y Rupiah (`CashflowChart.astro`).

### Sprint 8 & Hardening v1 - Superadmin, WA Queue, Cookie Sesi & View Transitions (Selesai)
- Antrean pengingat WhatsApp dengan template kustom dan anti-duplikat 24 jam (`202612250016_whatsapp_reminders.sql`).
- Pembuatan dan edit inline akun admin dengan ban Auth saat dinonaktifkan dan rollback saat gagal update profil.
- Role Superadmin, trigger audit log presisi milidetik dengan partisi bulanan `RANGE` pada skema `app_private` (`202612250017` - `202612250019`), Menu Manager (halaman + API), dan kustomisasi logo serta background login (`202612250020_branding_customization.sql`).
- Cookie sesi HTTP-only bertanda tangan `gvub_ctx` (pre-warm saat login), Cross-Document View Transitions, Astro hover prefetch, trigger hardening RLS (`202612250020_superadmin_rls_hardening.sql`, `202612250021_audit_security_concurrency_fixes.sql`), serta uji beban 50 pengguna bersamaan 3 gelombang (124,8 req/s, 720/720 lulus).

### Sprint 9 & Hardening v2 - Clean Architecture, 5 Tema, Carousel Tunggakan, Private Media & Audit Menyeluruh (Selesai)
- Refactor seluruh halaman daftar ke Clean Architecture & SOLID (`src/core/table`, `src/application/tables/specs.ts`, `src/infrastructure/supabase/table-query.ts`) dengan sortir klik per kolom, pagination `10/20/30/50/100` (default `10`), dan quality gate otomatis `npm run verify:major` (`AGENTS.md`).
- Penambahan 5 palet warna tema WCAG AA dan nama komplek dinamis (`202612260001_theme_and_complex_name.sql`).
- Alur unggah dan persetujuan Foto Kepala Keluarga di `/profil` dan `/admin/pendaftaran` (`202612260002_head_photo_approval.sql`), termasuk integrasi ke checklist kelengkapan data warga.
- Carousel tunggakan auto-scroll ringan di Beranda (`ArrearsCarousel.astro`) yang memprioritaskan unit user login di posisi pertama.
- Pemindahan media internal ke bucket privat dengan proxy streaming terautentikasi dan hardening CSRF/RLS (`202612260003_security_hardening_private_media_and_rls.sql`, `4b201dd`, `270b03c`).
- Audit menyeluruh UI/UX dan performa (`0268695` & lanjutan): streaming `blob.stream()` + `Cache-Control: private` + fast-path `gvub_ctx` untuk media privat, pause carousel via `IntersectionObserver` & `visibilitychange`, penyembunyian scrollbar horizontal carousel tunggakan (`3cba690`), badge notifikasi jumlah tagihan belum dibayar pada menu Pembayaran dan jumlah data belum lengkap pada menu Data Keluarga warga (`6024480`), kartu nomor darurat compact di Beranda dengan tombol Salin dan ikon WhatsApp konversi `0` ke `62`, video feed `preload="none"`, kompresi foto global `URL.createObjectURL` anti-lockup, warna SVG grafik selaras 5 tema, penjagaan null SSR & clamping query bulan/tahun, serta 74/74 test lulus.

## Backlog Sprint 10 (Rencana Selanjutnya)

1. Memindahkan agregasi saldo kas berjalan dan grafik 6 bulan ke Postgres View/RPC agar akurat tanpa batas 3.000 baris.
2. Menambahkan konfirmasi (`data-confirm`) pada seluruh aksi hapus destruktif dan drawer navigasi mobile untuk Admin.
3. Menambahkan rate limiting pada endpoint autentikasi dan kode aktivasi satu kali pakai.
4. Mengaktifkan fitur input dan penagihan berbasis meteran air (opsional sesuai kebijakan pengurus).
