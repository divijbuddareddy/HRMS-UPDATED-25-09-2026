import { NextRequest, NextResponse } from 'next/server';
import { startOfDay } from 'date-fns';
import { getAuthenticatedUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { can, forbidden } from '@/lib/access';
import { createAuditLog } from '@/lib/audit';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function parseHolidayDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return null;
  const d = new Date(`${value}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : startOfDay(d);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!can(user, 'org:manage') && !can(user, 'leave:configure')) {
      return forbidden('Only Company Admin or HR Admin can manage holidays.');
    }

    const { id } = await params;
    const existing = await prisma.holiday.findFirst({
      where: { id, tenantId: user.tenantId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Holiday not found.' }, { status: 404 });
    }

    const body = await req.json();
    const name = body.name !== undefined ? String(body.name).trim() : existing.name;
    const date = body.date !== undefined ? parseHolidayDate(body.date) : existing.date;
    const isOptional = body.isOptional !== undefined ? Boolean(body.isOptional) : existing.isOptional;
    const branchLocationId =
      body.branchLocationId !== undefined
        ? (typeof body.branchLocationId === 'string' && body.branchLocationId.trim() ? body.branchLocationId.trim() : null)
        : existing.branchLocationId;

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

    const updated = await prisma.holiday.update({
      where: { id: existing.id },
      data: { name, date, isOptional, branchLocationId },
      include: { branchLocation: { select: { id: true, name: true } } },
    });

    await createAuditLog({
      tenantId: user.tenantId,
      actorId: user.userId,
      actorRole: user.roles[0] || 'HR_ADMIN',
      action: 'UPDATE',
      entityType: 'HOLIDAY',
      entityId: updated.id,
      beforeState: existing,
      afterState: updated,
    });

    return NextResponse.json({ holiday: updated });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to update holiday' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!can(user, 'org:manage') && !can(user, 'leave:configure')) {
      return forbidden('Only Company Admin or HR Admin can manage holidays.');
    }

    const { id } = await params;
    const existing = await prisma.holiday.findFirst({
      where: { id, tenantId: user.tenantId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Holiday not found.' }, { status: 404 });
    }

    await prisma.holiday.delete({ where: { id: existing.id } });

    await createAuditLog({
      tenantId: user.tenantId,
      actorId: user.userId,
      actorRole: user.roles[0] || 'HR_ADMIN',
      action: 'DELETE',
      entityType: 'HOLIDAY',
      entityId: existing.id,
      beforeState: existing,
    });

    return NextResponse.json({ deleted: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to delete holiday' }, { status: 500 });
  }
}
