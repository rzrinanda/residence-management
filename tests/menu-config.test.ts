import { describe, expect, it } from 'vitest';
import { isAdminRole, isSuperAdminRole } from '../src/lib/auth';
import {
  formatAuditTimestampMs,
  getDefaultAdminPath,
  isPathDisabledForRole,
  sanitizeDisabledMenus,
} from '../src/lib/menu-config';

describe('Superadmin roles, menu enable/disable config, and millisecond audit timestamps', () => {
  it('distinguishes user, admin, and superadmin roles accurately', () => {
    expect(isAdminRole('superadmin')).toBe(true);
    expect(isAdminRole('admin')).toBe(true);
    expect(isAdminRole('user')).toBe(false);
    expect(isSuperAdminRole('superadmin')).toBe(true);
    expect(isSuperAdminRole('admin')).toBe(false);
    expect(isSuperAdminRole('user')).toBe(false);
  });

  it('sanitizes disabled menu keys and protects superadmin control routes', () => {
    expect(sanitizeDisabledMenus(['logistik', 'kas', 'logistik', 'unknown_key', 123])).toEqual([
      'logistik',
      'kas',
    ]);
    expect(sanitizeDisabledMenus(null)).toEqual([]);

    const disabled = ['logistik', 'admin_keuangan'];
    expect(isPathDisabledForRole('/logistik', 'user', disabled)).toBe(true);
    expect(isPathDisabledForRole('/pembayaran', 'user', disabled)).toBe(false);
    expect(isPathDisabledForRole('/admin/keuangan', 'admin', disabled)).toBe(true);
    expect(isPathDisabledForRole('/api/logistics/request', 'user', disabled)).toBe(true);
    expect(isPathDisabledForRole('/api/admin/expenses', 'admin', disabled)).toBe(true);
    expect(isPathDisabledForRole('/api/payments/submit', 'user', disabled)).toBe(false);
    expect(isPathDisabledForRole('/admin/menu-config', 'superadmin', disabled)).toBe(false);
    expect(isPathDisabledForRole('/admin/audit-log', 'superadmin', disabled)).toBe(false);

    expect(getDefaultAdminPath('admin', [])).toBe('/admin/rumah');
    expect(getDefaultAdminPath('admin', ['admin_rumah'])).toBe('/admin/keuangan');
    expect(getDefaultAdminPath('superadmin', [
      'admin_keuangan',
      'admin_tagihan',
      'admin_rumah',
      'admin_pendaftaran',
      'admin_warga',
      'admin_riwayat',
      'admin_berita',
      'admin_kesepakatan',
      'admin_logistik',
      'admin_pengurus',
    ])).toBe('/admin/menu-config');
  });

  it('formats audit log timestamps in WIB with exact 3-digit millisecond precision', () => {
    expect(formatAuditTimestampMs('2026-12-25T01:06:41.045Z')).toBe('2026-12-25 08:06:41.045 WIB');
    expect(formatAuditTimestampMs('2026-12-25T01:06:41.900Z')).toBe('2026-12-25 08:06:41.900 WIB');
    expect(formatAuditTimestampMs(null)).toBe('-');
  });
});
