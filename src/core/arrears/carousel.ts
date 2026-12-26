import { compareNatural } from '../table';

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export interface ArrearsBillInput {
  house_id: string;
  billing_year: number;
  billing_month: number;
  total_amount: number;
  houses: {
    display_label: string;
    status: string;
    profiles?: {
      full_name?: string | null;
      avatar_url?: string | null;
    } | null;
  } | null;
}

export interface ArrearsCardItem {
  houseId: string;
  houseLabel: string;
  headName: string;
  initials: string;
  avatarUrl: string | null;
  monthCount: number;
  months: string[];
  totalAmount: number;
  isCurrentUserHouse: boolean;
}

export interface ArrearsCarouselSummary {
  cards: ArrearsCardItem[];
  currentUserHasArrears: boolean;
}

export function formatShortPeriod(year: number, month: number): string {
  const mIdx = Math.max(1, Math.min(12, Math.floor(month))) - 1;
  return `${SHORT_MONTHS_ID[mIdx]} ${year}`;
}

export function extractInitials(fullName: string | null | undefined, fallbackLabel = 'KK'): string {
  const cleaned = (fullName ?? '').trim();
  if (!cleaned) return fallbackLabel.slice(0, 2).toUpperCase();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function isSafeAvatarUrl(url: string | null | undefined): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  return trimmed.startsWith('https://') || trimmed.startsWith('/') ? trimmed : null;
}

/**
 * Pure, immutable grouping engine for the lightweight Arrears Card Carousel.
 * Only includes active houses, lists every unpaid/rejected billing month chronologically,
 * and computes whether the currently logged-in resident actually has arrears.
 */
export function buildArrearsCarouselSummary(
  rows: readonly ArrearsBillInput[],
  currentHouseId: string | null | undefined,
): ArrearsCarouselSummary {
  const grouped = new Map<
    string,
    {
      houseId: string;
      houseLabel: string;
      headName: string;
      avatarUrl: string | null;
      periods: Array<{ year: number; month: number; key: string }>;
      totalAmount: number;
    }
  >();

  for (const row of rows) {
    if (!row.houses || row.houses.status !== 'active') continue;
    const key = row.house_id || row.houses.display_label;
    const existing = grouped.get(key);
    const periodKey = `${row.billing_year}-${String(row.billing_month).padStart(2, '0')}`;
    const safeAmount = Number.isFinite(row.total_amount) ? row.total_amount : 0;

    if (!existing) {
      const headName = (row.houses.profiles?.full_name ?? '').trim() || 'Kepala Keluarga';
      grouped.set(key, {
        houseId: row.house_id,
        houseLabel: row.houses.display_label,
        headName,
        avatarUrl: isSafeAvatarUrl(row.houses.profiles?.avatar_url),
        periods: [{ year: row.billing_year, month: row.billing_month, key: periodKey }],
        totalAmount: safeAmount,
      });
    } else {
      if (!existing.periods.some((p) => p.key === periodKey)) {
        existing.periods.push({ year: row.billing_year, month: row.billing_month, key: periodKey });
      }
      existing.totalAmount += safeAmount;
    }
  }

  const cards: ArrearsCardItem[] = Array.from(grouped.values())
    .sort((a, b) => {
      const aOwn = Boolean(currentHouseId && a.houseId === currentHouseId);
      const bOwn = Boolean(currentHouseId && b.houseId === currentHouseId);
      if (aOwn !== bOwn) return aOwn ? -1 : 1;
      return compareNatural(a.houseLabel, b.houseLabel);
    })
    .map((g) => {
      g.periods.sort((a, b) => a.year - b.year || a.month - b.month);
      return {
        houseId: g.houseId,
        houseLabel: g.houseLabel,
        headName: g.headName,
        initials: extractInitials(g.headName, g.houseLabel),
        avatarUrl: g.avatarUrl,
        monthCount: g.periods.length,
        months: g.periods.map((p) => formatShortPeriod(p.year, p.month)),
        totalAmount: g.totalAmount,
        isCurrentUserHouse: Boolean(currentHouseId && g.houseId === currentHouseId),
      };
    });

  const currentUserHasArrears = Boolean(
    currentHouseId && cards.some((c) => c.houseId === currentHouseId),
  );

  return { cards, currentUserHasArrears };
}
