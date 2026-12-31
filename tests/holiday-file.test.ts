import { describe, it, expect } from 'vitest';
import { holidaysToCsv, parseFileDate, planHolidayImport, type FileHoliday } from '../src/lib/holiday-file';

const branches = [{ id: 'b1', name: 'Hyderabad, HQ' }];
const existing: FileHoliday[] = [
  { id: 'h1', name: 'Republic Day', date: '2027-01-26', isOptional: false, branchLocationId: null },
  { id: 'h2', name: 'Ugadi', date: '2027-04-07', isOptional: true, branchLocationId: 'b1' },
];
const file = (...rows: string[]) => ['ID,Holiday name,Date (DD-MM-YYYY),Location,Optional (Yes/No)', ...rows].join('\r\n');

describe('Holiday file', () => {
  it('uploads the downloaded file without changing anything', () => {
    expect(planHolidayImport(holidaysToCsv(existing, branches), existing, branches)).toEqual({ changes: [], unchanged: 2, errors: [] });
  });

  it('updates a row by ID and adds a row without one', () => {
    const r = planHolidayImport(file('h1,Republic Day,27/01/2027,All Locations,No', ',New Year,01-01-2027,,'), existing, branches);
    expect(r.errors).toEqual([]);
    expect(r.changes).toEqual([
      { id: 'h1', name: 'Republic Day', date: '2027-01-27', isOptional: false, branchLocationId: null },
      { id: null, name: 'New Year', date: '2027-01-01', isOptional: false, branchLocationId: null },
    ]);
  });

  it('reports bad rows and clashes', () => {
    const r = planHolidayImport(
      file(',A,31-02-2027,,', ',B,01-03-2027,Nowhere,', 'h2,Republic Day,26-01-2027,,No'),
      existing,
      branches,
    );
    expect(r.errors.length).toBe(3);
  });

  it('reads the date formats a spreadsheet may save', () => {
    expect(['2027-1-5', '05-01-2027', '5/1/2027'].map(parseFileDate)).toEqual(['2027-01-05', '2027-01-05', '2027-01-05']);
    expect(parseFileDate('Jan 5')).toBeNull();
  });
});
