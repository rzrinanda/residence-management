import type { SupabaseClient } from '@supabase/supabase-js';

export type ChangeCategory = 'profil' | 'penghuni' | 'dokumen' | 'hunian';
export type HistorySortKey = 'newest' | 'oldest' | 'category_asc' | 'category_desc';

export const CHANGE_CATEGORY_LABELS: Record<ChangeCategory, string> = {
  profil: 'Profil KK',
  penghuni: 'Penghuni Rumah',
  dokumen: 'Dokumen Privat',
  hunian: 'Status Penempatan',
};

export const OCCUPANCY_LABELS: Record<string, string> = {
  owner: 'Dihuni Pemilik',
  tenant: 'Kontrak',
  vacant: 'Kosong',
};

export interface HistoryQueryParams {
  page: number;
  pageSize: number;
  from: number;
  to: number;
  category: ChangeCategory | 'all';
  readState: 'all' | 'unread' | 'read';
  houseId: string;
  q: string;
  sort: HistorySortKey;
}

const VALID_CATEGORIES = new Set<string>(['profil', 'penghuni', 'dokumen', 'hunian']);
const VALID_SORTS = new Set<string>(['newest', 'oldest', 'category_asc', 'category_desc']);
const ALLOWED_PAGE_SIZES = new Set<number>([10, 20, 30, 50, 100]);

export function parseHistoryQuery(searchParams: URLSearchParams): HistoryQueryParams {
  const rawPage = Number.parseInt(searchParams.get('page') ?? '1', 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

  const rawSize = Number.parseInt(searchParams.get('limit') ?? '10', 10);
  const pageSize = ALLOWED_PAGE_SIZES.has(rawSize) ? rawSize : 10;

  const rawCat = (searchParams.get('category') ?? 'all').trim();
  const category = VALID_CATEGORIES.has(rawCat) ? (rawCat as ChangeCategory) : 'all';

  const rawRead = (searchParams.get('read') ?? 'all').trim();
  const readState: 'all' | 'unread' | 'read' =
    rawRead === 'unread' || rawRead === 'read' ? rawRead : 'all';

  const houseId = (searchParams.get('house') ?? '').trim();
  const q = (searchParams.get('q') ?? '').trim().slice(0, 80);

  const rawSort = (searchParams.get('sort') ?? 'newest').trim();
  const sort: HistorySortKey = VALID_SORTS.has(rawSort) ? (rawSort as HistorySortKey) : 'newest';

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  return {
    page,
    pageSize,
    from,
    to,
    category,
    readState,
    houseId,
    q,
    sort,
  };
}

export function buildHistoryHref(
  basePath: string,
  params: Partial<{
    page: number;
    limit: number;
    category: string;
    read: string;
    house: string;
    q: string;
    sort: string;
  }>,
): string {
  const qs = new URLSearchParams();
  if (params.category && params.category !== 'all') qs.set('category', params.category);
  if (params.read && params.read !== 'all') qs.set('read', params.read);
  if (params.house) qs.set('house', params.house);
  if (params.q) qs.set('q', params.q);
  if (params.sort && params.sort !== 'newest') qs.set('sort', params.sort);
  if (params.limit && params.limit !== 10) qs.set('limit', String(params.limit));
  if (params.page && params.page > 1) qs.set('page', String(params.page));
  const str = qs.toString();
  return str ? `${basePath}?${str}` : basePath;
}

export async function recordResidentChangeLog(
  supabase: SupabaseClient,
  entry: {
    houseId: string;
    actorId: string;
    category: ChangeCategory;
    action: string;
    summary: string;
    beforeData?: Record<string, unknown> | null;
    afterData?: Record<string, unknown> | null;
  },
): Promise<void> {
  await supabase.from('resident_change_logs').insert({
    house_id: entry.houseId,
    actor_id: entry.actorId,
    category: entry.category,
    action: entry.action,
    summary: entry.summary.slice(0, 300),
    before_data: entry.beforeData ?? null,
    after_data: entry.afterData ?? null,
    is_read_by_admin: false,
  });
}
