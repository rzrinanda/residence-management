# Development Plan - Aplikasi Manajemen Komplek Perumahan GVUB LCS

Dokumen ini merangkum arsitektur teknis, modul terimplementasi, standar keamanan, hasil audit kualitas, dan rencana pengembangan lanjutan untuk aplikasi Perumahan GVUB LCS.

## 1. Visi dan Prinsip Arsitektur

Aplikasi dibangun untuk operasional komplek perumahan skala 240+ unit rumah dengan prinsip:
- Ringan dan cepat: Astro 5 SSR tanpa bundle SPA berat (total aset JS klien 1,01 kB gzip), progressive enhancement memakai JavaScript ES2015 murni, serta transisi antar menu mulus dengan Cross-Document View Transitions dan Astro hover prefetch.
- Clean Architecture & SOLID: Pemisahan tegas antara Core Domain murni (`src/core/`), Application Specs (`src/application/`), Infrastructure Adapters (`src/infrastructure/`), dan Presentation Views (`src/components/`, `src/pages/`) yang diverifikasi otomatis via `npm run verify:major`.
- Mobile-first dan aksesibel: Target sentuh minimal 44px, kontras WCAG AA pada seluruh 5 tema warna, dukungan browser lawas, dan proteksi anti-crash pada data kosong/null.
- Aman secara default: Supabase Auth cookie HTTP-only (`@supabase/ssr`), cookie konteks sesi bertanda tangan HMAC-SHA256 (`gvub_ctx`), PostgreSQL Row Level Security (RLS) + trigger pelindung, streaming media privat terautentikasi, validasi same-origin POST, dan sanitasi CSV.

## 2. Stack Teknologi

| Lapisan | Teknologi | Versi |
| --- | --- | --- |
| Framework SSR | Astro (`output: "server"`) | 5.7.13 |
| Adapter Hosting | `@astrojs/vercel` (Node.js 22.x, region `sin1`) | ^9.0.0 |
| Bahasa | TypeScript | 5.8.3 |
| Styling | Tailwind CSS LTS | 3.4.17 |
| Database & Auth | Supabase (`@supabase/supabase-js`, `@supabase/ssr`) | 2.49.4 / 0.6.1 |
| Validasi | Zod | 3.24.4 |
| Pengujian & Stress | Vitest | 3.1.3 |

## 3. Struktur Modul Aplikasi

- Core Domain (`src/core/`):
  - `table/`: Mesin parsing query URL, validasi filter/sort, dan paginasi murni tanpa dependensi Astro/Supabase.
  - `branding/themes.ts`: 5 palet warna tema WCAG AA, generator variabel CSS, dan sanitasi nama komplek dinamis.
- Application Layer (`src/application/`):
  - `tables/specs.ts`: Spesifikasi deklaratif (`TableQuerySpec`) untuk seluruh tabel berpaginasi (`houses`, `bills`, `residents`, `history`, `audit_logs`, `logistics`, dll.).
- Infrastructure Layer (`src/infrastructure/`):
  - `supabase/table-query.ts`: Adapter query PostgREST untuk tabel dinamis.
- Middleware, Sesi & Proxy Media (`src/middleware.ts`, `src/lib/auth.ts`, `src/lib/session-cache.ts`, `src/pages/api/media.ts`):
  - Fast-path anonim (tanpa cookie `sb-`) dan cookie konteks sesi bertanda tangan HMAC-SHA256 (`gvub_ctx`, TTL 60 detik) yang di-pre-warm saat login dan dipakai ulang untuk halaman GET, proxy media privat, serta badge notifikasi warga (`unpaidBillCount` pada menu Pembayaran dan `missingProfileCount` pada menu Data Keluarga).
  - Cache in-memory 15 detik untuk `disabled_menus`, penegakan rute Superadmin dan menu nonaktif pada halaman maupun API, serta skip query branding pada rute `/api/*`.
  - Streaming biner langsung (`blob.stream()`) dengan `Cache-Control: private` pada `/api/media`, `/api/documents/[id]`, dan `/api/payments/proof/[id]`.
- Komponen UI Bersama (`src/components/`):
  - `table/DataTableToolbar.astro`, `table/SortableTh.astro`, `table/PaginationNav.astro`: Standar tabel dinamis dengan sortir klik per kolom dan pilihan `10/20/30/50/100` baris (default `10`).
  - `ArrearsCarousel.astro`: Carousel tunggakan ringan CSS scroll-snap dengan prioritas kartu unit user login, pause otomatis via `IntersectionObserver` dan `visibilitychange`, scrollbar tersembunyi, serta dukungan `prefers-reduced-motion`.
  - Kontak Darurat Compact di Beranda (`src/pages/index.astro`): Baris ringkas dengan tombol Salin nomor ke clipboard dan ikon WhatsApp langsung berbasis `normalizeIndonesianPhone` (konversi otomatis awalan `0` menjadi `62`).
  - `CashflowChart.astro`: Grafik batang SVG 6 bulan yang selaras dengan variabel CSS 5 tema dinamis, 5 tingkat sumbu Y Rupiah, dan tooltip.
  - `WhatsAppReminderPanel.astro`: Antrean pengingat WA dengan template kustom dan anti-duplikat 24 jam.
  - `MediaPopupModal.astro`: Dialog modal native light-dismiss untuk gambar, video, nota, dan dokumen privat.
  - `ProfileCompletenessCard.astro`: Checklist kelengkapan data warga termasuk persetujuan Foto Kepala Keluarga.
- Skema Database (`supabase/migrations/`):
  - 25 file migrasi (`202612250001` hingga `202612260003`) mencakup seluruh 9 sprint, partisi bulanan `audit_logs` pada skema `app_private`, branding/tema, persetujuan foto KK, media privat, dan trigger hardening RLS.

## 4. Keamanan dan Konkurensi

Proteksi terverifikasi yang aktif di produksi:
1. Trigger `trg_guard_profiles_superadmin_changes` & `trg_guard_app_settings_disabled_menus` mencegah admin biasa menaikkan peran menjadi superadmin atau mengubah `disabled_menus` langsung via PostgREST.
2. Trigger `trg_guard_billing_items_resident_update` & `trg_guard_profiles_resident_update` melindungi nominal tagihan dan kolom sensitif profil warga.
3. Kebijakan INSERT `resident_documents` mewajibkan status awal `pending` dengan `verified_by` dan `verified_at` bernilai null.
4. Indeks unik parsial `idx_payments_one_active_per_bill` mencegah pengiriman bukti transfer ganda secara bersamaan.
5. Penonaktifan admin langsung memblokir sesi di Supabase Auth (`ban_duration`) dan menjalankan mutasi profil memakai JWT aktor agar `audit_logs` mencatat pelaku asli.
6. Seluruh media internal dipindah ke bucket privat (`private-media`) dan hanya disajikan melalui endpoint server terautentikasi.
7. Header keamanan baseline (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`), proteksi CSRF same-origin, dan sanitasi CSV anti formula-injection.

## 5. Status Kualitas Terverifikasi (State Saat Ini)

- Unit, Edge-Case & Stress Test (`npm run verify:major`): 14 file uji, 74/74 test Vitest lulus termasuk stress test sorting & pagination 10.000 baris (438 ms) dan 20.000 data warga (461 ms).
- Uji Beban 50 Pengguna Bersamaan (3 gelombang, 800 HTTP request): throughput 124,8 req/s, 720/720 (100%) perpindahan menu terautentikasi lulus dengan 0 error 5xx, median latensi antar menu 80–258 ms.
- Architecture & UI Quality Gate (`scripts/verify-major.mjs`): Lulus verifikasi batas Clean Architecture, target sentuh >=44px, dan penggunaan ulang tabel dinamis.
- Pemeriksaan Tipe & Build: `astro check` 0 error dan 0 warning pada 116 file; build produksi Vercel selesai bersih dengan aset JS klien 1,01 kB gzip.
- Live SSR & Hostile Route Smoke Test: 9/9 rute termasuk query tidak valid dan path traversal lulus tanpa HTTP 500.

## 6. Rencana Pengembangan Lanjutan (Sprint 10+)

1. Aktivasi Penagihan Meteran Air: Input angka meteran awal/akhir dan kalkulasi otomatis kubikasi air (`water_billing_mode`).
2. Agregasi Keuangan SQL (View/RPC): Memindahkan kalkulasi saldo berjalan dan seri grafik 6 bulan ke Postgres View/RPC agar akurat tanpa batas 3.000 baris.
3. Penguatan Autentikasi Skala Tinggi: Penyesuaian rate limit Supabase Auth atau login sisi klien untuk lonjakan >30 login pada detik yang sama, serta kode aktivasi satu kali pakai.
4. Penyempurnaan UX Mobile Admin: Drawer menu "Lainnya" untuk 11 menu navigasi bawah Admin pada layar 375px serta dialog konfirmasi pada seluruh aksi hapus destruktif.
5. Pengujian Otomatis End-to-End: Suite Playwright untuk alur login, unggah bukti, verifikasi admin, dan kesepakatan warga.
