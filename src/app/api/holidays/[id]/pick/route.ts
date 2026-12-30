import { NextRequest, NextResponse } from 'next/server';
import { endOfYear, startOfYear } from 'date-fns';
import { getAuthenticatedUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/audit';
import { getOptionalHolidayLimit, pickBlockReason } from '@/lib/holidays';

type Params = { params: Promise<{ id: string }> };

async function handle(req: NextRequest, { params }: Params, pick: boolean) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const fail = (error: string) => NextResponse.json({ error }, { status: 400 });
    const { id } = await params;
    const [employee, holiday, limit] = await Promise.all([
      prisma.employee.findFirst({ where: { userId: user.userId, tenantId: user.tenantId }, select: { id: true } }),
      prisma.holiday.findFirst({ where: { id, tenantId: user.tenantId } }),
      getOptionalHolidayLimit(user.tenantId),
    ]);
    if (!holiday) return NextResponse.json({ error: 'Holiday not found.' }, { status: 404 });
    if (limit === null) return fail('Optional holiday selection is not enabled for your company.');
    if (!employee) return fail('Your login has no employee record.');
    const blocked = pickBlockReason(holiday);
    if (blocked) return fail(blocked);

    // Serializable, so two quick clicks cannot take an employee past the limit.
    const changed = await prisma.$transaction(
      async (tx) => {
        const where = { employeeId: employee.id, holidayId: holiday.id };
        if (!pick) return (await tx.holidayOptIn.deleteMany({ where })).count > 0;
        if (await tx.holidayOptIn.findFirst({ where })) return false;
        const used = await tx.holidayOptIn.count({
          where: {
            employeeId: employee.id,
            holiday: { isOptional: true, date: { gte: startOfYear(holiday.date), lte: endOfYear(holiday.date) } },
          },
        });
        if (used >= limit) return null;
        await tx.holidayOptIn.create({ data: { tenantId: user.tenantId, ...where } });
        return true;
      },
      { isolationLevel: 'Serializable' }
    );
    if (changed === null) return fail(`You can pick only ${limit} optional holidays in a year.`);

    if (changed) {
      await createAuditLog({
        tenantId: user.tenantId,
        actorId: user.userId,
        actorRole: user.roles[0] || 'EMPLOYEE',
        action: pick ? 'CREATE' : 'DELETE',
        entityType: 'HOLIDAY_PICK',
        entityId: holiday.id,
        afterState: { employeeId: employee.id, holiday: holiday.name, picked: pick },
      });
    }
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to update your selection' }, { status: 500 });
  }
}

export async function POST(req: NextRequest, ctx: Params) {
  return handle(req, ctx, true);
}

export async function DELETE(req: NextRequest, ctx: Params) {
  return handle(req, ctx, false);
}
