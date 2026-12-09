import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireFaceAdmin } from '@/lib/face/hr-auth';

/** GET /api/face/employees?search= — employees with their face enrollment and consent status. */
export async function GET(req: NextRequest) {
  const a = await requireFaceAdmin(req);
  if (a.response) return a.response;
  const search = (req.nextUrl.searchParams.get('search') || '').trim();
  const employees = await prisma.employee.findMany({
    where: {
      tenantId: a.user.tenantId,
      status: { notIn: ['EXITED', 'ARCHIVED', 'DRAFT'] },
      ...(search
        ? {
            OR: [
              { employeeCode: { contains: search, mode: 'insensitive' } },
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    select: { id: true, employeeCode: true, firstName: true, lastName: true },
    orderBy: { employeeCode: 'asc' },
    take: 200,
  });
  const ids = employees.map((e) => e.id);
  const [templates, consents] = await Promise.all([
    prisma.faceTemplate.findMany({ where: { tenantId: a.user.tenantId, employeeId: { in: ids }, deletedAt: null } }),
    prisma.faceConsent.findMany({ where: { tenantId: a.user.tenantId, employeeId: { in: ids } } }),
  ]);
  const t = new Map(templates.map((x) => [x.employeeId, x]));
  const c = new Map(consents.map((x) => [x.employeeId, x]));
  return NextResponse.json({
    employees: employees.map((e) => ({
      id: e.id,
      employeeCode: e.employeeCode,
      name: `${e.firstName} ${e.lastName}`.trim(),
      enrolled: !!t.get(e.id),
      photoCount: t.get(e.id)?.photoCount ?? 0,
      enrolledAt: t.get(e.id)?.updatedAt ?? null,
      consent: c.get(e.id)?.status ?? null,
    })),
  });
}
