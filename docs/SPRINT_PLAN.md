# Sprint Plan - Aplikasi Manajemen Komplek Perumahan GVUB LCS

Dokumen ini mencatat status aktual seluruh sprint yang telah selesai hingga Sprint 7, hasil audit dan hardening pasca-Sprint 7, serta backlog untuk Sprint 8.

## Ringkasan Status Sprint

| Sprint | Fokus Utama | Status | Commit Referensi |
| --- | --- | --- | --- |
| Sprint 1 | Fondasi Astro SSR, Branding GVUB LCS, RLS, Auth NIK & Admin, Master 240 Rumah | Selesai | `e40ba77`, `28c2b62` |
| Sprint 2 | Beranda Berita & Video, Kontak Darurat, Kepengurusan, Login Terpisah | Selesai | `5735d9e`, `19c4a13`, `8e30c47` |
| Sprint 3 | Anggota Keluarga, Dokumen Privat KTP/KK (Signed URL), Verifikasi, Ekspor CSV | Selesai | `f5f1d1a`, `a5b45ac` |
| Sprint 4 | Tagihan Itemized, Bukti Transfer (Jam/Menit + Modal Popup), E-Kuitansi | Selesai | `c304033`, `c768939`, `c86c91a` |
| Sprint 5 | Dashboard Keuangan Admin, Grafik SVG, Pengeluaran, Kas Transparan, WA Reminder | Selesai | `e1b890b` |
| Sprint 6 | Status Hunian, Notifikasi Perubahan Admin, Riwayat Paginasi/Filter/Sort | Selesai | `4d140bc` |
| Post-S6 | Multi-User per Rumah, Selector Rumah Terstruktur, Reset Password Admin, Vercel Node 22 | Selesai | `eb300ef`, `ab684f0`, `e2b8384` |
| Sprint 7 | Kesepakatan Warga (Gambar/Video) dan Logistik Komplek (Foto Wajib/Video) | Selesai | `39a5ddc`, `010e25f`, `dcc5a55` |
| UI/UX Polish | Pop-up Media Universal, Responsivitas 6,1 Inci, Info Kepengurusan di Home, Grafik Sumbu Y | Selesai | `dd125c2`, `3f52bef`, `f5212b7` |
| Hardening | Audit UI/UX & Engine, Perbaikan Bug Kritis, Uji Beban 50 User, 27/27 Unit Test | Selesai | Tersinkron di `master` |
| Sprint 8 | Multi-Admin Edit, Superadmin Audit Log Partisi & Menu Config, Branding Logo & Login BG | Selesai | `0e3b965`, `424a0e9`, `ce1b6c3` |
| Sprint 9 | Clean Architecture Dynamic Table Per-Column Sort, 5 Tema Warna & Nama Komplek, Carousel Tunggakan, Persetujuan Foto KK | Selesai | `948a45e`, `0433bb5`, `9658ad3` |
| Sprint 10 | Optimasi Agregasi SQL, Rate Limiting Auth, Drawer Mobile Admin, Meteran Air | Direncanakan | Backlog |

## Detail Pencapaian per Sprint

### Sprint 1 - Fondasi dan Master Rumah (Selesai)
- Scaffolding Astro SSR, Tailwind CSS 3.4, logo vektor GVUB LCS, dan konfigurasi Supabase.
- Skema PostgreSQL + RLS (`202612250001` - `202612250003`) untuk `profiles`, `houses`, `registration_requests`, `house_status_requests`, `app_settings`.
- Pendaftaran NIK 16 angka, aktivasi password, login multi-admin dengan username, dan panel master 240+ rumah dengan CSV import.

### Sprint 2 - Komunikasi Komplek dan Kepengurusan (Selesai)
- Feed pengumuman dengan dukungan gambar serta video MP4/WebM hingga 20 MB (`202612250004`, `202612250006`).
- Kontak darurat komplek dan manajemen struktur pengurus.
- Pemisahan halaman login warga (`/login`) dan admin (`/admin/login`) serta perbaikan UX input NIK dan toggle password.

### Sprint 3 - Data Keluarga dan Dokumen Privat (Selesai)
- Pengelolaan penghuni rumah (`/profil`) dan checklist kelengkapan data warga dengan progress bar persentase.
- Unggah KTP/KK ke private storage dengan Signed URL, verifikasi admin (`/admin/warga`), dan ekspor CSV warga (`202612250005`).

### Sprint 4 - Penagihan dan E-Kuitansi (Selesai)
- Tagihan bulanan itemized Air, Sampah, dan Keamanan untuk rumah aktif (`202612250007`).
- Unggah bukti transfer dengan pencatatan jam dan menit (`202612250012`), pratinjau bukti transfer dalam modal light-dismiss, dan E-Kuitansi cetak (`/kuitansi/[id]`).

### Sprint 5 - Keuangan dan Transparansi Kas (Selesai)
- Dashboard keuangan Admin (`/admin/keuangan`), grafik arus kas SVG 6 bulan, pencatatan pengeluaran bulanan (`202612250008`), toggle tunggakan di Beranda, pengingat WhatsApp, kas transparan warga (`/kas`), dan ekspor CSV keuangan.

### Sprint 6 - Hunian, Notifikasi, dan Riwayat (Selesai)
- Status hunian (`owner`, `tenant`, `vacant`), log perubahan data warga dengan notifikasi badge admin, serta halaman riwayat dengan pagination, filter, dan sorting (`202612250009`).

### Enhancement Pasca-Sprint 6 (Selesai)
- Promosi penghuni menjadi user tambahan per rumah (`202612250010`, `202612250011`).
- Pemilih rumah terstruktur (Blok + Nomor) pada halaman pendaftaran.
- Reset password warga oleh Admin dengan konfirmasi username Admin.
- Pin Node.js 22.x dan upgrade `@astrojs/vercel` v9.

### Sprint 7 - Kesepakatan Warga dan Logistik Komplek (Selesai)
- Kesepakatan Warga dengan judul ringkas, pilihan Setuju/Tolak, lampiran gambar dan video MP4/WebM (`202612250014_tasks_media_upload.sql`), serta rekap hasil (`/kesepakatan`, `/admin/kesepakatan`).
- Inventaris dan peminjaman barang logistik komplek dengan unggah foto barang wajib dan video opsional (`202612250015_logistics_media_upload.sql`), pemotongan dan pemulihan stok otomatis (`/logistik`, `/admin/logistik`, `202612250013`).

### Tahap UI/UX Polish 6,1 Inci, Pop-up Media, dan Grafik Arus Kas (Selesai)
- Pop-up media light-dismiss universal (`MediaPopupModal.astro`) di seluruh sisi warga (`/logistik`, `/kesepakatan`, `/kas`, `/profil`) sehingga gambar, video, nota, dan dokumen KTP/KK tidak membuka halaman baru dan langsung tertutup saat klik di luar dialog.
- Audit menyeluruh responsivitas ponsel 6,1 inci (`390x844` & `360x780`): seluruh 27 target sentuh di bawah 44px dinaikkan ke minimal 44px (0 tersisa), perbaikan grid & tabel mobile, focus scroll-margin WCAG 2.4.11, dan verifikasi kontras WCAG AA 9/9 lulus.
- Penghapusan menu Kepengurusan dari navigasi warga dan pemindahan ke kartu ringkas bertombol di Beranda dengan pop-up dialog light-dismiss (`3f52bef`).
- Pembaruan grafik arus kas 6 bulan di sisi Admin (`/admin/keuangan`) dan Warga (`/kas`) memakai `CashflowChart.astro` lengkap dengan nilai sumbu Y Rupiah, garis kisi horizontal, label angka batang, tooltip penuh, dan legenda (`f5212b7`).

### Tahap Audit, Perbaikan, dan Uji Beban 50 User (Selesai)
- Perbaikan bug kritis `BaseLayout.astro` yang sebelumnya menghapus payload tombol submit bernama (`decision=verified` dan `decision=approved`).
- Perbaikan validasi dokumen, ekspor CSV bulan pendek (Februari/April/Juni/September/November), sanitasi formula injection CSV, dan audit log reset password.
- Penguatan konkurensi pada pembayaran, logistik, penagihan bulanan, serta optimasi middleware dan singleton admin client.
- Migrasi hardening RLS dan trigger (`202612250014_audit_security_concurrency_fixes.sql`).
- Pengujian beban 50 user login dan mengakses 8 halaman utama secara bersamaan (`scripts/load-test-50-users.mjs`).

### Sprint 8 - Superadmin Governance, Audit Log Partisi & Branding (Selesai)
- Pembuatan dan edit inline akun Admin lain dengan password opsional (`fe39b53`, `4b41490`).
- Role Superadmin (`admin`), trigger audit log presisi milidetik untuk 20 tabel, partisi bulanan `RANGE` pada skema `app_private` (`202612250017` - `202612250019`), serta kontrol aktif/nonaktif menu warga dan admin.
- Kustomisasi logo aplikasi dan gambar background halaman login khusus Superadmin (`202612250020`).

### Sprint 9 - Clean Architecture, Tema 5 Palet, Nama Komplek, Carousel Tunggakan & Persetujuan Foto KK (Selesai)
- Refactor seluruh 6 halaman berpaginasi ke Clean Architecture & prinsip SOLID (`src/core/table`, `src/application/tables/specs.ts`, `src/infrastructure/supabase/table-query.ts`, `DataTableToolbar`, `SortableTh`, `PaginationNav`) dengan sortir klik per kolom dan gerbang kualitas otomatis `npm run verify:major` (`AGENTS.md`).
- Penambahan 5 pilihan palet warna tema dinamis (CSS variables WCAG AA) dan kustomisasi nama komplek di seluruh aplikasi khusus Superadmin (`202612260001_theme_and_complex_name.sql`), termasuk pencegahan duplikasi kata "Perumahan".
- Kartu carousel tunggakan ringan berbasis CSS scroll-snap di Beranda yang menampilkan Nomor Rumah, Nama Kepala Keluarga, Foto Kepala Keluarga terverifikasi, serta rincian bulan-bulan tertunggak, dan hanya menampilkan tombol Bayar Iuran jika unit user login memang memiliki tunggakan.
- Alur unggah Foto Kepala Keluarga di `/profil` dengan persetujuan Admin di `/admin/pendaftaran` (`202612260002_head_photo_approval.sql`), lengkap dengan penolakan wajib disertai alasan dan alur unggah ulang.

## Backlog Sprint 10 (Rencana Selanjutnya)

1. Memindahkan agregasi saldo kas berjalan dan grafik 6 bulan ke Postgres View/RPC agar akurat tanpa batas baris.
2. Menambahkan konfirmasi (`data-confirm`) pada seluruh aksi hapus destruktif dan drawer navigasi mobile untuk Admin.
3. Menambahkan rate limiting pada endpoint autentikasi dan kode aktivasi satu kali pakai.
4. Mengaktifkan fitur input dan penagihan berbasis meteran air (opsional sesuai kebijakan pengurus).
