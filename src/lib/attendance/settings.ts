import { startOfDay } from 'date-fns';
import { prisma } from '../prisma';

/**
 * Company attendance start date ("YYYY-MM-DD", kept in Tenant.settings.attendanceStartDate).
 * Before this date the company was not using the HRMS for attendance, so no day before it is ever
 * marked ABSENT (which payroll would count as loss of pay).
 */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function parseSettings(raw: string | null | undefined): any {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function isValidStartDate(v: unknown): v is string {
  if (typeof v !== 'string' || !ISO_DATE.test(v)) return false;
  const d = new Date(`${v}T00:00:00`);
  return !Number.isNaN(d.getTime()) && d.getFullYear() > 2000;
}

/** The start date as a string, or null when the company has not set one. */
export async function getAttendanceStartDateString(tenantId: string): Promise<string | null> {
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } });
  const v = parseSettings(t?.settings).attendanceStartDate;
  return isValidStartDate(v) ? v : null;
}

/** The start of that day in the server's time zone (same basis as the attendance engine), or null. */
export async function getAttendanceStartDate(tenantId: string): Promise<Date | null> {
  const s = await getAttendanceStartDateString(tenantId);
  return s ? startOfDay(new Date(`${s}T00:00:00`)) : null;
}

/** Saves the date (null clears it) and removes ABSENT days before it. Returns how many were removed. */
export async function setAttendanceStartDate(tenantId: string, value: string | null): Promise<{ removedAbsentDays: number }> {
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } });
  const settings = parseSettings(t?.settings);
  if (value) settings.attendanceStartDate = value;
  else delete settings.attendanceStartDate;
  await prisma.tenant.update({ where: { id: tenantId }, data: { settings: JSON.stringify(settings) } });
  if (!value) return { removedAbsentDays: 0 };
  const removed = await prisma.dailyAttendanceRecord.deleteMany({
    where: {
      tenantId,
      status: 'ABSENT',
      isRegularized: false,
      date: { lt: startOfDay(new Date(`${value}T00:00:00`)) },
    },
  });
  return { removedAbsentDays: removed.count };
}
