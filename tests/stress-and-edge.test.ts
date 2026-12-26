import { describe, expect, it } from 'vitest';
import {
  ALLOWED_PAGE_SIZES,
  buildPaginationMeta,
  buildTableHref,
  compareNatural,
  getNextColumnSort,
  paginateItems,
  parsePageNumber,
  parsePageSize,
  parseSortDirection,
  parseTableQuery,
  sortItemsByColumn,
  type ColumnSortSpec,
} from '../src/core/table';
import { applySupabaseColumnSort } from '../src/infrastructure/supabase/table-query';
import {
  AUDIT_LEGACY_SORTS,
  AUDIT_TIE_BREAKER_DB,
  BILLS_LEGACY_SORTS,
  HISTORY_LEGACY_SORTS,
  HISTORY_TIE_BREAKER_DB,
  HOUSES_LEGACY_SORTS,
  HOUSES_TIE_BREAKER_DB,
  WARGA_LEGACY_SORTS,
  createAdminHistoryTableSpec,
  createAuditLogTableSpec,
  createBillsTableSpec,
  createHousesTableSpec,
  createUserHistoryTableSpec,
  createWargaTableSpec,
} from '../src/application/tables/specs';
import { formatRupiah } from '../src/lib/billing';
import { parseHouseCode, sanitizeCsvCell } from '../src/lib/domain';
import { evaluateProfileCompleteness } from '../src/lib/profile-completeness';

describe('Edge-Case Tests: Boundary, Null, Malformed & Hostile Inputs', () => {
  it('normalizes extreme, negative, NaN, Infinity, and decimal page/size inputs safely', () => {
    expect(parsePageNumber(null)).toBe(1);
    expect(parsePageNumber(undefined)).toBe(1);
    expect(parsePageNumber('')).toBe(1);
    expect(parsePageNumber('0')).toBe(1);
    expect(parsePageNumber('-9999')).toBe(1);
    expect(parsePageNumber('NaN')).toBe(1);
    expect(parsePageNumber('Infinity')).toBe(1);
    expect(parsePageNumber('3.9')).toBe(3);

    for (const badSize of [null, undefined, '', '0', '-10', '15', '999', '100000', 'abc']) {
      expect(parsePageSize(badSize)).toBe(10);
    }
    for (const okSize of ALLOWED_PAGE_SIZES) {
      expect(parsePageSize(String(okSize))).toBe(okSize);
    }

    expect(parseSortDirection(null, 'desc')).toBe('desc');
    expect(parseSortDirection('ASC')).toBe('asc');
    expect(parseSortDirection('  DeSc  ')).toBe('desc');
    expect(parseSortDirection('invalid', 'asc')).toBe('asc');
  });

  it('clamps pagination metadata safely for empty sets, negative totals, and overflow pages', () => {
    expect(buildPaginationMeta(0, 1, 10)).toEqual({
      page: 1,
      pageSize: 10,
      totalItems: 0,
      totalPages: 1,
      hasPrev: false,
      hasNext: false,
    });
    expect(buildPaginationMeta(-50, -3, 999)).toEqual({
      page: 1,
      pageSize: 10,
      totalItems: 0,
      totalPages: 1,
      hasPrev: false,
      hasNext: false,
    });
    expect(buildPaginationMeta(25, 99999, 10)).toEqual({
      page: 3,
      pageSize: 10,
      totalItems: 25,
      totalPages: 3,
      hasPrev: true,
      hasNext: false,
    });
    expect(paginateItems([], Number.NaN, 20)).toEqual({
      items: [],
      page: 1,
      pageSize: 20,
      totalItems: 0,
      totalPages: 1,
      hasPrev: false,
      hasNext: false,
    });
  });

  it('handles null, undefined, NaN, malformed dates, and boolean values in generic column sorter', () => {
    interface WeirdRow {
      id: number;
      label: string | null | undefined;
      amount: number;
      created: string | null;
      active: boolean;
    }

    const columns: ColumnSortSpec<WeirdRow>[] = [
      { key: 'label', label: 'Label', valueType: 'natural', getValue: (r) => r.label },
      { key: 'amount', label: 'Amount', valueType: 'number', getValue: (r) => r.amount },
      { key: 'created', label: 'Created', valueType: 'date', getValue: (r) => r.created },
      { key: 'active', label: 'Active', valueType: 'boolean', getValue: (r) => r.active },
    ];

    const rows: WeirdRow[] = [
      { id: 1, label: null, amount: Number.NaN, created: 'not-a-date', active: true },
      { id: 2, label: 'D1 No 10', amount: 50000, created: '2026-12-25T10:00:00Z', active: false },
      { id: 3, label: undefined, amount: Number.POSITIVE_INFINITY, created: null, active: true },
      { id: 4, label: 'D1 No 2', amount: -100, created: '2026-01-01T00:00:00Z', active: false },
    ];

    expect(() => sortItemsByColumn(rows, 'label', 'asc', columns)).not.toThrow();
    expect(() => sortItemsByColumn(rows, 'amount', 'desc', columns)).not.toThrow();
    expect(() => sortItemsByColumn(rows, 'created', 'desc', columns)).not.toThrow();
    expect(() => sortItemsByColumn(rows, 'active', 'asc', columns)).not.toThrow();
    expect(() => sortItemsByColumn(rows, 'unknown_column', 'asc', columns)).not.toThrow();

    const byLabel = sortItemsByColumn(rows, 'label', 'asc', columns);
    expect(byLabel.slice(2).map((r) => r.label)).toEqual(['D1 No 2', 'D1 No 10']);

    const byDateDesc = sortItemsByColumn(rows, 'created', 'desc', columns);
    expect(byDateDesc[0].id).toBe(2);
    expect(byDateDesc[1].id).toBe(4);
  });

  it('sanitizes oversized search strings and rejects XSS/SQLi select filter injections across all 6 specs', () => {
    const specs = [
      { spec: createHousesTableSpec(['B', 'D1']), legacy: HOUSES_LEGACY_SORTS },
      { spec: createWargaTableSpec(), legacy: WARGA_LEGACY_SORTS },
      { spec: createBillsTableSpec(12, 2026, ['Des']), legacy: BILLS_LEGACY_SORTS },
      { spec: createAuditLogTableSpec(), legacy: AUDIT_LEGACY_SORTS },
      { spec: createAdminHistoryTableSpec([{ id: 'h1', display_label: 'D1 No 2' }]), legacy: HISTORY_LEGACY_SORTS },
      { spec: createUserHistoryTableSpec(), legacy: HISTORY_LEGACY_SORTS },
    ];

    const longPayload = `${'<script>alert(1)</script>'.repeat(20)}`;

    for (const { spec, legacy } of specs) {
      const hostileParams = new URLSearchParams({
        q: longPayload,
        status: "'; DROP TABLE houses; --",
        block: '<img src=x onerror=alert(1)>',
        table: 'pg_shadow',
        op: 'TRUNCATE',
        category: 'admin_override',
        read: 'all_secrets',
        kelengkapan: 'bypass',
        sort: '1; SELECT * FROM profiles',
        dir: 'upwards',
        page: '-1',
        per_page: '9999',
        limit: '9999',
      });

      const state = parseTableQuery(hostileParams, spec, legacy);
      expect(state.page).toBe(1);
      expect(state.pageSize).toBe(10);
      expect(state.sort).toBe(spec.defaultSort);
      if ('q' in state.filters) {
        expect(state.filters.q.length).toBeLessThanOrEqual(100);
      }

      // Every column in every spec can toggle cleanly and produce a valid URL
      for (const col of spec.columns) {
        const next1 = getNextColumnSort(spec, state, col.key);
        const href1 = buildTableHref(spec, state, { sort: next1.sort, dir: next1.dir, page: 1 });
        expect(href1.startsWith(spec.basePath)).toBe(true);
      }
    }
  });

  it('guards CSV formula injection and parses Indonesian house numbering edge formats', () => {
    expect(sanitizeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
    expect(sanitizeCsvCell('+1+1').startsWith("'")).toBe(true);
    expect(sanitizeCsvCell('-100').startsWith("'")).toBe(true);
    expect(sanitizeCsvCell('@SUM(A1:A2)').startsWith("'")).toBe(true);

    expect(parseHouseCode('  d1   no.  02 ')).toMatchObject({
      block: 'D1',
      houseNumber: 2,
      displayLabel: 'D1 No 2',
    });
    expect(parseHouseCode('B No 11')).toMatchObject({
      block: 'B',
      houseNumber: 11,
      displayLabel: 'B No 11',
    });
    expect(compareNatural('D1 No 2', 'D1 No 11')).toBeLessThan(0);
    expect(compareNatural(null, 'A')).toBeLessThan(0);
  });

  it('validates Supabase adapter across all DB-backed table specs without duplicate order clauses', () => {
    const cases = [
      { spec: createHousesTableSpec([]), tie: HOUSES_TIE_BREAKER_DB },
      { spec: createAuditLogTableSpec(), tie: AUDIT_TIE_BREAKER_DB },
      { spec: createAdminHistoryTableSpec([]), tie: HISTORY_TIE_BREAKER_DB },
      { spec: createUserHistoryTableSpec(), tie: HISTORY_TIE_BREAKER_DB },
    ];

    for (const { spec, tie } of cases) {
      for (const col of spec.columns) {
        for (const dir of ['asc', 'desc'] as const) {
          const ordered: string[] = [];
          const mock = {
            order(column: string) {
              ordered.push(column);
              return mock;
            },
          };
          applySupabaseColumnSort(mock, col.key, dir, spec.columns, tie);
          expect(ordered.length).toBeGreaterThan(0);
          expect(new Set(ordered).size).toBe(ordered.length);
        }
      }
    }
  });
});

describe('Stress Tests: High-Volume Sorting, Pagination, URL Parsing & Domain Loops', () => {
  it('sorts and paginates 20,000 resident records across every column within 2 seconds', () => {
    const spec = createWargaTableSpec();
    const residents = Array.from({ length: 20000 }, (_, i) => ({
      item: {
        display_label: `${['B', 'B1', 'D1', 'D2', 'F4'][i % 5]} No ${(i % 100) + 1}`,
        profiles: { full_name: `Warga ${(20000 - i).toString().padStart(5, '0')}` },
        resident_documents:
          i % 3 === 0
            ? [{ verification_status: 'verified' }, { verification_status: 'verified' }]
            : [{ verification_status: 'pending' }],
        house_users: i % 4 === 0 ? [{ user_id: '1' }, { user_id: '2' }] : [{ user_id: '1' }],
      },
      completeness: { percentage: (i * 13) % 101 },
    }));

    const t0 = performance.now();
    for (const col of spec.columns) {
      const sorted = sortItemsByColumn(residents, col.key, 'desc', spec.columns, 'unit');
      const paged = paginateItems(sorted, 100, 100);
      expect(paged.totalItems).toBe(20000);
      expect(paged.totalPages).toBe(200);
      expect(paged.items.length).toBe(100);
    }
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(2000);
  });

  it('sorts and paginates 20,000 bill records across every column within 2 seconds', () => {
    const spec = createBillsTableSpec(12, 2026, ['Des']);
    const statuses = ['unpaid', 'rejected', 'pending_verification', 'paid'];
    const bills = Array.from({ length: 20000 }, (_, i) => ({
      air_amount: 45000 + (i % 20) * 5000,
      total_amount: 120000 + (i % 50) * 2500,
      status: statuses[i % statuses.length],
      houses: { display_label: `D${(i % 4) + 1} No ${(i % 80) + 1}` },
      payments:
        i % 4 === 3
          ? [{ status: 'confirmed', receipt_number: `KWT-2026-${String(i).padStart(5, '0')}` }]
          : [],
    }));

    const t0 = performance.now();
    for (const col of spec.columns) {
      const sorted = sortItemsByColumn(bills, col.key, 'asc', spec.columns, 'unit');
      const paged = paginateItems(sorted, 200, 100);
      expect(paged.items.length).toBe(100);
      expect(paged.hasNext).toBe(false);
    }
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(2000);
  });

  it('executes 10,000 URL parse + href build cycles and 5,000 domain evaluations within 1.5 seconds', () => {
    const spec = createHousesTableSpec(['B', 'B1', 'D1', 'D2', 'F4']);
    const t0 = performance.now();

    for (let i = 0; i < 10000; i += 1) {
      const params = new URLSearchParams({
        q: i % 2 === 0 ? `D1 No ${(i % 50) + 1}` : '',
        status: i % 3 === 0 ? 'active' : 'inactive',
        block: i % 2 === 0 ? 'D1' : 'F4',
        sort: i % 2 === 0 ? 'status' : 'unit_desc',
        dir: i % 2 === 0 ? 'desc' : 'asc',
        per_page: String(ALLOWED_PAGE_SIZES[i % ALLOWED_PAGE_SIZES.length]),
        page: String((i % 25) + 1),
      });
      const state = parseTableQuery(params, spec, HOUSES_LEGACY_SORTS);
      const href = buildTableHref(spec, state, { page: state.page + 1 });
      expect(href.startsWith('/admin/rumah')).toBe(true);
    }

    for (let i = 0; i < 5000; i += 1) {
      const res = evaluateProfileCompleteness({
        fullName: i % 2 === 0 ? 'Budi Santoso' : 'Kepala Keluarga D1 No 2',
        phone: i % 2 === 0 ? '081234567890' : '',
        kkNumber: i % 3 === 0 ? '3273010101900001' : '',
        documents: [{ doc_type: 'ktp', verification_status: i % 2 === 0 ? 'verified' : 'rejected' }],
      });
      expect(res.percentage).toBeGreaterThanOrEqual(0);
      expect(res.percentage).toBeLessThanOrEqual(100);
      if (i % 100 === 0) {
        expect(formatRupiah(150000 + i)).toContain('Rp');
      }
    }

    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(1500);
  });
});
