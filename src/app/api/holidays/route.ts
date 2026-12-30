import { NextRequest, NextResponse } from 'next/server';
import { startOfDay } from 'date-fns';
import { getAuthenticatedUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { can, forbidden } from '@/lib/access';
import { createAuditLog } from '@/lib/audit';
import { applicableHolidays, getOptionalHolidayLimit, pickBlockReason } from '@/lib/holidays';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function parseHolidayDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return null;
  const d = new Date(`${value}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : startOfDay(d);
}

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const yearParam = searchParams.get('year');
    const upcoming = searchParams.get('upcoming') === 'true';

    const where: any = { tenantId: user.tenantId };
    if (upcoming) {
      where.date = { gte: startOfDay(new Date()) };
    } else if (yearParam && /^\d{4}$/.test(yearParam)) {
      const y = Number(yearParam);
      where.date = {
        gte: new Date(`${y}-01-01T00:00:00`),
        lte: new Date(`${y}-12-31T23:59:59`),
      };
    }

    const [limit, employee] = await Promise.all([
      getOptionalHolidayLimit(user.tenantId),
      prisma.employee.findFirst({ where: { userId: user.userId, tenantId: user.tenantId }, select: { id: true } }),
    ]);
    const picks = employee
      ? await prisma.holidayOptIn.findMany({ where: { employeeId: employee.id }, select: { holidayId: true } })
      : [];
    const pickedIds = new Set(picks.map((p) => p.holidayId));

    const [holidays, upcomingHolidays] = await Promise.all([
      prisma.holiday.findMany({
        where,
        include: { branchLocation: { select: { id: true, name: true } } },
        orderBy: { date: 'asc' },
      }),
      prisma.holiday.findMany({
        where: {
          tenantId: user.tenantId,
          date: { gte: startOfDay(new Date()) },
        },
        include: { branchLocation: { select: { id: true, name: true } } },
        orderBy: { date: 'asc' },
      }),
    ]);

    const nextHoliday = applicableHolidays(upcomingHolidays, limit, pickedIds)[0] || null;

    // HR sees who picked each optional holiday.
    const pickedBy: Record<string, string[]> = {};
    if (limit !== null && (can(user, 'org:manage') || can(user, 'leave:configure'))) {
      const all = await prisma.holidayOptIn.findMany({
        where: { tenantId: user.tenantId },
        select: { holidayId: true, employee: { select: { firstName: true, lastName: true } } },
      });
      for (const p of all) {
        (pickedBy[p.holidayId] ||= []).push(`${p.employee.firstName} ${p.employee.lastName}`.trim());
      }
    }

    return NextResponse.json({
      holidays: holidays.map((h) => ({
        ...h,
        picked: pickedIds.has(h.id),
        blockReason: h.isOptional ? pickBlockReason(h) : null,
        pickedBy: pickedBy[h.id]?.sort() || [],
      })),
      nextHoliday,
      optionalLimit: limit,
      canPick: limit !== null && !!employee,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to load holidays' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!can(user, 'org:manage') && !can(user, 'leave:configure')) {
      return forbidden('Only Company Admin or HR Admin can manage holidays.');
    }

    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const date = parseHolidayDate(body.date);
    const isOptional = Boolean(body.isOptional);
    const branchLocationId =
      typeof body.branchLocationId === 'string' && body.branchLocationId.trim()
        ? body.branchLocationId.trim()
        : null;

    if (!name) {
      return NextResponse.json({ error: 'Holiday name is required.' }, { status: 400 });
    }
    if (!date) {
      return NextResponse.json({ error: 'Valid date (YYYY-MM-DD) is required.' }, { status: 400 });
    }

    if (branchLocationId) {
      const branch = await prisma.branchLocation.findFirst({
        where: { id: branchLocationId, tenantId: user.tenantId },
        select: { id: true },
      });
      if (!branch) {
        return NextResponse.json({ error: 'Invalid office location.' }, { status: 400 });
      }
    }

    const existing = await prisma.holiday.findUnique({
      where: {
        tenantId_date_name: {
          tenantId: user.tenantId,
          date,
          name,
        },
      },
    });
    if (existing) {
      return NextResponse.json({ error: 'A holiday with this name and date already exists.' }, { status: 400 });
    }

    const holiday = await prisma.holiday.create({
      data: {
        tenantId: user.tenantId,
        name,
        date,
        isOptional,
        branchLocationId,
      },
      include: { branchLocation: { select: { id: true, name: true } } },
    });

    await createAuditLog({
      tenantId: user.tenantId,
      actorId: user.userId,
      actorRole: user.roles[0] || 'HR_ADMIN',
      action: 'CREATE',
      entityType: 'HOLIDAY',
      entityId: holiday.id,
      afterState: holiday,
    });

    return NextResponse.json({ holiday }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to create holiday' }, { status: 500 });
  }
}
