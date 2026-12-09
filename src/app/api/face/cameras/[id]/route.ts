import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auditUserAction } from '@/lib/audit';
import { requireFaceAdmin } from '@/lib/face/hr-auth';
import { clientIp } from '@/lib/face/connector-auth';
import { isDirection } from '@/lib/face/events';

/** PATCH /api/face/cameras/:id {name?, direction?} — HR renames a camera or changes IN/OUT/BOTH; reaches the PC on its next heartbeat. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireFaceAdmin(req);
  if (a.response) return a.response;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const cam = await prisma.faceCamera.findFirst({ where: { id, tenantId: a.user.tenantId } });
  if (!cam) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const data: { name?: string; direction?: string; managedByHr: boolean } = { managedByHr: true };
  if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim().slice(0, 80);
  if (body.direction !== undefined) {
    if (!isDirection(body.direction)) return NextResponse.json({ error: 'direction must be IN, OUT or BOTH' }, { status: 400 });
    data.direction = body.direction;
  }
  const updated = await prisma.faceCamera.update({ where: { id }, data });
  await auditUserAction(a.user, 'UPDATE', 'ATTENDANCE', id, { name: cam.name, direction: cam.direction }, { name: updated.name, direction: updated.direction }, clientIp(req));
  return NextResponse.json({ ok: true, camera: { id, name: updated.name, direction: updated.direction } });
}
