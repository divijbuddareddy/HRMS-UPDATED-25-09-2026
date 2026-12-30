import { isWeekend, startOfDay } from 'date-fns';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * How many optional holidays each employee may pick per year. Set per company in
 * Tenant.settings.optionalHolidayLimit; null means the company does not use picking,
 * and every holiday (optional or not) applies to everyone.
 */
export async function getOptionalHolidayLimit(tenantId: string, db: Db = prisma): Promise<number | null> {
  const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } });
  try {
    const limit = JSON.parse(tenant?.settings || '{}').optionalHolidayLimit;
    return Number.isInteger(limit) && limit >= 0 ? limit : null;
  } catch {
    return null;
  }
}

export function applicableHolidays<T extends { id: string; isOptional: boolean }>(
  holidays: T[],
  limit: number | null,
  pickedIds: ReadonlySet<string>
): T[] {
  if (limit === null) return holidays;
  return holidays.filter((h) => !h.isOptional || pickedIds.has(h.id));
}

/** Holidays in the range that apply to this employee. */
export async function holidaysForEmployee(
  tenantId: string,
  employeeId: string,
  from: Date,
  to: Date,
  db: Db = prisma
) {
  const holidays = await db.holiday.findMany({
    where: { tenantId, date: { gte: from, lte: to } },
    orderBy: { date: 'asc' },
  });
  if (!holidays.some((h) => h.isOptional)) return holidays;
  const limit = await getOptionalHolidayLimit(tenantId, db);
  if (limit === null) return holidays;
  const picks = await db.holidayOptIn.findMany({
    where: { tenantId, employeeId },
    select: { holidayId: true },
  });
  return applicableHolidays(holidays, limit, new Set(picks.map((p) => p.holidayId)));
}

/** Why an optional holiday cannot be picked or removed today, or null if it can. */
export function pickBlockReason(holiday: { date: Date; isOptional: boolean }, now = new Date()): string | null {
  if (!holiday.isOptional) return 'Only optional holidays can be picked.';
  if (isWeekend(holiday.date)) return 'This holiday falls on a weekend, which is already a day off.';
  if (holiday.date <= startOfDay(now)) return 'This holiday date has already arrived.';
  return null;
}
