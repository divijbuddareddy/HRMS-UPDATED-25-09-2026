import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { departmentHeadFor } from '@/lib/org/departments';
import { sanitizeEmployeeForUser } from '@/lib/rbac';
import { can, canViewEmployee, forbidden } from '@/lib/access';
import { createAuditLog } from '@/lib/audit';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const employee = await prisma.employee.findUnique({
      where: { id },
      include: {
        legalEntity: true,
        branchLocation: true,
        department: true,
        designation: true,
        grade: true,
        reportingManager: true,
        identity: true,
        bank: true,
        emergencyContacts: true,
        salaryAssignments: {
          where: { isCurrent: true },
          include: { structure: { include: { components: true } } },
        },
      },
    });

    if (!employee || employee.tenantId !== user.tenantId) {
      return NextResponse.json({ error: 'Employee not found' }, { status: 404 });
    }

    // Own record; HR (company-wide) / manager (direct reports) via team:view; Finance needs the
    // whole directory for payroll and full-and-final settlement.
    const allowed = can(user, 'payroll:manage') || (await canViewEmployee(user, id, 'team:view'));
    if (!allowed) {
      return forbidden('You can only view your own profile or your team members.');
    }

    const sanitized = sanitizeEmployeeForUser(employee, user);
    return NextResponse.json(sanitized);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // Only HR (employees:manage) or the company owner can edit employee records
    if (!can(user, 'employees:manage')) {
      return forbidden('Only HR or the company owner can edit employee records.');
    }
    // Nobody edits their own HR record (status, reporting manager, ...) through this endpoint.
    if (user.employeeId && user.employeeId === id) {
      return forbidden('You cannot edit your own employee record. Ask another HR administrator.');
    }

    const body = await req.json();
    const existing = await prisma.employee.findUnique({
      where: { id },
      include: { identity: true, bank: true },
    });

    if (!existing || existing.tenantId !== user.tenantId) {
      return NextResponse.json({ error: 'Employee not found' }, { status: 404 });
    }

    // Moving to another department: the new department's head becomes the reporting manager, unless
    // HR picked a different manager in this same edit, or the employee had a manager who was not the
    // old department's head (a manager chosen by hand is kept).
    if (body.departmentId && body.departmentId !== existing.departmentId) {
      const pickedNew = !!body.reportingManagerId && body.reportingManagerId !== existing.reportingManagerId;
      if (!pickedNew) {
        const oldHead = await departmentHeadFor(user.tenantId, existing.departmentId, id);
        if (!existing.reportingManagerId || existing.reportingManagerId === oldHead) {
          const newHead = await departmentHeadFor(user.tenantId, body.departmentId, id);
          if (newHead) body.reportingManagerId = newHead;
        }
      }
    }

    // Reporting manager: '' / null clears it; otherwise must be another employee of this company,
    // and must not create a loop (A reports to B who reports to A).
    if (body.reportingManagerId !== undefined) {
      body.reportingManagerId = body.reportingManagerId || null;
      if (body.reportingManagerId) {
        if (body.reportingManagerId === id) {
          return NextResponse.json({ error: 'An employee cannot report to themselves.' }, { status: 400 });
        }
        const all = await prisma.employee.findMany({
          where: { tenantId: user.tenantId },
          select: { id: true, reportingManagerId: true },
        });
        const managerOf = new Map(all.map((e) => [e.id, e.reportingManagerId]));
        if (!managerOf.has(body.reportingManagerId)) {
          return NextResponse.json({ error: 'Reporting manager not found.' }, { status: 400 });
        }
        let cursor: string | null | undefined = body.reportingManagerId;
        for (let i = 0; cursor && i < all.length + 1; i++) {
          if (cursor === id) {
            return NextResponse.json(
              { error: 'That would create a loop: the chosen manager already reports (directly or indirectly) to this employee.' },
              { status: 400 },
            );
          }
          cursor = managerOf.get(cursor);
        }
      }
    }

    let parsedJoiningDate: Date | undefined;
    if (body.joiningDate !== undefined && body.joiningDate !== '') {
      const d = new Date(`${String(body.joiningDate).slice(0, 10)}T00:00:00`);
      if (Number.isNaN(d.getTime())) {
        return NextResponse.json({ error: 'Invalid joiningDate.' }, { status: 400 });
      }
      parsedJoiningDate = d;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const emp = await tx.employee.update({
        where: { id },
        data: {
          firstName: body.firstName ?? existing.firstName,
          lastName: body.lastName ?? existing.lastName,
          displayName: body.firstName && body.lastName ? `${body.firstName} ${body.lastName}` : existing.displayName,
          mobilePhone: body.mobilePhone ?? existing.mobilePhone,
          personalEmail: body.personalEmail ?? existing.personalEmail,
          departmentId: body.departmentId ?? existing.departmentId,
          designationId: body.designationId ?? existing.designationId,
          branchLocationId: body.branchLocationId ?? existing.branchLocationId,
          reportingManagerId: body.reportingManagerId !== undefined ? body.reportingManagerId : existing.reportingManagerId,
          status: body.status ?? existing.status,
          ...(parsedJoiningDate ? { joiningDate: parsedJoiningDate } : {}),
        },
      });

      if (body.panNumber || body.aadhaarNumber) {
        await tx.employeeIdentity.upsert({
          where: { employeeId: id },
          update: {
            panNumber: body.panNumber ?? existing.identity?.panNumber,
            aadhaarNumber: body.aadhaarNumber ?? existing.identity?.aadhaarNumber,
          },
          create: {
            employeeId: id,
            panNumber: body.panNumber,
            aadhaarNumber: body.aadhaarNumber,
          },
        });
      }

      if (body.bankAccountNumber && body.bankName) {
        await tx.employeeBank.upsert({
          where: { employeeId: id },
          update: {
            bankName: body.bankName,
            accountNumber: body.bankAccountNumber,
            ifscCode: body.bankIfsc || existing.bank?.ifscCode || '',
          },
          create: {
            employeeId: id,
            accountHolderName: `${emp.firstName} ${emp.lastName}`,
            bankName: body.bankName,
            accountNumber: body.bankAccountNumber,
            ifscCode: body.bankIfsc || '',
          },
        });
      }

      return emp;
    });

    await createAuditLog({
      tenantId: user.tenantId,
      actorId: user.userId,
      actorRole: user.roles[0],
      action: 'UPDATE_EMPLOYEE',
      entityType: 'EMPLOYEE',
      entityId: id,
      beforeState: existing,
      afterState: updated,
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // Only HR (employees:manage) or the company owner can delete employee records
    if (!can(user, 'employees:manage')) {
      return forbidden('Only HR or the company owner can delete employee records.');
    }
    if (user.employeeId && user.employeeId === id) {
      return forbidden('You cannot delete your own employee record.');
    }

    const existing = await prisma.employee.findUnique({
      where: { id },
      include: { user: true },
    });

    if (!existing || existing.tenantId !== user.tenantId) {
      return NextResponse.json({ error: 'Employee not found' }, { status: 404 });
    }

    await prisma.employee.delete({
      where: { id },
    });

    await createAuditLog({
      tenantId: user.tenantId,
      actorId: user.userId,
      actorRole: user.roles[0],
      action: 'DELETE_EMPLOYEE',
      entityType: 'EMPLOYEE',
      entityId: id,
      beforeState: existing,
    });

    return NextResponse.json({
      success: true,
      message: `Employee ${existing.firstName} ${existing.lastName} (${existing.employeeCode}) deleted successfully.`,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
