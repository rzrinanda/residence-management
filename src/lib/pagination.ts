export const ALLOWED_PAGE_SIZES = [10, 20, 30, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 10;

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

export function parsePageSize(raw: string | null | undefined): number {
  const parsed = Number.parseInt(raw ?? String(DEFAULT_PAGE_SIZE), 10);
  return (ALLOWED_PAGE_SIZES as readonly number[]).includes(parsed)
    ? parsed
    : DEFAULT_PAGE_SIZE;
}

export function parsePageNumber(raw: string | null | undefined): number {
  const parsed = Number.parseInt(raw ?? '1', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export function parseSortKey<T extends string>(
  raw: string | null | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  const trimmed = (raw ?? '').trim();
  return (allowed as readonly string[]).includes(trimmed) ? (trimmed as T) : fallback;
}

const NATURAL_COLLATOR = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });

export function compareLabelsNatural(a: string | null | undefined, b: string | null | undefined): number {
  return NATURAL_COLLATOR.compare(a ?? '', b ?? '');
}

export function sortWargaItems<
  T extends {
    item: { display_label: string; profiles: { full_name: string } | null };
    completeness: { percentage: number };
  },
>(items: T[], sort: WargaSortKey): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    if (sort === 'unit_desc') {
      return compareLabelsNatural(b.item.display_label, a.item.display_label);
    }
    if (sort === 'completeness_desc') {
      return (
        b.completeness.percentage - a.completeness.percentage ||
        compareLabelsNatural(a.item.display_label, b.item.display_label)
      );
    }
    if (sort === 'completeness_asc') {
      return (
        a.completeness.percentage - b.completeness.percentage ||
        compareLabelsNatural(a.item.display_label, b.item.display_label)
      );
    }
    if (sort === 'name_asc') {
      return (
        compareLabelsNatural(a.item.profiles?.full_name, b.item.profiles?.full_name) ||
        compareLabelsNatural(a.item.display_label, b.item.display_label)
      );
    }
    return compareLabelsNatural(a.item.display_label, b.item.display_label);
  });
  return copy;
}

const BILL_STATUS_ORDER: Record<string, number> = {
  unpaid: 1,
  rejected: 2,
  pending_verification: 3,
  paid: 4,
};

export function sortBillItems<
  T extends {
    total_amount: number;
    status: string;
    houses: { display_label: string } | null;
  },
>(items: T[], sort: BillSortKey): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    const labelA = a.houses?.display_label ?? '';
    const labelB = b.houses?.display_label ?? '';
    if (sort === 'unit_desc') {
      return compareLabelsNatural(labelB, labelA);
    }
    if (sort === 'total_desc') {
      return b.total_amount - a.total_amount || compareLabelsNatural(labelA, labelB);
    }
    if (sort === 'total_asc') {
      return a.total_amount - b.total_amount || compareLabelsNatural(labelA, labelB);
    }
    if (sort === 'status_asc') {
      const sA = BILL_STATUS_ORDER[a.status] ?? 99;
      const sB = BILL_STATUS_ORDER[b.status] ?? 99;
      return sA - sB || compareLabelsNatural(labelA, labelB);
    }
    return compareLabelsNatural(labelA, labelB);
  });
  return copy;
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
  const safeSize = (ALLOWED_PAGE_SIZES as readonly number[]).includes(pageSize)
    ? pageSize
    : DEFAULT_PAGE_SIZE;
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safeReq = Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1;
  const page = Math.min(totalPages, Math.max(1, safeReq || 1));
  const start = (page - 1) * safeSize;
  return {
    items: items.slice(start, start + safeSize),
    page,
    pageSize: safeSize,
    totalItems,
    totalPages,
  };
}
