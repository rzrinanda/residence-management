# Development Plan - Aplikasi Manajemen Komplek Perumahan GVUB LCS

Dokumen ini merangkum arsitektur teknis, modul terimplementasi, standar keamanan, hasil audit kualitas, dan rencana pengembangan lanjutan untuk aplikasi Perumahan GVUB LCS.

## 1. Visi dan Prinsip Arsitektur

Aplikasi dibangun untuk operasional komplek perumahan skala 240+ unit rumah dengan prinsip:
- Ringan dan cepat: Astro 5 SSR tanpa bundle SPA berat, progressive enhancement memakai JavaScript ES2015 murni.
- Mobile-first dan aksesibel: Target sentuh minimal 44px, kontras WCAG AA, dukungan browser lawas.
- Aman secara default: Supabase Auth berbasis cookie HTTP-only (`@supabase/ssr`), PostgreSQL Row Level Security (RLS), validasi same-origin POST, sanitasi CSV, dan private storage dengan Signed URL.

## 2. Stack Teknologi

| Lapisan | Teknologi | Versi |
| --- | --- | --- |
| Framework SSR | Astro (`output: "server"`) | 5.7.13 |
| Adapter Hosting | `@astrojs/vercel` (Node.js 22.x) | ^9.0.0 |
| Bahasa | TypeScript | 5.8.3 |
| Styling | Tailwind CSS LTS | 3.4.17 |
| Database & Auth | Supabase (`@supabase/supabase-js`, `@supabase/ssr`) | 2.49.4 / 0.6.1 |
| Validasi | Zod | 3.24.4 |
| Pengujian Unit | Vitest | 3.1.3 |

## 3. Struktur Modul Aplikasi

- Middleware & Sesi (`src/middleware.ts`, `src/lib/auth.ts`, `src/lib/supabase.ts`):
  - Fast-path untuk request anonim (tanpa cookie `sb-`) agar tidak memicu round-trip Auth.
  - Singleton admin client untuk operasi service-role.
  - Resolusi profil, rumah aktif (`house_users` dengan fallback `houses.head_of_household_id`), dan notifikasi admin (dilewati pada route `/api/*`).
- Domain & Utilitas (`src/lib/`):
  - `domain.ts`: Validasi NIK 16 angka, username admin, parsing/sorting nomor rumah alami, validasi tanggal ISO/WIB, sanitasi CSV anti formula-injection, pengecekan same-origin POST.
  - `billing.ts`: Format periode tagihan, nomor E-Kuitansi, parsing dan tampilan waktu transfer hingga jam dan menit.
  - `finance.ts`: Agregasi arus kas 6 bulan, skala sumbu Y otomatis (`buildYAxisScale`), format Rupiah ringkas (`formatCompactRupiah`), kategori pengeluaran, dan builder link WhatsApp pengingat tunggakan.
  - `profile-completeness.ts`: Kalkulasi persentase dan checklist kelengkapan data warga.
  - `history.ts`: Pencatatan dan pembacaan riwayat perubahan data warga.
  - `media.ts`: Unggah gambar dan video MP4/WebM ke Supabase Storage (`announcements`, `committee`, `tasks`, `logistics`).
  - `sprint7.ts`: Helper status kesepakatan warga dan kalkulasi stok logistik.
- Komponen UI Bersama (`src/components/`):
  - `MediaPopupModal.astro`: Dialog modal native light-dismiss (`closedby="any"` + fallback Safari) untuk pratinjau gambar, video, nota, dan dokumen di sisi warga tanpa membuka tab baru.
  - `CashflowChart.astro`: Grafik batang SVG murni (0 KB JS klien) dengan 5 tingkat label sumbu Y Rupiah, garis kisi putus-putus, label nilai batang, tooltip penuh, dan legenda untuk Admin dan Warga.
  - `ProfileCompletenessCard.astro`: Kartu checklist dan progress bar kelengkapan data warga.
- Skema Database (`supabase/migrations/`):
  - 16 file migrasi dari fondasi Sprint 1 (`202612250001`) hingga Sprint 7 (`202612250013`), media kesepakatan & hardening keamanan (`202612250014`), serta media logistik (`202612250015`).

## 4. Keamanan dan Konkurensi

Perbaikan dan proteksi yang diterapkan pada tahap hardening:
1. Trigger proteksi `billing_items` mencegah warga mengubah nominal atau metadata tagihan melalui PostgREST langsung.
2. Trigger proteksi `profiles` mencegah warga mengubah kolom sensitif (`role`, `nik`, `username`, `is_active`).
3. Kebijakan INSERT `resident_documents` mewajibkan status awal `pending` dengan `verified_by` dan `verified_at` bernilai null.
4. Indeks unik parsial pada `payments(billing_item_id)` mencegah pengiriman bukti transfer ganda secara bersamaan.
5. Guard status atomik (`eq('status', ...)`) pada konfirmasi pembayaran dan peminjaman/pengembalian logistik mencegah double-confirm dan ketidaksinkronan stok.
6. Sanitasi sel CSV mencegah Excel/Sheets formula injection pada ekspor data warga dan keuangan.

## 5. Status Kualitas Terverifikasi (State Saat Ini)

- Unit & Regression Test: 27/27 tes Vitest lulus di 6 berkas uji (`domain`, `billing`, `finance`, `history`, `profile-completeness`, `sprint7`).
- Pemeriksaan Tipe & Build: `astro check` 0 error, 0 warning, 0 hint pada 81 file; total aset statis build produksi ~36 KB (0 KB framework JS klien).
- Audit Responsivitas 6,1 Inci & Aksesibilitas: 0 target sentuh di bawah 44px, 9/9 pasangan warna brand lulus kontras WCAG AA (4,96:1–13,25:1), 0 overflow horizontal dan 0 tabrakan teks pada viewport `390x844` dan `360x780`.

## 6. Rencana Pengembangan Lanjutan (Phase 2 / Sprint 8+)

1. Aktivasi Penagihan Meteran Air: Mengaktifkan input angka meteran awal/akhir dan kalkulasi otomatis kubikasi air (`water_billing_mode`).
2. Optimasi Query Keuangan & Warga Skala Besar:
   - Memindahkan agregasi saldo kas berjalan dan seri 6 bulan ke Postgres View/RPC agar tidak pernah terpotong batas 3.000 baris saat riwayat melebihi 12 bulan.
   - Menambahkan pagination pada `/admin/warga`.
3. Penguatan Keamanan Autentikasi:
   - Rate limiting pada `/api/auth/login`, `/api/auth/register-check`, dan `/api/auth/activate-password`.
   - Kode aktivasi satu kali pakai untuk aktivasi akun dan reset password.
4. Penyempurnaan UX Mobile:
   - Drawer menu "Lainnya" untuk navigasi bawah Admin (11 menu) agar tetap ringkas pada layar 375px.
   - Dialog konfirmasi pada seluruh tombol hapus destruktif.
5. Pengujian Otomatis End-to-End: Menambahkan suite Playwright untuk alur login, unggah bukti, verifikasi admin, dan kesepakatan warga.
