import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireFaceAdmin } from '@/lib/face/hr-auth';

/** GET /api/face/events?limit= — latest recognitions (live log). */
export async function GET(req: NextRequest) {
  const a = await requireFaceAdmin(req);
  if (a.response) return a.response;
  const limit = Math.min(200, Math.max(1, parseInt(req.nextUrl.searchParams.get('limit') || '50', 10) || 50));
  const events = await prisma.faceEvent.findMany({
    where: { tenantId: a.user.tenantId },
    orderBy: { occurredAt: 'desc' },
    take: limit,
  });
  const [employees, cameras] = await Promise.all([
    prisma.employee.findMany({
      where: { tenantId: a.user.tenantId, id: { in: [...new Set(events.map((e) => e.employeeId))] } },
      select: { id: true, employeeCode: true, firstName: true, lastName: true },
    }),
    prisma.faceCamera.findMany({
      where: { tenantId: a.user.tenantId, connectorId: { in: [...new Set(events.map((e) => e.connectorId))] } },
      select: { connectorId: true, cameraKey: true, name: true },
    }),
  ]);
  const emp = new Map(employees.map((e) => [e.id, e]));
  const cam = new Map(cameras.map((c) => [`${c.connectorId}:${c.cameraKey}`, c.name]));
  return NextResponse.json({
    events: events.map((e) => ({
      id: e.id,
      employeeCode: emp.get(e.employeeId)?.employeeCode ?? '',
      name: emp.get(e.employeeId) ? `${emp.get(e.employeeId)!.firstName} ${emp.get(e.employeeId)!.lastName}`.trim() : '',
      camera: cam.get(`${e.connectorId}:${e.cameraKey}`) ?? e.cameraKey,
      direction: e.direction,
      occurredAt: e.occurredAt,
      confidence: e.confidence,
      status: e.status,
    })),
  });
}
