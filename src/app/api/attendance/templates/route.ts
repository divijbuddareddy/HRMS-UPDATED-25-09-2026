import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authenticateConnector } from '@/lib/face/connector-auth';
import { MODEL_VERSION } from '@/lib/face/constants';

/** GET /api/attendance/templates?since=<cursor> — enrolled faces for this company only. */
export async function GET(req: NextRequest) {
  const auth = await authenticateConnector(req);
  if (auth.response) return auth.response;
  const tenantId = auth.connector.tenantId;

  // Employees who left since enrollment lose their template now (it then shows up as a delete below).
  const stale = await prisma.employee.findMany({
    where: { tenantId, status: { in: ['EXITED', 'ARCHIVED'] } },
    select: { id: true },
  });
  if (stale.length) {
    await prisma.faceTemplate.updateMany({
      where: { tenantId, employeeId: { in: stale.map((e) => e.id) }, deletedAt: null },
      data: { deletedAt: new Date(), templatesJson: '[]', photoCount: 0 },
    });
  }

  const sinceParam = req.nextUrl.searchParams.get('since') || '';
  const since = sinceParam ? new Date(sinceParam) : null;
  if (since && Number.isNaN(since.getTime())) return NextResponse.json({ error: 'Bad cursor' }, { status: 400 });

  const rows = await prisma.faceTemplate.findMany({
    where: {
      tenantId,
      ...(since ? { updatedAt: { gt: since } } : { deletedAt: null }),
    },
    orderBy: { updatedAt: 'asc' },
    take: 500,
  });
  const employees = await prisma.employee.findMany({
    where: { tenantId, id: { in: rows.map((r) => r.employeeId) } },
    select: { id: true, employeeCode: true, firstName: true, lastName: true },
  });
  const byId = new Map(employees.map((e) => [e.id, e]));

  const upserts: { employee_id: string; name: string; templates: string[] }[] = [];
  const deletes: string[] = [];
  for (const r of rows) {
    const e = byId.get(r.employeeId);
    if (!e) continue;
    if (r.deletedAt) deletes.push(e.employeeCode);
    else upserts.push({ employee_id: e.employeeCode, name: `${e.firstName} ${e.lastName}`.trim(), templates: JSON.parse(r.templatesJson) });
  }
  const cursor = rows.length ? rows[rows.length - 1].updatedAt.toISOString() : sinceParam;
  return NextResponse.json({ cursor, model_version: MODEL_VERSION, upserts, deletes });
}
