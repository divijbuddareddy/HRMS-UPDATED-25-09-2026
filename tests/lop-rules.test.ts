import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({} as any));
vi.mock('@/lib/prisma', () => ({ prisma: db }));
vi.mock('@/lib/audit', () => ({ createAuditLog: vi.fn() }));
vi.mock('@/lib/payroll/salaries', () => ({ syncAllSalaryHistories: vi.fn(), salaryForPeriod: vi.fn() }));

import { processDailyAttendanceRecord } from '@/lib/attendance/engine';
import { executePayrollCycleRun, computeEmployeePayrollItem } from '@/lib/payroll/engine';
import { salaryForPeriod } from '@/lib/payroll/salaries';

describe('LOP rules', () => {
  beforeEach(() => {
    db.employee = { findUnique: vi.fn().mockResolvedValue({ id: 'e1' }), findMany: vi.fn().mockResolvedValue([{ id: 'e1' }]) };
    db.shiftPolicy = { findFirst: vi.fn().mockResolvedValue({ id: 's', startTime: '10:00', endTime: '18:00', graceMinutes: 15 }) };
    db.holiday = { findMany: vi.fn().mockResolvedValue([]) };
    db.leaveRequest = { findFirst: vi.fn().mockResolvedValue({ isHalfDay: false, leaveType: { isPaid: false } }) };
    db.rawAttendancePunch = { findMany: vi.fn().mockResolvedValue([]) };
    db.dailyAttendanceRecord = { findUnique: vi.fn().mockResolvedValue(null), upsert: vi.fn(async (a: any) => a.create) };
  });

  it('keeps a weekend inside unpaid leave as a week off', async () => {
    const rec = await processDailyAttendanceRecord('t', 'e1', new Date(2026, 11, 19)); // Saturday
    expect(rec?.status).toBe('WEEK_OFF');
  });

  it('still marks a weekday of unpaid leave as LOP', async () => {
    const rec = await processDailyAttendanceRecord('t', 'e1', new Date(2026, 11, 18)); // Friday
    expect(rec?.status).toBe('LOP');
  });

  it('does not recalculate over a manual payroll override', async () => {
    db.payrollCycle = { findUnique: vi.fn().mockResolvedValue({ id: 'c' }) };
    db.payrollRun = { findFirst: vi.fn().mockResolvedValue({ id: 'r', status: 'CALCULATED' }), update: vi.fn(async (a: any) => a.data) };
    db.payrollItem = {
      findMany: vi.fn().mockResolvedValue([{ employeeId: 'e1', grossEarnings: 100, totalDeductions: 10, netSalary: 90, employerCost: 110 }]),
      upsert: vi.fn(),
    };
    const run: any = await executePayrollCycleRun({ tenantId: 't', month: 12, year: 2026, actor: { userId: 'u', roles: [] } as any });
    expect(db.payrollItem.upsert).not.toHaveBeenCalled();
    expect(run.totalNetPay).toBe(90);
  });
});

describe('Half-day paid leave', () => {
  const day = new Date(2026, 11, 23);
  const at = (h: number) => new Date(2026, 11, 23, h);

  async function lop(record: object) {
    db.dailyAttendanceRecord = { findMany: vi.fn().mockResolvedValue([{ date: day, status: 'HALF_DAY', ...record }]) };
    db.leaveRequest = { findMany: vi.fn().mockResolvedValue([{ isHalfDay: true, startDate: day, totalDays: 0.5 }]) };
    db.taxDeclaration = { findFirst: vi.fn().mockResolvedValue(null) };
    db.tenant = { findUnique: vi.fn().mockResolvedValue(null) };
    db.exitRequest = { findFirst: vi.fn().mockResolvedValue(null) };
    vi.mocked(salaryForPeriod).mockResolvedValue({
      ctc: 120000, taxRegime: 'NEW', structure: { components: [] }, employee: { joiningDate: new Date(2026, 0, 1) },
    } as any);
    const item = await computeEmployeePayrollItem({ tenantId: 't', employeeId: 'e1', month: 12, year: 2026, totalCalendarDays: 31 });
    return item.unpaidLopDays;
  }

  it('charges no LOP when the other half was worked', async () => {
    expect(await lop({ firstCheckIn: at(14), lastCheckOut: at(18) })).toBe(0);
  });

  it('charges half a day when the other half was not attended', async () => {
    expect(await lop({ firstCheckIn: null, lastCheckOut: null })).toBe(0.5);
  });
});
