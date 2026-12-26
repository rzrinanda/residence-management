import {
  ALLOWED_PAGE_SIZES,
  DEFAULT_PAGE_SIZE,
  type ColumnSortSpec,
  type PaginatedResult,
  type PaginationMeta,
  type SortDirection,
  type TableQuerySpec,
  type TableQueryState,
} from './types';

const NATURAL_COLLATOR = new Intl.Collator('id', {
  numeric: true,
  sensitivity: 'base',
});

export function compareNatural(
  a: string | null | undefined,
  b: string | null | undefined,
): number {
  return NATURAL_COLLATOR.compare(a ?? '', b ?? '');
}

export function parsePageSize(raw: string | null | undefined, fallback = DEFAULT_PAGE_SIZE): number {
  const parsed = Number.parseInt(raw ?? String(fallback), 10);
  return (ALLOWED_PAGE_SIZES as readonly number[]).includes(parsed) ? parsed : fallback;
}

export function parsePageNumber(raw: string | null | undefined): number {
  const parsed = Number.parseInt(raw ?? '1', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export function parseSortDirection(
  raw: string | null | undefined,
  fallback: SortDirection = 'asc',
): SortDirection {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'asc' || v === 'desc') return v;
  return fallback;
}

/**
 * Parses URLSearchParams against a declarative TableQuerySpec.
 * Automatically normalizes invalid page numbers, page sizes, sort columns, and directions.
 * Also supports legacy compound sort keys (e.g. "unit_desc", "newest", "oldest") gracefully.
 */
export function parseTableQuery<T>(
  searchParams: URLSearchParams,
  spec: TableQuerySpec<T>,
  legacySortMap?: Record<string, { sort: string; dir: SortDirection }>,
): TableQueryState {
  const defaultSize = spec.defaultPageSize ?? DEFAULT_PAGE_SIZE;
  const sizeParam = spec.pageSizeParam ?? 'per_page';
  const rawSize =
    searchParams.get(sizeParam) ??
    searchParams.get(sizeParam === 'per_page' ? 'limit' : 'per_page');
  const pageSize = parsePageSize(rawSize, defaultSize);
  const page = parsePageNumber(searchParams.get('page'));

  const allowedKeys = new Set(spec.columns.map((c) => c.key));
  const rawSort = (searchParams.get('sort') ?? '').trim();
  const rawDir = searchParams.get('dir');

  let sort = spec.defaultSort;
  let dir: SortDirection =
    spec.defaultDir ??
    spec.columns.find((c) => c.key === spec.defaultSort)?.defaultDir ??
    'asc';

  if (rawSort && allowedKeys.has(rawSort)) {
    sort = rawSort;
    const colDef = spec.columns.find((c) => c.key === rawSort);
    dir = parseSortDirection(rawDir, colDef?.defaultDir ?? 'asc');
  } else if (rawSort && legacySortMap && legacySortMap[rawSort]) {
    sort = legacySortMap[rawSort].sort;
    dir = rawDir ? parseSortDirection(rawDir, legacySortMap[rawSort].dir) : legacySortMap[rawSort].dir;
  } else if (rawDir) {
    dir = parseSortDirection(rawDir, dir);
  }

  const filters: Record<string, string> = {};
  for (const field of spec.filters ?? []) {
    const defaultVal = field.defaultValue ?? '';
    const rawVal = searchParams.get(field.name);
    if (rawVal === null) {
      filters[field.name] = defaultVal;
      continue;
    }
    const trimmed = rawVal.trim().slice(0, 100);
    if (field.type === 'select' && field.options && field.options.length > 0) {
      const validValues = new Set(field.options.map((o) => o.value));
      filters[field.name] = validValues.has(trimmed) ? trimmed : defaultVal;
    } else {
      filters[field.name] = trimmed;
    }
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  return {
    page,
    pageSize,
    from,
    to,
    sort,
    dir,
    filters,
  };
}

/**
 * Builds a clean URL preserving fixed params, active filters, sort, direction, page size, and page.
 * Omits default values to keep URLs concise and readable.
 */
export function buildTableHref<T>(
  spec: TableQuerySpec<T>,
  state: TableQueryState,
  overrides: Partial<{
    page: number;
    pageSize: number;
    sort: string;
    dir: SortDirection;
    filters: Record<string, string>;
  }> = {},
): string {
  const qs = new URLSearchParams();
  const defaultSize = spec.defaultPageSize ?? DEFAULT_PAGE_SIZE;
  const sizeParam = spec.pageSizeParam ?? 'per_page';
  const defaultDir: SortDirection =
    spec.defaultDir ??
    spec.columns.find((c) => c.key === spec.defaultSort)?.defaultDir ??
    'asc';

  for (const [k, v] of Object.entries(spec.fixedParams ?? {})) {
    if (v !== '') qs.set(k, v);
  }

  const mergedFilters = { ...state.filters, ...(overrides.filters ?? {}) };
  for (const field of spec.filters ?? []) {
    const val = mergedFilters[field.name] ?? '';
    const defVal = field.defaultValue ?? '';
    if (val && val !== defVal) {
      qs.set(field.name, val);
    }
  }

  const nextSort = overrides.sort ?? state.sort;
  const nextDir = overrides.dir ?? state.dir;
  if (nextSort !== spec.defaultSort || nextDir !== defaultDir) {
    qs.set('sort', nextSort);
    qs.set('dir', nextDir);
  }

  const nextSize = overrides.pageSize ?? state.pageSize;
  if (nextSize !== defaultSize) {
    qs.set(sizeParam, String(nextSize));
  }

  const nextPage = overrides.page ?? state.page;
  if (nextPage > 1) {
    qs.set('page', String(nextPage));
  }

  const queryStr = qs.toString();
  const hash = spec.anchor ? `#${spec.anchor.replace(/^#/, '')}` : '';
  return queryStr ? `${spec.basePath}?${queryStr}${hash}` : `${spec.basePath}${hash}`;
}

/**
 * Computes the next sort state when a user clicks a column header.
 * Clicking the currently active column toggles asc <-> desc; clicking a new column uses its defaultDir.
 */
export function getNextColumnSort<T>(
  spec: TableQuerySpec<T>,
  state: TableQueryState,
  columnKey: string,
): { sort: string; dir: SortDirection } {
  if (state.sort === columnKey) {
    return { sort: columnKey, dir: state.dir === 'asc' ? 'desc' : 'asc' };
  }
  const col = spec.columns.find((c) => c.key === columnKey);
  return { sort: columnKey, dir: col?.defaultDir ?? 'asc' };
}

export function hasActiveTableControls<T>(
  spec: TableQuerySpec<T>,
  state: TableQueryState,
): boolean {
  const defaultSize = spec.defaultPageSize ?? DEFAULT_PAGE_SIZE;
  const defaultDir: SortDirection =
    spec.defaultDir ??
    spec.columns.find((c) => c.key === spec.defaultSort)?.defaultDir ??
    'asc';

  if (state.sort !== spec.defaultSort || state.dir !== defaultDir) return true;
  if (state.pageSize !== defaultSize) return true;

  for (const field of spec.filters ?? []) {
    const val = state.filters[field.name] ?? '';
    const defVal = field.defaultValue ?? '';
    if (val !== defVal) return true;
  }
  return false;
}

/**
 * Generic, immutable in-memory sorter driven by ColumnSortSpec.
 * Open/Closed Principle: adding new sortable columns requires zero changes here.
 */
export function sortItemsByColumn<T>(
  items: readonly T[],
  sortKey: string,
  dir: SortDirection,
  columns: readonly ColumnSortSpec<T>[],
  tieBreakerKey?: string,
): T[] {
  const primaryCol = columns.find((c) => c.key === sortKey) ?? columns[0];
  if (!primaryCol) return [...items];

  const tieCol =
    tieBreakerKey && tieBreakerKey !== primaryCol.key
      ? columns.find((c) => c.key === tieBreakerKey)
      : undefined;

  const factor = dir === 'desc' ? -1 : 1;

  const compareOne = (col: ColumnSortSpec<T>, a: T, b: T): number => {
    if (col.compare) return col.compare(a, b);
    if (!col.getValue) return 0;

    const va = col.getValue(a);
    const vb = col.getValue(b);

    if (col.valueType === 'number') {
      const na = typeof va === 'number' && Number.isFinite(va) ? va : Number(va ?? 0) || 0;
      const nb = typeof vb === 'number' && Number.isFinite(vb) ? vb : Number(vb ?? 0) || 0;
      return na - nb;
    }
    if (col.valueType === 'boolean') {
      return (va ? 1 : 0) - (vb ? 1 : 0);
    }
    if (col.valueType === 'date') {
      const ta = va ? new Date(String(va)).getTime() : 0;
      const tb = vb ? new Date(String(vb)).getTime() : 0;
      return (Number.isFinite(ta) ? ta : 0) - (Number.isFinite(tb) ? tb : 0);
    }
    return compareNatural(va == null ? '' : String(va), vb == null ? '' : String(vb));
  };

  const copy = [...items];
  copy.sort((a, b) => {
    const primary = compareOne(primaryCol, a, b) * factor;
    if (primary !== 0 || !tieCol) return primary;
    return compareOne(tieCol, a, b);
  });
  return copy;
}

export function buildPaginationMeta(
  totalItems: number,
  requestedPage: number,
  pageSize: number,
): PaginationMeta {
  const safeSize = (ALLOWED_PAGE_SIZES as readonly number[]).includes(pageSize)
    ? pageSize
    : DEFAULT_PAGE_SIZE;
  const safeTotal = Math.max(0, Math.floor(totalItems));
  const totalPages = Math.max(1, Math.ceil(safeTotal / safeSize));
  const safeReq = Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1;
  const page = Math.min(totalPages, Math.max(1, safeReq || 1));

  return {
    page,
    pageSize: safeSize,
    totalItems: safeTotal,
    totalPages,
    hasPrev: page > 1,
    hasNext: page < totalPages,
  };
}

export function paginateItems<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize: number,
): PaginatedResult<T> {
  const meta = buildPaginationMeta(items.length, requestedPage, pageSize);
  const start = (meta.page - 1) * meta.pageSize;
  return {
    ...meta,
    items: items.slice(start, start + meta.pageSize),
  };
}
