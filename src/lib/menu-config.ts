export interface ToggleableMenuDef {
  key: string;
  href: string;
  label: string;
  group: 'user' | 'admin';
  description: string;
}

export const TOGGLEABLE_MENUS: ToggleableMenuDef[] = [
  // Menu Warga
  {
    key: 'pembayaran',
    href: '/pembayaran',
    label: 'Pembayaran Iuran',
    group: 'user',
    description: 'Lihat tagihan bulanan, salin rekening, dan unggah bukti transfer.',
  },
  {
    key: 'kas',
    href: '/kas',
    label: 'Kas Komplek',
    group: 'user',
    description: 'Ringkasan kas transparan, grafik 6 bulan, dan rincian pengeluaran.',
  },
  {
    key: 'kesepakatan',
    href: '/kesepakatan',
    label: 'Kesepakatan Warga',
    group: 'user',
    description: 'Voting persetujuan usulan pengurus (Setuju atau Tolak).',
  },
  {
    key: 'logistik',
    href: '/logistik',
    label: 'Logistik Komplek',
    group: 'user',
    description: 'Katalog inventaris bersama dan pengajuan peminjaman barang.',
  },
  {
    key: 'profil',
    href: '/profil',
    label: 'Data Keluarga',
    group: 'user',
    description: 'Profil Kepala Keluarga, anggota rumah, status hunian, dan dokumen KTP/KK.',
  },
  {
    key: 'riwayat',
    href: '/riwayat',
    label: 'Riwayat Data',
    group: 'user',
    description: 'Riwayat perubahan data unit rumah warga.',
  },
  // Menu Admin
  {
    key: 'admin_keuangan',
    href: '/admin/keuangan',
    label: 'Admin: Keuangan',
    group: 'admin',
    description: 'Dashboard arus kas, pengeluaran bulanan, dan pengingat WA.',
  },
  {
    key: 'admin_tagihan',
    href: '/admin/tagihan',
    label: 'Admin: Tagihan & Bayar',
    group: 'admin',
    description: 'Generator tagihan bulanan, verifikasi transfer, dan antrean WA.',
  },
  {
    key: 'admin_rumah',
    href: '/admin/rumah',
    label: 'Admin: Master Rumah',
    group: 'admin',
    description: 'Master 240 unit rumah, impor CSV, dan status aktif/nonaktif.',
  },
  {
    key: 'admin_pendaftaran',
    href: '/admin/pendaftaran',
    label: 'Admin: Persetujuan',
    group: 'admin',
    description: 'Persetujuan pendaftaran warga baru dan pengajuan rumah kosong.',
  },
  {
    key: 'admin_warga',
    href: '/admin/warga',
    label: 'Admin: Data Warga',
    group: 'admin',
    description: 'Kelengkapan data warga, verifikasi KTP/KK, dan reset password.',
  },
  {
    key: 'admin_riwayat',
    href: '/admin/riwayat',
    label: 'Admin: Riwayat & Notif',
    group: 'admin',
    description: 'Notifikasi perubahan data seluruh warga.',
  },
  {
    key: 'admin_berita',
    href: '/admin/berita',
    label: 'Admin: Berita & Darurat',
    group: 'admin',
    description: 'Pengumuman komplek dengan foto/video dan kontak darurat.',
  },
  {
    key: 'admin_kesepakatan',
    href: '/admin/kesepakatan',
    label: 'Admin: Kesepakatan',
    group: 'admin',
    description: 'Pembuatan dan pemantauan voting kesepakatan warga.',
  },
  {
    key: 'admin_logistik',
    href: '/admin/logistik',
    label: 'Admin: Logistik',
    group: 'admin',
    description: 'Katalog inventaris komplek dan persetujuan peminjaman.',
  },
  {
    key: 'admin_pengurus',
    href: '/admin/pengurus',
    label: 'Admin: Kepengurusan',
    group: 'admin',
    description: 'Visi misi, struktur pengurus, dan pengelolaan akun admin.',
  },
];

const VALID_MENU_KEYS = new Set(TOGGLEABLE_MENUS.map((m) => m.key));

export function sanitizeDisabledMenus(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_MENU_KEYS.has(item) && !seen.has(item)) {
      seen.add(item);
      clean.push(item);
    }
  }
  return clean;
}

const API_PREFIX_TO_MENU_KEY: Array<[string, string]> = [
  ['/api/payments', 'pembayaran'],
  ['/api/tasks', 'kesepakatan'],
  ['/api/logistics', 'logistik'],
  ['/api/profile', 'profil'],
  ['/api/household-members', 'profil'],
  ['/api/house-occupancy', 'profil'],
  ['/api/documents', 'profil'],
  ['/api/admin/expenses', 'admin_keuangan'],
  ['/api/admin/export-keuangan', 'admin_keuangan'],
  ['/api/admin/billing-reminders', 'admin_tagihan'],
  ['/api/admin/billing', 'admin_tagihan'],
  ['/api/admin/payments', 'admin_tagihan'],
  ['/api/admin/bank-accounts', 'admin_tagihan'],
  ['/api/admin/houses', 'admin_rumah'],
  ['/api/admin/registrations', 'admin_pendaftaran'],
  ['/api/admin/house-status-requests', 'admin_pendaftaran'],
  ['/api/admin/documents', 'admin_warga'],
  ['/api/admin/export-warga', 'admin_warga'],
  ['/api/admin/reset-user-password', 'admin_warga'],
  ['/api/admin/notifications', 'admin_riwayat'],
  ['/api/admin/announcements', 'admin_berita'],
  ['/api/admin/emergency-contacts', 'admin_berita'],
  ['/api/admin/tasks', 'admin_kesepakatan'],
  ['/api/admin/logistics', 'admin_logistik'],
  ['/api/admin/committee', 'admin_pengurus'],
  ['/api/admin/admins', 'admin_pengurus'],
];

export function findMenuKeyForPath(pathname: string): string | null {
  for (const item of TOGGLEABLE_MENUS) {
    if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      return item.key;
    }
  }
  for (const [prefix, key] of API_PREFIX_TO_MENU_KEY) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return key;
    }
  }
  return null;
}

export function getDefaultAdminPath(
  role: string | null | undefined,
  disabledMenus: string[],
): string {
  if (!disabledMenus.includes('admin_rumah')) return '/admin/rumah';
  const firstEnabled = TOGGLEABLE_MENUS.find(
    (m) => m.group === 'admin' && !disabledMenus.includes(m.key),
  );
  if (firstEnabled) return firstEnabled.href;
  if (role === 'superadmin') return '/admin/menu-config';
  return '/';
}

export function isPathDisabledForRole(
  pathname: string,
  role: string | null | undefined,
  disabledMenus: string[],
): boolean {
  if (!role || disabledMenus.length === 0) return false;
  // Superadmin can never be locked out of menu management or audit log
  if (
    role === 'superadmin' &&
    (pathname.startsWith('/admin/menu-config') || pathname.startsWith('/admin/audit-log'))
  ) {
    return false;
  }
  const key = findMenuKeyForPath(pathname);
  if (!key) return false;
  return disabledMenus.includes(key);
}

export const AUDIT_OP_LABELS: Record<string, string> = {
  INSERT: 'Tambah',
  UPDATE: 'Ubah',
  DELETE: 'Hapus',
};

export const AUDIT_TABLE_LABELS: Record<string, string> = {
  app_settings: 'Pengaturan Sistem',
  houses: 'Master Rumah',
  profiles: 'Profil & Akun',
  house_users: 'Anggota Login Rumah',
  registration_requests: 'Pendaftaran Warga',
  house_status_requests: 'Pengajuan Status Rumah',
  household_members: 'Penghuni Rumah',
  resident_documents: 'Dokumen KTP/KK',
  announcements: 'Berita & Pengumuman',
  committee_profile: 'Profil Kepengurusan',
  committee_members: 'Struktur Pengurus',
  bank_accounts: 'Rekening Pembayaran',
  billing_items: 'Tagihan Bulanan',
  payments: 'Pembayaran & Verifikasi',
  billing_reminders: 'Pengingat WhatsApp',
  expenses: 'Pengeluaran Kas',
  tasks: 'Kesepakatan Warga',
  task_responses: 'Suara Kesepakatan',
  logistics_items: 'Inventaris Logistik',
  logistics_loans: 'Peminjaman Logistik',
};

const WIB_MS_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

/**
 * Formats an audit log timestamp in WIB with exact millisecond precision:
 * e.g. "2026-12-25 08:06:41.123 WIB"
 */
export function formatAuditTimestampMs(iso: string | null | undefined): string {
  if (!iso) return '-';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;

  const parts = WIB_MS_PARTS.formatToParts(parsed);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  const hh = get('hour') === '24' ? '00' : get('hour');
  const ms = String(parsed.getMilliseconds()).padStart(3, '0');
  return `${get('year')}-${get('month')}-${get('day')} ${hh}:${get('minute')}:${get('second')}.${ms} WIB`;
}
