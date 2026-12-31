import { describe, it, expect } from 'vitest';
import { attendanceRegisterCsv } from '../src/lib/attendance/register';

describe('Attendance register', () => {
  const csv = attendanceRegisterCsv(
    2,
    2027,
    [{ id: 'a', code: 'E1', name: '=cmd "x"', department: 'HR' }],
    [
      { employeeId: 'a', day: 1, status: 'PRESENT' },
      { employeeId: 'a', day: 2, status: 'ABSENT' },
      { employeeId: 'other', day: 3, status: 'PRESENT' },
    ],
  );
  const [header, row] = csv.slice(1).split('\r\n').map((l) => l.slice(1, -1).split('","'));

  it('has a column for every day of the month and the totals', () => {
    expect(header.length).toBe(3 + 28 + 6);
    expect(header[3]).toBe('01-02-2027');
  });

  it('marks each day, counts totals and defuses formulas', () => {
    expect(row.slice(3, 6)).toEqual(['P', 'A', '']);
    expect(row.slice(-6)).toEqual(['1', '1', '0', '0', '0', '0']);
    expect(row[1]).toBe(`'=cmd ""x""`);
  });
});
