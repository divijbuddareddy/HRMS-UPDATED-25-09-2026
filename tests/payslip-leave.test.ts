import { describe, it, expect } from 'vitest';
import { summarizeLeave } from '../src/lib/payroll/payslip-leave';

const casual = { name: 'Casual Leave', isPaid: true };
const d = (m: number, day: number) => new Date(2026, m - 1, day, 5, 30);

describe('Payslip leave summary', () => {
  it('lists dates and counts half days, skipping weekends and other months', () => {
    const s = summarizeLeave(
      [
        { startDate: d(11, 30), endDate: d(11, 30), isHalfDay: true, leaveType: casual },
        { startDate: d(10, 30), endDate: d(11, 3), isHalfDay: false, leaveType: casual },
      ],
      11,
      2026,
    );
    expect(s.total).toBe(2.5);
    expect(s.entries).toEqual(['02 Nov, 03 Nov - Casual Leave, paid', '30 Nov (half day) - Casual Leave, paid']);
  });

  it('reports zero when there is no leave', () => {
    expect(summarizeLeave([], 11, 2026)).toEqual({ total: 0, entries: [] });
  });
});
