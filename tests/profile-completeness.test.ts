import { describe, expect, it } from 'vitest';
import { evaluateProfileCompleteness } from '../src/lib/profile-completeness';

describe('Resident profile completeness checklist engine', () => {
  it('returns 0% for brand-new resident with default placeholder name and no docs', () => {
    const res = evaluateProfileCompleteness({
      fullName: 'Kepala Keluarga D1 No 2',
      phone: '',
      kkNumber: '',
      documents: [],
    });
    expect(res.completedCount).toBe(0);
    expect(res.totalCount).toBe(6);
    expect(res.percentage).toBe(0);
    expect(res.isComplete).toBe(false);
  });

  it('computes partial percentage and marks rejected documents as incomplete', () => {
    const res = evaluateProfileCompleteness({
      fullName: 'Budi Santoso',
      phone: '081234567890',
      kkNumber: '3273010101900001',
      documents: [
        { doc_type: 'ktp', verification_status: 'verified' },
        { doc_type: 'kk', verification_status: 'rejected' },
      ],
    });
    expect(res.completedCount).toBe(4);
    expect(res.percentage).toBe(67);
    expect(res.items.find((i) => i.key === 'doc_kk')).toMatchObject({
      completed: false,
      statusText: 'Perlu unggah ulang',
    });
  });

  it('returns 100% and isComplete true when all 6 required items are fulfilled', () => {
    const res = evaluateProfileCompleteness({
      fullName: 'Budi Santoso',
      phone: '081234567890',
      kkNumber: '3273010101900001',
      documents: [
        { doc_type: 'ktp', verification_status: 'verified' },
        { doc_type: 'kk', verification_status: 'pending' },
        { doc_type: 'photo', verification_status: 'pending' },
      ],
    });
    expect(res.completedCount).toBe(6);
    expect(res.percentage).toBe(100);
    expect(res.isComplete).toBe(true);
  });
});
