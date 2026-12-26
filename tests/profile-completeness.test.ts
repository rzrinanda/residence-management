import { describe, expect, it } from 'vitest';
import { evaluateProfileCompleteness } from '../src/lib/profile-completeness';

describe('Resident profile completeness checklist engine', () => {
  it('returns 0% for brand-new resident with default placeholder name, no docs, and no head photo', () => {
    const res = evaluateProfileCompleteness({
      fullName: 'Kepala Keluarga D1 No 2',
      phone: '',
      kkNumber: '',
      documents: [],
      avatarUrl: null,
      avatarStatus: 'none',
    });
    expect(res.completedCount).toBe(0);
    expect(res.totalCount).toBe(7);
    expect(res.percentage).toBe(0);
    expect(res.isComplete).toBe(false);
    expect(res.items.find((i) => i.key === 'head_photo')).toMatchObject({
      completed: false,
      statusText: 'Belum diunggah',
    });
  });

  it('keeps head_photo incomplete while pending approval or rejected, and marks rejected documents incomplete', () => {
    const pendingRes = evaluateProfileCompleteness({
      fullName: 'Budi Santoso',
      phone: '081234567890',
      kkNumber: '3273010101900001',
      documents: [
        { doc_type: 'ktp', verification_status: 'verified' },
        { doc_type: 'kk', verification_status: 'rejected' },
      ],
      avatarUrl: null,
      avatarStatus: 'pending',
    });
    expect(pendingRes.completedCount).toBe(4);
    expect(pendingRes.totalCount).toBe(7);
    expect(pendingRes.percentage).toBe(57);
    expect(pendingRes.items.find((i) => i.key === 'doc_kk')).toMatchObject({
      completed: false,
      statusText: 'Perlu unggah ulang',
    });
    expect(pendingRes.items.find((i) => i.key === 'head_photo')).toMatchObject({
      completed: false,
      statusText: 'Menunggu persetujuan Admin',
    });

    const rejectedRes = evaluateProfileCompleteness({
      fullName: 'Budi Santoso',
      phone: '081234567890',
      kkNumber: '3273010101900001',
      documents: [],
      avatarUrl: null,
      avatarStatus: 'rejected',
    });
    expect(rejectedRes.items.find((i) => i.key === 'head_photo')).toMatchObject({
      completed: false,
      statusText: 'Ditolak, perlu unggah ulang',
    });
  });

  it('returns 100% and isComplete true when all 7 required items including approved head photo are fulfilled', () => {
    const res = evaluateProfileCompleteness({
      fullName: 'Budi Santoso',
      phone: '081234567890',
      kkNumber: '3273010101900001',
      documents: [
        { doc_type: 'ktp', verification_status: 'verified' },
        { doc_type: 'kk', verification_status: 'pending' },
        { doc_type: 'photo', verification_status: 'pending' },
      ],
      avatarUrl: 'https://cdn.example/avatar.jpg',
      avatarStatus: 'approved',
    });
    expect(res.completedCount).toBe(7);
    expect(res.totalCount).toBe(7);
    expect(res.percentage).toBe(100);
    expect(res.isComplete).toBe(true);
    expect(res.items.find((i) => i.key === 'head_photo')).toMatchObject({
      completed: true,
      statusText: 'Disetujui Admin',
    });
  });
});
