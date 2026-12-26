# Arsitektur Aplikasi GVUB LCS Residence Management

Dokumen ini menjelaskan struktur Clean Architecture, penerapan prinsip SOLID, dan standar engineering yang digunakan pada aplikasi Perumahan GVUB LCS.

## 1. Struktur Lapisan (Clean Architecture)

Dependensi selalu mengarah ke dalam (dari Presentation dan Infrastructure menuju Core Domain). Lapisan Core tidak boleh mengimpor Astro, Supabase, atau detail framework apa pun.

```
src/
├── core/                         # Domain Layer (Pure TypeScript, zero framework/DB imports)
│   └── table/
│       ├── types.ts              # Kontrak generik: ColumnSortSpec, FilterFieldSpec, TableQuerySpec, PaginatedResult
│       ├── engine.ts             # Parser URL, URL builder, column-sort toggle, generic sorter, paginator
│       └── index.ts              # Barrel export resmi Core Table Engine
│
├── application/                  # Application / Use-Case Layer (Declarative specs per fitur)
│   └── tables/
│       └── specs.ts              # Konfigurasi kolom, filter, dan legacy mapping untuk 6 halaman tabel
│
├── infrastructure/               # Infrastructure Layer (External adapters: Supabase, Storage)
│   └── supabase/
│       └── table-query.ts        # Adapter penerjemah ColumnSortSpec -> PostgREST .order() & tie-breaker
│
├── components/                   # Presentation Layer (Reusable UI components)
│   └── table/
│       ├── DataTableToolbar.astro  # Toolbar filter + sortir kolom + arah + jumlah baris (10/20/30/50/100)
│       ├── SortableTh.astro        # Header kolom klik-untuk-sortir (aria-sort, toggle asc/desc, >= 44px)
│       └── PaginationNav.astro     # Navigasi halaman reusable (Sebelumnya / Halaman X dari Y / Berikutnya)
│
├── lib/                          # Domain Helpers & Backward-Compatible Facades
│   ├── pagination.ts             # Facade yang mendelegasikan ke src/core/table
│   ├── billing.ts, domain.ts, finance.ts, history.ts, branding.ts, menu-config.ts, ...
│
└── pages/                        # Astro SSR Routes & API Endpoints (Thin Controllers / Views)
```

## 2. Penerapan Prinsip SOLID

- **Single Responsibility Principle (SRP)**: Parsing query URL, penyortiran data, penerjemahan query Supabase, konfigurasi spesifikasi tabel per fitur, dan rendering UI dipisah ke modul masing-masing.
- **Open/Closed Principle (OCP)**: Menambahkan kolom sortir baru atau halaman berpaginasi baru cukup dengan menambahkan `ColumnSortSpec` / `TableQuerySpec` deklaratif di `src/application/tables/specs.ts`, tanpa mengubah `engine.ts`, `table-query.ts`, `SortableTh.astro`, `DataTableToolbar.astro`, atau `PaginationNav.astro`.
- **Liskov Substitution Principle (LSP)**: Semua implementasi `TableQuerySpec<T>` dan `ColumnSortSpec<T>` dapat langsung dipakai secara konsisten oleh komponen UI dan engine tanpa pengecualian khusus.
- **Interface Segregation Principle (ISP)**: `applySupabaseColumnSort` hanya bergantung pada interface minimal `OrderableQuery` (`.order()`), bukan keseluruhan `SupabaseClient`, sehingga mudah diuji unit test tanpa koneksi database.
- **Dependency Inversion Principle (DIP)**: Komponen UI (`DataTableToolbar`, `SortableTh`, `PaginationNav`) dan spesifikasi aplikasi hanya bergantung pada abstraksi di `src/core/table/types.ts`, bukan pada implementasi database atau halaman tertentu.

## 3. Prinsip Engineering

- **DRY (Don't Repeat Yourself)**: Seluruh 6 halaman berpaginasi (`/admin/rumah`, `/admin/warga`, `/admin/tagihan`, `/admin/audit-log`, `/admin/riwayat`, `/riwayat`) berbagi satu engine dan tiga komponen tabel yang sama.
- **Immutability & Pure Functions**: `sortItemsByColumn`, `paginateItems`, `parseTableQuery`, dan `buildTableHref` bersifat murni dan tidak memutasi array input.
- **Performance by Default**: Penyortiran natural memakai satu instance `Intl.Collator('id', { numeric: true, sensitivity: 'base' })` di level modul, sehingga mampu menyortir 10.000 baris di seluruh kolom dalam kisaran ratusan milidetik.
- **Graceful Degradation & Backward Compatibility**: Parameter URL lama seperti `sort=unit_desc`, `sort=newest`, atau `limit=20` tetap dipetakan otomatis ke format standar baru (`sort=<kolom>&dir=asc|desc`).
- **Accessibility & Mobile First**: Setiap header kolom sortir memakai `aria-sort`, fokus keyboard jelas, dan tinggi target sentuh minimal 44px; pada layar HP 6,1 inci di mana header tabel ditumpuk sebagai kartu, kontrol sortir kolom dan arah tetap tersedia di `DataTableToolbar`.
