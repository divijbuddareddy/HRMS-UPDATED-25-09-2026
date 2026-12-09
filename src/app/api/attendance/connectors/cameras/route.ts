import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authenticateConnector } from '@/lib/face/connector-auth';
import { isDirection } from '@/lib/face/events';

/** PUT /api/attendance/connectors/cameras — the Connector reports its cameras (name + direction only). */
export async function PUT(req: NextRequest) {
  const auth = await authenticateConnector(req);
  if (auth.response) return auth.response;
  const connector = auth.connector;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
  if (!Array.isArray(body?.cameras) || body.cameras.length > 50) {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
  const seen: string[] = [];
  for (const c of body.cameras) {
    if (typeof c?.camera_id !== 'string' || !c.camera_id || c.camera_id.length > 64) continue;
    const name = typeof c.name === 'string' && c.name.trim() ? c.name.trim().slice(0, 80) : c.camera_id;
    const direction = isDirection(c.direction) ? c.direction : 'IN';
    seen.push(c.camera_id);
    const existing = await prisma.faceCamera.findUnique({
      where: { connectorId_cameraKey: { connectorId: connector.id, cameraKey: c.camera_id } },
    });
    if (!existing) {
      await prisma.faceCamera.create({
        data: { tenantId: connector.tenantId, connectorId: connector.id, cameraKey: c.camera_id, name, direction },
      });
    } else if (!existing.managedByHr) {
      // HR edits win once HR has touched a camera; until then the Connector's own values apply.
      await prisma.faceCamera.update({ where: { id: existing.id }, data: { name, direction } });
    }
  }
  // Cameras removed on the PC disappear here too.
  await prisma.faceCamera.deleteMany({ where: { connectorId: connector.id, cameraKey: { notIn: seen } } });
  return NextResponse.json({ ok: true });
}
