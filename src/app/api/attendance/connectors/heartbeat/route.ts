import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authenticateConnector } from '@/lib/face/connector-auth';
import { serverSettingsFrom } from '@/lib/face/settings';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** POST /api/attendance/connectors/heartbeat — status in, settings and HR camera edits out. */
export async function POST(req: NextRequest) {
  const auth = await authenticateConnector(req);
  if (auth.response) return auth.response;
  const connector = auth.connector;

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
  const now = new Date();

  await prisma.faceConnector.update({
    where: { id: connector.id },
    data: {
      lastSeenAt: now,
      appVersion: typeof body.version === 'string' ? body.version.slice(0, 20) : undefined,
      modelVersion: typeof body.model_version === 'string' ? body.model_version.slice(0, 40) : undefined,
      queueSize: Math.max(0, Math.trunc(num(body.queue_size) ?? 0)),
      clockOffsetSeconds: num(body.clock_offset_seconds),
      cpuPercent: num(body.cpu_percent),
      memoryPercent: num(body.memory_percent),
    },
  });

  if (Array.isArray(body.cameras)) {
    for (const c of body.cameras.slice(0, 50)) {
      if (typeof c?.camera_id !== 'string') continue;
      await prisma.faceCamera.updateMany({
        where: { connectorId: connector.id, cameraKey: c.camera_id },
        data: {
          status: c.status === 'online' ? 'ONLINE' : 'OFFLINE',
          fps: num(c.fps),
          tooDark: !!c.too_dark,
          lastSeenAt: now,
        },
      });
    }
  }

  const [tenant, cameras] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: connector.tenantId }, select: { settings: true } }),
    prisma.faceCamera.findMany({ where: { connectorId: connector.id }, orderBy: { createdAt: 'asc' } }),
  ]);
  return NextResponse.json({
    server_time: now.toISOString(),
    settings: serverSettingsFrom(tenant?.settings),
    cameras: cameras.map((c) => ({ camera_id: c.cameraKey, name: c.name, direction: c.direction })),
  });
}
