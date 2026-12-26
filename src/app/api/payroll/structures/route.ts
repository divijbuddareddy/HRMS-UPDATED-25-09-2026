import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { can, forbidden } from '@/lib/access';
import { createAuditLog } from '@/lib/audit';

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const structures = await prisma.salaryStructure.findMany({
      where: { tenantId: user.tenantId },
      include: {
        components: { orderBy: { sortOrder: 'asc' } },
        _count: { select: { assignments: true } },
      },
    });

    return NextResponse.json({ structures });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!can(user, 'payroll:manage')) {
      return forbidden('Only Finance or the company owner can manage salary structures.');
    }

    const body = await req.json();
    const { name, code, description, isDefault, components } = body;

    if (!name || !code) {
      return NextResponse.json({ error: 'Structure name and code are required' }, { status: 400 });
    }

    const structure = await prisma.$transaction(async (tx) => {
      if (isDefault) {
        await tx.salaryStructure.updateMany({
          where: { tenantId: user.tenantId },
          data: { isDefault: false },
        });
      }

      const created = await tx.salaryStructure.create({
        data: {
          tenantId: user.tenantId,
          name,
          code,
          description,
          isDefault: Boolean(isDefault),
        },
      });

      if (components && Array.isArray(components)) {
        for (let i = 0; i < components.length; i++) {
          const comp = components[i];
          await tx.salaryComponent.create({
            data: {
              structureId: created.id,
              name: comp.name,
              code: comp.code,
              componentType: comp.componentType || 'EARNING',
              calculationType: comp.calculationType || 'FORMULA',
              valueOrFormula: comp.valueOrFormula,
              isTaxable: comp.isTaxable ?? true,
              isPartOfCtc: comp.isPartOfCtc ?? true,
              isPartOfGross: comp.isPartOfGross ?? true,
              isStatutory: comp.isStatutory ?? false,
              sortOrder: i + 1,
            },
          });
        }
      }

      return created;
    });

    await createAuditLog({
      tenantId: user.tenantId,
      actorId: user.userId,
      actorRole: user.roles[0],
      action: 'CREATE_SALARY_STRUCTURE',
      entityType: 'SALARY_STRUCTURE',
      entityId: structure.id,
      afterState: structure,
    });

    return NextResponse.json(structure, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!can(user, 'payroll:manage')) {
      return forbidden('Only Finance or the company owner can manage salary structures.');
    }

    const id = new URL(req.url).searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Structure id is required' }, { status: 400 });

    const structure = await prisma.salaryStructure.findFirst({
      where: { id, tenantId: user.tenantId },
      include: { _count: { select: { assignments: true } } },
    });
    if (!structure) return NextResponse.json({ error: 'Salary structure not found' }, { status: 404 });

    if (structure.isDefault) {
      return NextResponse.json({ error: 'The default structure cannot be deleted. Make another structure the default first.' }, { status: 409 });
    }
    // Deleting a structure would also delete every salary assigned to it, so it is blocked while in use.
    if (structure._count.assignments > 0) {
      return NextResponse.json(
        { error: `${structure._count.assignments} salary record(s) use this structure. Move those employees to another structure first.` },
        { status: 409 },
      );
    }

    await prisma.salaryStructure.delete({ where: { id: structure.id } });

    await createAuditLog({
      tenantId: user.tenantId,
      actorId: user.userId,
      actorRole: user.roles[0],
      action: 'DELETE_SALARY_STRUCTURE',
      entityType: 'SALARY_STRUCTURE',
      entityId: structure.id,
      beforeState: { name: structure.name, code: structure.code },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!can(user, 'payroll:manage')) {
      return forbidden('Only Finance or the company owner can manage salary structures.');
    }

    const id = new URL(req.url).searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Structure id is required' }, { status: 400 });

    const body = await req.json();
    const { name, code, description, isDefault, components } = body;
    if (!name || !code) {
      return NextResponse.json({ error: 'Structure name and code are required' }, { status: 400 });
    }

    const existing = await prisma.salaryStructure.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!existing) return NextResponse.json({ error: 'Salary structure not found' }, { status: 404 });

    const codeTaken = await prisma.salaryStructure.findFirst({
      where: { tenantId: user.tenantId, code, NOT: { id } },
      select: { id: true },
    });
    if (codeTaken) return NextResponse.json({ error: 'Another structure already uses this code.' }, { status: 409 });

    // The current default stays the default until another structure is made the default.
    const makeDefault = existing.isDefault || Boolean(isDefault);

    const updated = await prisma.$transaction(async (tx) => {
      if (makeDefault && !existing.isDefault) {
        await tx.salaryStructure.updateMany({ where: { tenantId: user.tenantId }, data: { isDefault: false } });
      }

      const row = await tx.salaryStructure.update({
        where: { id: existing.id },
        data: { name, code, description, isDefault: makeDefault },
      });

      if (Array.isArray(components)) {
        await tx.salaryComponent.deleteMany({ where: { structureId: existing.id } });
        for (let i = 0; i < components.length; i++) {
          const comp = components[i];
          await tx.salaryComponent.create({
            data: {
              structureId: existing.id,
              name: comp.name,
              code: comp.code,
              componentType: comp.componentType || 'EARNING',
              calculationType: comp.calculationType || 'FORMULA',
              valueOrFormula: comp.valueOrFormula,
              isTaxable: comp.isTaxable ?? true,
              isPartOfCtc: comp.isPartOfCtc ?? true,
              isPartOfGross: comp.isPartOfGross ?? true,
              isStatutory: comp.isStatutory ?? false,
              sortOrder: i + 1,
            },
          });
        }
      }
      return row;
    });

    await createAuditLog({
      tenantId: user.tenantId,
      actorId: user.userId,
      actorRole: user.roles[0],
      action: 'UPDATE_SALARY_STRUCTURE',
      entityType: 'SALARY_STRUCTURE',
      entityId: updated.id,
      beforeState: { name: existing.name, code: existing.code },
      afterState: { name: updated.name, code: updated.code },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
