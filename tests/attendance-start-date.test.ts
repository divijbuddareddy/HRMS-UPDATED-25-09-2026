import { describe, it, expect } from 'vitest';
import { isValidStartDate } from '../src/lib/attendance/settings';

describe('Attendance start date', () => {
  it('accepts real YYYY-MM-DD dates only', () => {
    expect(isValidStartDate('2026-12-11')).toBe(true);
    for (const v of ['', '11-12-2026', '2026-13-01', '2026/12/11', 'soon', null, 20261211, '1999-01-01']) {
      expect(isValidStartDate(v as any)).toBe(false);
    }
  });
});
