import {
  ALLOWED_PAGE_SIZES,
  DEFAULT_PAGE_SIZE,
  compareNatural,
  paginateItems,
  parsePageNumber,
  parsePageSize,
  sortItemsByColumn,
} from '../core/table';
import {
  BILLS_LEGACY_SORTS,
  WARGA_LEGACY_SORTS,
  createBillsTableSpec,
  createWargaTableSpec,
  type BillSortableItem,
  type WargaSortableItem,
} from '../application/tables/specs';

export { ALLOWED_PAGE_SIZES, DEFAULT_PAGE_SIZE, parsePageNumber, parsePageSize };

export type HouseSortKey = 'unit_asc' | 'unit_desc' | 'status_asc' | 'status_desc';
export type WargaSortKey =
  | 'unit_asc'
  | 'unit_desc'
  | 'completeness_desc'
  | 'completeness_asc'
  | 'name_asc';
export type BillSortKey =
  | 'unit_asc'
  | 'unit_desc'
  | 'total_desc'
  | 'total_asc'
  | 'status_asc';
export type AuditSortKey = 'newest' | 'oldest' | 'table_asc' | 'actor_asc';

export function parseSortKey<T extends string>(
  raw: string | null | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  const trimmed = (raw ?? '').trim();
  return (allowed as readonly string[]).includes(trimmed) ? (trimmed as T) : fallback;
}

export function compareLabelsNatural(
  a: string | null | undefined,
  b: string | null | undefined,
): number {
  return compareNatural(a, b);
}

const wargaSpec = createWargaTableSpec();
const billsSpec = createBillsTableSpec(1, 2026, []);

export function sortWargaItems<T extends WargaSortableItem>(
  items: T[],
  sort: WargaSortKey,
): T[] {
  const mapped = WARGA_LEGACY_SORTS[sort] ?? { sort: 'unit', dir: 'asc' };
  return sortItemsByColumn(items, mapped.sort, mapped.dir, wargaSpec.columns, 'unit') as T[];
}

export function sortBillItems<T extends BillSortableItem>(
  items: T[],
  sort: BillSortKey,
): T[] {
  const mapped = BILLS_LEGACY_SORTS[sort] ?? { sort: 'unit', dir: 'asc' };
  return sortItemsByColumn(items, mapped.sort, mapped.dir, billsSpec.columns, 'unit') as T[];
}

export function paginateArray<T>(
  items: T[],
  requestedPage: number,
  pageSize: number,
): {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
} {
  const res = paginateItems(items, requestedPage, pageSize);
  return {
    items: res.items,
    page: res.page,
    pageSize: res.pageSize,
    totalItems: res.totalItems,
    totalPages: res.totalPages,
  };
}
