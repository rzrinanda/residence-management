import type { ColumnSortSpec, SortDirection, TableQuerySpec } from '../../core/table';
import { CHANGE_CATEGORY_LABELS } from '../../lib/history';
import { AUDIT_TABLE_LABELS } from '../../lib/menu-config';

/* ============================================================================
 * 1. Master Unit Rumah (/admin/rumah)
 * ========================================================================== */

export const HOUSES_LEGACY_SORTS: Record<string, { sort: string; dir: SortDirection }> = {
  unit_asc: { sort: 'unit', dir: 'asc' },
  unit_desc: { sort: 'unit', dir: 'desc' },
  status_asc: { sort: 'status', dir: 'asc' },
  status_desc: { sort: 'status', dir: 'desc' },
};

export const HOUSES_TIE_BREAKER_DB = [
  { column: 'block_prefix', ascending: true },
  { column: 'block_num', ascending: true },
  { column: 'house_number', ascending: true },
] as const;

export function createHousesTableSpec(blockOptions: string[]): TableQuerySpec {
  const columns: ColumnSortSpec[] = [
    {
      key: 'unit',
      label: 'Unit Rumah',
      defaultDir: 'asc',
      dbColumns: [
        { column: 'block_prefix' },
        { column: 'block_num' },
        { column: 'house_number' },
      ],
    },
    {
      key: 'status',
      label: 'Status Tagihan',
      defaultDir: 'asc',
      dbColumns: [{ column: 'status' }],
    },
    {
      key: 'occupancy',
      label: 'Hunian',
      defaultDir: 'asc',
      dbColumns: [{ column: 'occupancy_type' }],
    },
    {
      key: 'head',
      label: 'Kepala Keluarga',
      defaultDir: 'asc',
      dbColumns: [{ column: 'head_of_household_id' }],
    },
  ];

  return {
    basePath: '/admin/rumah',
    defaultSort: 'unit',
    defaultDir: 'asc',
    columns,
    filters: [
      {
        name: 'q',
        label: 'Cari Nomor Rumah',
        type: 'search',
        placeholder: 'Contoh: D1 No 2 atau B No 11',
        colSpanClass: 'lg:col-span-3',
      },
      {
        name: 'status',
        label: 'Status Tagihan',
        type: 'select',
        defaultValue: 'all',
        colSpanClass: 'lg:col-span-2',
        options: [
          { value: 'all', label: 'Semua Status' },
          { value: 'active', label: 'Aktif (Masuk Tagihan)' },
          { value: 'inactive', label: 'Nonaktif (Rumah Kosong)' },
        ],
      },
      {
        name: 'block',
        label: 'Blok',
        type: 'select',
        defaultValue: '',
        colSpanClass: 'lg:col-span-2',
        options: [
          { value: '', label: 'Semua Blok' },
          ...blockOptions.map((b) => ({ value: b, label: `Blok ${b}` })),
        ],
      },
    ],
  };
}

/* ============================================================================
 * 2. Data Warga & Kelengkapan (/admin/warga)
 * ========================================================================== */

export interface WargaSortableItem {
  item: {
    display_label: string;
    profiles: { full_name: string } | null;
    house_users?: Array<{ user_id: string }>;
    resident_documents?: Array<{ verification_status: string }>;
  };
  completeness: { percentage: number };
}

export const WARGA_LEGACY_SORTS: Record<string, { sort: string; dir: SortDirection }> = {
  unit_asc: { sort: 'unit', dir: 'asc' },
  unit_desc: { sort: 'unit', dir: 'desc' },
  completeness_desc: { sort: 'completeness', dir: 'desc' },
  completeness_asc: { sort: 'completeness', dir: 'asc' },
  name_asc: { sort: 'name', dir: 'asc' },
};

export function createWargaTableSpec(): TableQuerySpec<WargaSortableItem> {
  const columns: ColumnSortSpec<WargaSortableItem>[] = [
    {
      key: 'unit',
      label: 'Unit & Hunian',
      defaultDir: 'asc',
      valueType: 'natural',
      getValue: (r) => r.item.display_label,
    },
    {
      key: 'name',
      label: 'Kepala Keluarga',
      defaultDir: 'asc',
      valueType: 'natural',
      getValue: (r) => r.item.profiles?.full_name ?? '',
    },
    {
      key: 'completeness',
      label: 'Kelengkapan Data',
      defaultDir: 'desc',
      valueType: 'number',
      getValue: (r) => r.completeness.percentage,
    },
    {
      key: 'documents',
      label: 'Dokumen KTP & KK',
      defaultDir: 'desc',
      valueType: 'number',
      getValue: (r) =>
        (r.item.resident_documents ?? []).filter((d) => d.verification_status === 'verified')
          .length,
    },
    {
      key: 'accounts',
      label: 'Akses Akun',
      defaultDir: 'desc',
      valueType: 'number',
      getValue: (r) => Math.max(1, (r.item.house_users ?? []).length),
    },
  ];

  return {
    basePath: '/admin/warga',
    defaultSort: 'unit',
    defaultDir: 'asc',
    columns,
    filters: [
      {
        name: 'q',
        label: 'Cari Unit atau Nama KK',
        type: 'search',
        placeholder: 'Contoh: D1 No 2 atau Budi',
        colSpanClass: 'lg:col-span-5',
      },
      {
        name: 'kelengkapan',
        label: 'Kelengkapan',
        type: 'select',
        defaultValue: 'all',
        colSpanClass: 'lg:col-span-2',
        options: [
          { value: 'all', label: 'Semua Status' },
          { value: 'incomplete', label: 'Belum Lengkap' },
          { value: 'complete', label: 'Lengkap 100%' },
        ],
      },
    ],
  };
}

/* ============================================================================
 * 3. Tagihan Bulanan (/admin/tagihan)
 * ========================================================================== */

export interface BillSortableItem {
  air_amount?: number;
  total_amount: number;
  status: string;
  houses: { display_label: string } | null;
  payments?: Array<{ status: string; receipt_number: string | null }>;
}

const BILL_STATUS_ORDER: Record<string, number> = {
  unpaid: 1,
  rejected: 2,
  pending_verification: 3,
  paid: 4,
};

export const BILLS_LEGACY_SORTS: Record<string, { sort: string; dir: SortDirection }> = {
  unit_asc: { sort: 'unit', dir: 'asc' },
  unit_desc: { sort: 'unit', dir: 'desc' },
  total_desc: { sort: 'total', dir: 'desc' },
  total_asc: { sort: 'total', dir: 'asc' },
  status_asc: { sort: 'status', dir: 'asc' },
};

export function createBillsTableSpec(
  month: number,
  year: number,
  monthNames: readonly string[],
): TableQuerySpec<BillSortableItem> {
  const columns: ColumnSortSpec<BillSortableItem>[] = [
    {
      key: 'unit',
      label: 'Unit',
      defaultDir: 'asc',
      valueType: 'natural',
      getValue: (b) => b.houses?.display_label ?? '',
    },
    {
      key: 'air',
      label: 'Rincian',
      defaultDir: 'desc',
      valueType: 'number',
      getValue: (b) => b.air_amount,
    },
    {
      key: 'total',
      label: 'Total',
      defaultDir: 'desc',
      valueType: 'number',
      getValue: (b) => b.total_amount,
    },
    {
      key: 'status',
      label: 'Status',
      defaultDir: 'asc',
      valueType: 'number',
      getValue: (b) => BILL_STATUS_ORDER[b.status] ?? 99,
    },
    {
      key: 'receipt',
      label: 'Kuitansi',
      defaultDir: 'desc',
      valueType: 'natural',
      getValue: (b) =>
        (b.payments ?? []).find((p) => p.status === 'confirmed')?.receipt_number ?? '',
    },
  ];

  return {
    basePath: '/admin/tagihan',
    anchor: 'period-bills-heading',
    defaultSort: 'unit',
    defaultDir: 'asc',
    fixedParams: {
      month: String(month),
      year: String(year),
    },
    columns,
    filters: [
      {
        name: 'month',
        label: 'Bulan',
        type: 'select',
        defaultValue: String(month),
        colSpanClass: 'lg:col-span-2',
        options: monthNames.map((m, idx) => ({ value: String(idx + 1), label: m })),
      },
      {
        name: 'year',
        label: 'Tahun',
        type: 'number',
        defaultValue: String(year),
        colSpanClass: 'lg:col-span-2',
      },
      {
        name: 'status',
        label: 'Status Tagihan',
        type: 'select',
        defaultValue: 'all',
        colSpanClass: 'lg:col-span-3',
        options: [
          { value: 'all', label: 'Semua Status' },
          { value: 'unpaid', label: 'Belum Bayar' },
          { value: 'pending_verification', label: 'Menunggu Verifikasi' },
          { value: 'paid', label: 'Lunas' },
          { value: 'rejected', label: 'Ditolak' },
        ],
      },
    ],
  };
}

/* ============================================================================
 * 4. Audit Log Sistem (/admin/audit-log)
 * ========================================================================== */

export const AUDIT_LEGACY_SORTS: Record<string, { sort: string; dir: SortDirection }> = {
  newest: { sort: 'occurred_at', dir: 'desc' },
  oldest: { sort: 'occurred_at', dir: 'asc' },
  table_asc: { sort: 'table_name', dir: 'asc' },
  actor_asc: { sort: 'actor_name', dir: 'asc' },
};

export const AUDIT_TIE_BREAKER_DB = [{ column: 'occurred_at', ascending: false }] as const;

export function createAuditLogTableSpec(): TableQuerySpec {
  const columns: ColumnSortSpec[] = [
    {
      key: 'occurred_at',
      label: 'Waktu (WIB + ms)',
      defaultDir: 'desc',
      dbColumns: [{ column: 'occurred_at' }],
    },
    {
      key: 'operation',
      label: 'Aksi',
      defaultDir: 'asc',
      dbColumns: [{ column: 'operation' }],
    },
    {
      key: 'table_name',
      label: 'Tabel',
      defaultDir: 'asc',
      dbColumns: [{ column: 'table_name' }],
    },
    {
      key: 'actor_name',
      label: 'Pelaku',
      defaultDir: 'asc',
      dbColumns: [{ column: 'actor_name' }],
    },
  ];

  return {
    basePath: '/admin/audit-log',
    defaultSort: 'occurred_at',
    defaultDir: 'desc',
    columns,
    filters: [
      {
        name: 'table',
        label: 'Tabel Data',
        type: 'select',
        defaultValue: 'all',
        colSpanClass: 'lg:col-span-2',
        options: [
          { value: 'all', label: 'Semua Tabel' },
          ...Object.entries(AUDIT_TABLE_LABELS).map(([k, label]) => ({ value: k, label })),
        ],
      },
      {
        name: 'op',
        label: 'Aksi',
        type: 'select',
        defaultValue: 'all',
        colSpanClass: 'lg:col-span-2',
        options: [
          { value: 'all', label: 'Semua Aksi' },
          { value: 'INSERT', label: 'Tambah (INSERT)' },
          { value: 'UPDATE', label: 'Ubah (UPDATE)' },
          { value: 'DELETE', label: 'Hapus (DELETE)' },
        ],
      },
      {
        name: 'q',
        label: 'Nama Pengguna',
        type: 'search',
        placeholder: 'Cari aktor...',
        colSpanClass: 'lg:col-span-3',
      },
    ],
  };
}

/* ============================================================================
 * 5. Riwayat Perubahan Data (/admin/riwayat & /riwayat)
 * ========================================================================== */

export const HISTORY_LEGACY_SORTS: Record<string, { sort: string; dir: SortDirection }> = {
  newest: { sort: 'created_at', dir: 'desc' },
  oldest: { sort: 'created_at', dir: 'asc' },
  category_asc: { sort: 'category', dir: 'asc' },
  category_desc: { sort: 'category', dir: 'desc' },
};

export const HISTORY_TIE_BREAKER_DB = [{ column: 'created_at', ascending: false }] as const;

export function createAdminHistoryTableSpec(
  houseOptions: Array<{ id: string; display_label: string }>,
): TableQuerySpec {
  const columns: ColumnSortSpec[] = [
    {
      key: 'created_at',
      label: 'Waktu',
      defaultDir: 'desc',
      dbColumns: [{ column: 'created_at' }],
    },
    {
      key: 'category',
      label: 'Kategori',
      defaultDir: 'asc',
      dbColumns: [{ column: 'category' }],
    },
    {
      key: 'summary',
      label: 'Ringkasan Perubahan',
      defaultDir: 'asc',
      dbColumns: [{ column: 'summary' }],
    },
    {
      key: 'is_read_by_admin',
      label: 'Notifikasi',
      defaultDir: 'asc',
      dbColumns: [{ column: 'is_read_by_admin' }],
    },
  ];

  return {
    basePath: '/admin/riwayat',
    defaultSort: 'created_at',
    defaultDir: 'desc',
    pageSizeParam: 'limit',
    columns,
    filters: [
      {
        name: 'q',
        label: 'Cari Keterangan',
        type: 'search',
        placeholder: 'Contoh: KTP, kontrak',
        colSpanClass: 'lg:col-span-3',
      },
      {
        name: 'read',
        label: 'Status Notif',
        type: 'select',
        defaultValue: 'all',
        colSpanClass: 'lg:col-span-2',
        options: [
          { value: 'all', label: 'Semua' },
          { value: 'unread', label: 'Belum Dibaca' },
          { value: 'read', label: 'Sudah Dibaca' },
        ],
      },
      {
        name: 'category',
        label: 'Kategori',
        type: 'select',
        defaultValue: 'all',
        colSpanClass: 'lg:col-span-2',
        options: [
          { value: 'all', label: 'Semua' },
          ...Object.entries(CHANGE_CATEGORY_LABELS).map(([k, label]) => ({ value: k, label })),
        ],
      },
      {
        name: 'house',
        label: 'Unit Rumah',
        type: 'select',
        defaultValue: '',
        colSpanClass: 'lg:col-span-2',
        options: [
          { value: '', label: 'Semua Unit' },
          ...houseOptions.map((h) => ({ value: h.id, label: h.display_label })),
        ],
      },
    ],
  };
}

export function createUserHistoryTableSpec(): TableQuerySpec {
  const columns: ColumnSortSpec[] = [
    {
      key: 'created_at',
      label: 'Waktu',
      defaultDir: 'desc',
      dbColumns: [{ column: 'created_at' }],
    },
    {
      key: 'category',
      label: 'Kategori',
      defaultDir: 'asc',
      dbColumns: [{ column: 'category' }],
    },
    {
      key: 'summary',
      label: 'Ringkasan Perubahan',
      defaultDir: 'asc',
      dbColumns: [{ column: 'summary' }],
    },
    {
      key: 'is_read_by_admin',
      label: 'Status Admin',
      defaultDir: 'asc',
      dbColumns: [{ column: 'is_read_by_admin' }],
    },
  ];

  return {
    basePath: '/riwayat',
    defaultSort: 'created_at',
    defaultDir: 'desc',
    pageSizeParam: 'limit',
    columns,
    filters: [
      {
        name: 'q',
        label: 'Cari Keterangan',
        type: 'search',
        placeholder: 'Contoh: KTP, kontrak, penghuni',
        colSpanClass: 'lg:col-span-4',
      },
      {
        name: 'category',
        label: 'Kategori',
        type: 'select',
        defaultValue: 'all',
        colSpanClass: 'lg:col-span-3',
        options: [
          { value: 'all', label: 'Semua' },
          ...Object.entries(CHANGE_CATEGORY_LABELS).map(([k, label]) => ({ value: k, label })),
        ],
      },
    ],
  };
}
