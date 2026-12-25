import { describe, expect, it } from 'vitest';
import {
  adminUsernameToInternalEmail,
  buildHouseCode,
  compareHousesNatural,
  getNextMonthStartIso,
  getWibTodayIso,
  isValidIsoDate,
  isValidNik,
  isValidUsername,
  loginIdentifierToInternalEmail,
  maskNik,
  nikToInternalEmail,
  parseHouseCode,
  parseHousesCsv,
  sanitizeCsvCell,
  sanitizeNik,
  verifyAdminUsernameConfirmation,
} from '../src/lib/domain';

describe('NIK validation and internal auth mapping', () => {
  it('validates 16-digit NIK and strips non-digits', () => {
    expect(sanitizeNik('3273 0101-0190 0001')).toBe('3273010101900001');
    expect(isValidNik('3273010101900001')).toBe(true);
    expect(isValidNik('327301010190000')).toBe(false);
    expect(isValidNik('32730101019000012')).toBe(false);
    expect(maskNik('3273010101900001')).toBe('3273********0001');
  });

  it('maps NIK deterministically to internal email without exposing email to users', () => {
    expect(nikToInternalEmail('3273010101900001')).toBe('nik.3273010101900001@gvub-lcs.internal');
    expect(() => nikToInternalEmail('12345')).toThrow();
  });

  it('supports multiple admin usernames without NIK and routes unified login identifiers', () => {
    expect(isValidUsername('admin')).toBe(true);
    expect(isValidUsername('Bendahara.RW1')).toBe(true);
    expect(isValidUsername('ab')).toBe(false);
    expect(adminUsernameToInternalEmail('Bendahara_1')).toBe('admin.bendahara_1@gvub-lcs.internal');

    expect(loginIdentifierToInternalEmail('3273010101900001')).toEqual({
      kind: 'nik',
      normalized: '3273010101900001',
      email: 'nik.3273010101900001@gvub-lcs.internal',
    });
    expect(loginIdentifierToInternalEmail('Sekretaris.GVUB')).toEqual({
      kind: 'admin',
      normalized: 'sekretaris.gvub',
      email: 'admin.sekretaris.gvub@gvub-lcs.internal',
    });
    expect(loginIdentifierToInternalEmail('12345')).toBeNull();
  });

  it('verifies admin username confirmation case-insensitively and rejects mismatches', () => {
    expect(verifyAdminUsernameConfirmation('admin', 'admin')).toBe(true);
    expect(verifyAdminUsernameConfirmation('  Admin ', 'admin')).toBe(true);
    expect(verifyAdminUsernameConfirmation('admin2', 'admin')).toBe(false);
    expect(verifyAdminUsernameConfirmation('', 'admin')).toBe(false);
    expect(verifyAdminUsernameConfirmation('admin', null)).toBe(false);
  });
});

describe('GVUB LCS house code parsing and natural sorting', () => {
  it('parses all real GVUB LCS numbering formats and tolerances', () => {
    expect(parseHouseCode('D1 No 2')).toMatchObject({
      block: 'D1',
      houseNumber: 2,
      displayLabel: 'D1 No 2',
    });
    expect(parseHouseCode('D2 No 6')).toMatchObject({
      block: 'D2',
      houseNumber: 6,
      displayLabel: 'D2 No 6',
    });
    expect(parseHouseCode('B No 11')).toMatchObject({
      block: 'B',
      houseNumber: 11,
      displayLabel: 'B No 11',
    });
    expect(parseHouseCode('b1 no. 05')).toMatchObject({
      block: 'B1',
      houseNumber: 5,
      displayLabel: 'B1 No 5',
    });
    expect(parseHouseCode('f4-3')).toMatchObject({
      block: 'F4',
      houseNumber: 3,
      displayLabel: 'F4 No 3',
    });
    expect(parseHouseCode('invalid')).toBeNull();
    expect(buildHouseCode('d1', '2')?.displayLabel).toBe('D1 No 2');
  });

  it('sorts houses naturally across single-letter and alphanumeric blocks', () => {
    const unsorted = [
      { block: 'F4', houseNumber: 3 },
      { block: 'D2', houseNumber: 6 },
      { block: 'B', houseNumber: 11 },
      { block: 'B1', houseNumber: 5 },
      { block: 'D1', houseNumber: 2 },
      { block: 'B', houseNumber: 2 },
    ];
    const sorted = [...unsorted].sort(compareHousesNatural).map((h) => `${h.block} No ${h.houseNumber}`);
    expect(sorted).toEqual(['B No 2', 'B No 11', 'B1 No 5', 'D1 No 2', 'D2 No 6', 'F4 No 3']);
  });
});

describe('Date validation and CSV formula injection protection', () => {
  it('validates real calendar ISO dates and computes next month start safely', () => {
    expect(isValidIsoDate('2026-02-28')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2026-02-31')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(getNextMonthStartIso(2026, 2)).toBe('2026-03-01');
    expect(getNextMonthStartIso(2026, 12)).toBe('2027-01-01');
    expect(getWibTodayIso(new Date('2026-12-25T18:00:00Z'))).toBe('2026-12-26');
  });

  it('neutralizes Excel formula injection while preserving numbers and quoting commas', () => {
    expect(sanitizeCsvCell('=CMD|"/C calc"!A0')).toBe(`"'=CMD|""/C calc""!A0"`);
    expect(sanitizeCsvCell('+SUM(A1:A5)')).toBe("'+SUM(A1:A5)");
    expect(sanitizeCsvCell('-1000')).toBe("'-1000");
    expect(sanitizeCsvCell('@HYPERLINK("http://evil")')).toBe(`"'@HYPERLINK(""http://evil"")"`);
    expect(sanitizeCsvCell(-150000)).toBe('-150000');
    expect(sanitizeCsvCell('Budi, Santoso')).toBe('"Budi, Santoso"');
  });
});

describe('Bulk CSV house import parser', () => {
  it('parses mixed single-column and multi-column CSV with deduplication', () => {
    const csv = [
      'nomor_rumah,status,hunian,catatan',
      'F4 No 3,aktif,pemilik,',
      'B No 11,nonaktif,kosong,Rumah belum dihuni',
      'D1,2,aktif,kontrak,Penyewa baru',
      'D2 No 6',
      'D1 No 2,aktif,pemilik,Duplikat',
      'BARIS RUSAK',
    ].join('\n');

    const { rows, errors } = parseHousesCsv(csv);
    expect(rows.map((r) => r.display_label)).toEqual(['B No 11', 'D1 No 2', 'D2 No 6', 'F4 No 3']);
    expect(rows[0]).toMatchObject({ status: 'inactive', occupancy_type: 'vacant' });
    expect(rows[1]).toMatchObject({ status: 'active', occupancy_type: 'tenant' });
    expect(errors.length).toBe(2);
  });
});
