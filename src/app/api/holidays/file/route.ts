import { NextRequest, NextResponse } from 'next/server';
import { format, startOfDay } from 'date-fns';
import { getAuthenticatedUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { can, forbidden } from '@/lib/access';
import { createAuditLog } from '@/lib/audit';
import { holidaysToCsv, planHolidayImport } from '@/lib/holiday-file';
import type { AuthUser } from '@/lib/types';

const canManage = (user: AuthUser) => can(user, 'org:manage') || can(user, 'leave:configure');

async function load(tenantId: string) {
  const [holidays, branches] = await Promise.all([
    prisma.holiday.findMany({ where: { tenantId }, orderBy: [{ date: 'asc' }, { name: 'asc' }] }),
    prisma.branchLocation.findMany({ where: { tenantId }, select: { id: true, name: true } }),
  ]);
  return { holidays: holidays.map((h) => ({ ...h, date: format(h.date, 'yyyy-MM-dd') })), branches };
}

/** GET /api/holidays/file?year=2027 (or ALL) -> the company's holidays as CSV. */
export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!canManage(user)) return forbidden('Only Company Admin or HR Admin can manage holidays.');

    const year = req.nextUrl.searchParams.get('year') || 'ALL';
    const { holidays, branches } = await load(user.tenantId);
    const chosen = /^\d{4}$/.test(year) ? holidays.filter((h) => h.date.startsWith(year)) : holidays;

    return new NextResponse(holidaysToCsv(chosen, branches), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="holidays-${/^\d{4}$/.test(year) ? year : 'all'}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/** POST /api/holidays/file { csv } -> adds and updates holidays from the file, all or nothing. */
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!canManage(user)) return forbidden('Only Company Admin or HR Admin can manage holidays.');

    const { csv } = await req.json();
    if (typeof csv !== 'string' || !csv.trim() || csv.length > 200_000) {
      return NextResponse.json({ error: 'Choose a CSV file with holidays.' }, { status: 400 });
    }

    const { holidays, branches } = await load(user.tenantId);
    const { changes, unchanged, errors } = planHolidayImport(csv, holidays, branches);
    if (errors.length) {
      return NextResponse.json({ error: `Nothing was saved. ${errors.slice(0, 5).join(' ')}` }, { status: 400 });
    }

    await prisma.$transaction(
      changes.map(({ id, date, ...rest }) => {
        const data = { ...rest, date: startOfDay(new Date(`${date}T00:00:00`)) };
        return id
          ? prisma.holiday.update({ where: { id }, data })
          : prisma.holiday.create({ data: { ...data, tenantId: user.tenantId } });
      }),
    );

    const added = changes.filter((c) => !c.id).length;
    const summary = { added, updated: changes.length - added, unchanged };
    await createAuditLog({
      tenantId: user.tenantId,
      actorId: user.userId,
      actorRole: user.roles[0] || 'HR_ADMIN',
      action: 'IMPORT',
      entityType: 'HOLIDAY',
      entityId: user.tenantId,
      beforeState: holidays.filter((h) => changes.some((c) => c.id === h.id)),
      afterState: { ...summary, changes },
    });
    return NextResponse.json(summary);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to import holidays' }, { status: 500 });
  }
}
