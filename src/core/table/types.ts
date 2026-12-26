export const ALLOWED_PAGE_SIZES = [10, 20, 30, 50, 100] as const;
export type AllowedPageSize = (typeof ALLOWED_PAGE_SIZES)[number];
export const DEFAULT_PAGE_SIZE: AllowedPageSize = 10;

export type SortDirection = 'asc' | 'desc';

export type SortValueType = 'natural' | 'number' | 'date' | 'boolean';

/**
 * Declarative specification for a single sortable column.
 * Supports both in-memory sorting (via getValue / compare) and database-level sorting (via dbColumns).
 */
export interface ColumnSortSpec<T = unknown> {
  key: string;
  label: string;
  defaultDir?: SortDirection;
  valueType?: SortValueType;
  /** Used for in-memory sorting */
  getValue?: (item: T) => string | number | boolean | null | undefined;
  /** Optional custom comparator (overrides valueType/getValue when provided) */
  compare?: (a: T, b: T) => number;
  /** Used for Supabase / SQL server-side sorting */
  dbColumns?: ReadonlyArray<{ column: string; ascending?: boolean }>;
}

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterFieldSpec {
  name: string;
  label: string;
  type: 'search' | 'select' | 'number';
  defaultValue?: string;
  placeholder?: string;
  options?: readonly FilterOption[];
  colSpanClass?: string;
}

export interface TableQuerySpec<T = unknown> {
  basePath: string;
  anchor?: string;
  defaultSort: string;
  defaultDir?: SortDirection;
  defaultPageSize?: AllowedPageSize;
  pageSizeParam?: 'per_page' | 'limit';
  columns: readonly ColumnSortSpec<T>[];
  filters?: readonly FilterFieldSpec[];
  /** Preserved non-filter query params such as month/year */
  fixedParams?: Record<string, string>;
}

export interface TableQueryState {
  page: number;
  pageSize: number;
  from: number;
  to: number;
  sort: string;
  dir: SortDirection;
  filters: Record<string, string>;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export interface PaginatedResult<T> extends PaginationMeta {
  items: T[];
}
