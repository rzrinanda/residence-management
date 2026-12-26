import { describe, expect, it } from 'vitest';
import {
  buildPaginationMeta,
  buildTableHref,
  getNextColumnSort,
  hasActiveTableControls,
  paginateItems,
  parseTableQuery,
  sortItemsByColumn,
} from '../src/core/table';
import { applySupabaseColumnSort } from '../src/infrastructure/supabase/table-query';
import {
  AUDIT_LEGACY_SORTS,
  BILLS_LEGACY_SORTS,
  HISTORY_LEGACY_SORTS,
  HOUSES_LEGACY_SORTS,
  HOUSES_TIE_BREAKER_DB,
  WARGA_LEGACY_SORTS,
  createAdminHistoryTableSpec,
  createAuditLogTableSpec,
  createBillsTableSpec,
  createHousesTableSpec,
  createWargaTableSpec,
} from '../src/application/tables/specs';

describe('Dynamic Table Engine: Query Parsing, URL Building & Column Toggling', () => {
  const housesSpec = createHousesTableSpec(['B', 'D1', 'F4']);

  it('parses defaults cleanly and falls back safely on hostile query parameters', () => {
    const emptyState = parseTableQuery(new URLSearchParams(), housesSpec, HOUSES_LEGACY_SORTS);
    expect(emptyState.page).toBe(1);
    expect(emptyState.pageSize).toBe(10);
    expect(emptyState.sort).toBe('unit');
    expect(emptyState.dir).toBe('asc');
    expect(emptyState.filters).toEqual({ q: '', status: 'all', block: '' });
    expect(hasActiveTableControls(housesSpec, emptyState)).toBe(false);

    const hostile = new URLSearchParams({
      page: '-99',
      per_page: '99999',
      sort: 'DROP TABLE houses',
      dir: 'sideways',
      status: 'hacked',
      block: 'INVALID_BLOCK',
    });
    const safeState = parseTableQuery(hostile, housesSpec, HOUSES_LEGACY_SORTS);
    expect(safeState.page).toBe(1);
    expect(safeState.pageSize).toBe(10);
    expect(safeState.sort).toBe('unit');
    expect(safeState.dir).toBe('asc');
    expect(safeState.filters.status).toBe('all');
    expect(safeState.filters.block).toBe('');
  });

  it('maintains backward compatibility with legacy compound sort keys', () => {
    const s1 = parseTableQuery(new URLSearchParams({ sort: 'status_desc' }), housesSpec, HOUSES_LEGACY_SORTS);
    expect(s1.sort).toBe('status');
    expect(s1.dir).toBe('desc');

    const auditSpec = createAuditLogTableSpec();
    const s2 = parseTableQuery(new URLSearchParams({ sort: 'oldest' }), auditSpec, AUDIT_LEGACY_SORTS);
    expect(s2.sort).toBe('occurred_at');
    expect(s2.dir).toBe('asc');

    const histSpec = createAdminHistoryTableSpec([]);
    const s3 = parseTableQuery(new URLSearchParams({ sort: 'category_desc', limit: '50' }), histSpec, HISTORY_LEGACY_SORTS);
    expect(s3.sort).toBe('category');
    expect(s3.dir).toBe('desc');
    expect(s3.pageSize).toBe(50);
  });

  it('toggles column sort direction and preserves active filters in generated URLs', () => {
    const initial = parseTableQuery(
      new URLSearchParams({ status: 'active', block: 'D1', per_page: '30', page: '3' }),
      housesSpec,
      HOUSES_LEGACY_SORTS,
    );

    // Clicking active column 'unit' (asc) toggles to 'desc'
    const toggledUnit = getNextColumnSort(housesSpec, initial, 'unit');
    expect(toggledUnit).toEqual({ sort: 'unit', dir: 'desc' });

    const href = buildTableHref(housesSpec, initial, {
      sort: toggledUnit.sort,
      dir: toggledUnit.dir,
      page: 1,
    });
    expect(href).toBe('/admin/rumah?status=active&block=D1&sort=unit&dir=desc&per_page=30');

    // Clicking inactive column 'head' starts at its defaultDir ('asc')
    const clickedHead = getNextColumnSort(housesSpec, initial, 'head');
    expect(clickedHead).toEqual({ sort: 'head', dir: 'asc' });
  });

  it('preserves anchor and fixedParams for bills table', () => {
    const billsSpec = createBillsTableSpec(12, 2026, ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']);
    const state = parseTableQuery(
      new URLSearchParams({ month: '12', year: '2026', status: 'unpaid', sort: 'total', dir: 'desc', per_page: '20' }),
      billsSpec,
      BILLS_LEGACY_SORTS,
    );
    const href = buildTableHref(billsSpec, state, { page: 2 });
    expect(href).toBe('/admin/tagihan?month=12&year=2026&status=unpaid&sort=total&dir=desc&per_page=20&page=2#period-bills-heading');
  });
});

describe('Dynamic Table Engine: Generic Per-Column Sorter & Infrastructure Adapter', () => {
  it('sorts warga rows dynamically across every defined column without mutating source', () => {
    const spec = createWargaTableSpec();
    const rows = [
      {
        item: {
          display_label: 'D1 No 10',
          profiles: { full_name: 'Citra' },
          resident_documents: [{ verification_status: 'verified' }, { verification_status: 'verified' }],
          house_users: [{ user_id: 'u1' }, { user_id: 'u2' }],
        },
        completeness: { percentage: 100 },
      },
      {
        item: {
          display_label: 'D1 No 2',
          profiles: { full_name: 'Andi' },
          resident_documents: [{ verification_status: 'pending' }],
          house_users: [{ user_id: 'u3' }],
        },
        completeness: { percentage: 40 },
      },
      {
        item: {
          display_label: 'B No 11',
          profiles: { full_name: 'Budi' },
          resident_documents: [{ verification_status: 'verified' }],
          house_users: [{ user_id: 'u4' }],
        },
        completeness: { percentage: 80 },
      },
    ];

    const byUnitAsc = sortItemsByColumn(rows, 'unit', 'asc', spec.columns, 'unit');
    expect(byUnitAsc.map((r) => r.item.display_label)).toEqual(['B No 11', 'D1 No 2', 'D1 No 10']);

    const byNameAsc = sortItemsByColumn(rows, 'name', 'asc', spec.columns, 'unit');
    expect(byNameAsc.map((r) => r.item.profiles?.full_name)).toEqual(['Andi', 'Budi', 'Citra']);

    const byDocsDesc = sortItemsByColumn(rows, 'documents', 'desc', spec.columns, 'unit');
    expect(byDocsDesc[0].item.display_label).toBe('D1 No 10');

    const byAccountsDesc = sortItemsByColumn(rows, 'accounts', 'desc', spec.columns, 'unit');
    expect(byAccountsDesc[0].item.display_label).toBe('D1 No 10');

    // Immutability check
    expect(rows[0].item.display_label).toBe('D1 No 10');
  });

  it('translates ColumnSortSpec dbColumns into Supabase .order() calls with deduplicated tie-breakers', () => {
    const calls: Array<{ column: string; ascending?: boolean }> = [];
    const mockQuery = {
      order(column: string, options?: { ascending?: boolean }) {
        calls.push({ column, ascending: options?.ascending });
        return mockQuery;
      },
    };

    const housesSpec = createHousesTableSpec([]);
    applySupabaseColumnSort(mockQuery, 'status', 'desc', housesSpec.columns, HOUSES_TIE_BREAKER_DB);

    expect(calls).toEqual([
      { column: 'status', ascending: false },
      { column: 'block_prefix', ascending: true },
      { column: 'block_num', ascending: true },
      { column: 'house_number', ascending: true },
    ]);

    // Sorting by unit should not duplicate block_prefix/block_num/house_number
    calls.length = 0;
    applySupabaseColumnSort(mockQuery, 'unit', 'desc', housesSpec.columns, HOUSES_TIE_BREAKER_DB);
    expect(calls).toEqual([
      { column: 'block_prefix', ascending: false },
      { column: 'block_num', ascending: false },
      { column: 'house_number', ascending: false },
    ]);
  });

  it('handles 10,000 rows across all columns within strict latency budget', () => {
    const spec = createWargaTableSpec();
    const dataset = Array.from({ length: 10000 }, (_, i) => ({
      item: {
        display_label: `D${(i % 5) + 1} No ${(i % 50) + 1}`,
        profiles: { full_name: `Warga ${(10000 - i).toString().padStart(5, '0')}` },
        resident_documents: [{ verification_status: i % 2 === 0 ? 'verified' : 'pending' }],
        house_users: i % 3 === 0 ? [{ user_id: 'a' }, { user_id: 'b' }] : [{ user_id: 'a' }],
      },
      completeness: { percentage: (i * 17) % 101 },
    }));

    const t0 = performance.now();
    for (const col of spec.columns) {
      const sorted = sortItemsByColumn(dataset, col.key, 'desc', spec.columns, 'unit');
      const paged = paginateItems(sorted, 50, 100);
      expect(paged.items.length).toBe(100);
      expect(paged.hasPrev).toBe(true);
      expect(paged.hasNext).toBe(true);
    }
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(1500);
    expect(buildPaginationMeta(0, 5, 10)).toEqual({
      page: 1,
      pageSize: 10,
      totalItems: 0,
      totalPages: 1,
      hasPrev: false,
      hasNext: false,
    });
  });

  it('supports legacy warga sort mapping cleanly', () => {
    const spec = createWargaTableSpec();
    const state = parseTableQuery(
      new URLSearchParams({ sort: 'completeness_desc' }),
      spec,
      WARGA_LEGACY_SORTS,
    );
    expect(state.sort).toBe('completeness');
    expect(state.dir).toBe('desc');
  });
});
