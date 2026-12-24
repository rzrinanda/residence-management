export type TaskCategory = 'kesepakatan' | 'aturan' | 'kegiatan' | 'anggaran';
export type LogisticsCategory = 'tenda' | 'kursi_meja' | 'sound_system' | 'peralatan_kerja' | 'umum';
export type LogisticsCondition = 'baik' | 'perlu_perbaikan' | 'rusak';
export type LoanStatus = 'pending' | 'approved' | 'rejected' | 'returned' | 'cancelled';

export const TASK_CATEGORY_LABELS: Record<TaskCategory, string> = {
  kesepakatan: 'Kesepakatan Warga',
  aturan: 'Aturan Komplek',
  kegiatan: 'Kegiatan Bersama',
  anggaran: 'Rencana Anggaran',
};

export const LOGISTICS_CATEGORY_LABELS: Record<LogisticsCategory, string> = {
  tenda: 'Tenda & Terpal',
  kursi_meja: 'Kursi & Meja',
  sound_system: 'Sound System',
  peralatan_kerja: 'Peralatan Kerja Bakti',
  umum: 'Perlengkapan Umum',
};

export const LOGISTICS_CONDITION_LABELS: Record<LogisticsCondition, string> = {
  baik: 'Baik',
  perlu_perbaikan: 'Perlu Perbaikan',
  rusak: 'Rusak',
};

export const LOAN_STATUS_LABELS: Record<LoanStatus, string> = {
  pending: 'Menunggu Persetujuan',
  approved: 'Sedang Dipinjam',
  rejected: 'Ditolak',
  returned: 'Sudah Dikembalikan',
  cancelled: 'Dibatalkan',
};

export interface TaskSummary {
  approvedCount: number;
  rejectedCount: number;
  totalResponded: number;
  pendingCount: number;
  participationPercent: number;
  approvalPercent: number;
}

export function summarizeTaskResponses(
  responses: Array<{ decision: string }>,
  totalActiveHouses: number,
): TaskSummary {
  let approvedCount = 0;
  let rejectedCount = 0;
  for (const r of responses) {
    if (r.decision === 'approved') approvedCount += 1;
    else if (r.decision === 'rejected') rejectedCount += 1;
  }

  const totalResponded = approvedCount + rejectedCount;
  const safeHouses = Math.max(0, Math.floor(totalActiveHouses));
  const pendingCount = Math.max(0, safeHouses - totalResponded);
  const participationPercent =
    safeHouses > 0 ? Math.min(100, Math.round((totalResponded / safeHouses) * 100)) : 0;
  const approvalPercent =
    totalResponded > 0 ? Math.round((approvedCount / totalResponded) * 100) : 0;

  return {
    approvedCount,
    rejectedCount,
    totalResponded,
    pendingCount,
    participationPercent,
    approvalPercent,
  };
}

export function validateLogisticsLoanRequest(params: {
  availableQuantity: number;
  requestedQuantity: number;
  borrowDate: string;
  returnDate: string;
}): { ok: boolean; error?: string } {
  const qty = Math.floor(params.requestedQuantity);
  if (!Number.isFinite(qty) || qty < 1) {
    return { ok: false, error: 'Jumlah pinjam minimal 1 unit.' };
  }
  if (qty > params.availableQuantity) {
    return {
      ok: false,
      error: `Stok tersedia saat ini hanya ${params.availableQuantity} unit.`,
    };
  }

  const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (!isoDateRe.test(params.borrowDate) || !isoDateRe.test(params.returnDate)) {
    return { ok: false, error: 'Format tanggal pinjam dan tanggal kembali tidak valid.' };
  }
  if (params.returnDate < params.borrowDate) {
    return {
      ok: false,
      error: 'Tanggal kembali tidak boleh lebih awal dari tanggal pinjam.',
    };
  }

  return { ok: true };
}

export function calculateNextAvailableQuantity(
  totalQuantity: number,
  currentAvailable: number,
  delta: number,
): number {
  const safeTotal = Math.max(0, Math.floor(totalQuantity));
  const next = Math.floor(currentAvailable) + Math.floor(delta);
  return Math.max(0, Math.min(safeTotal, next));
}
