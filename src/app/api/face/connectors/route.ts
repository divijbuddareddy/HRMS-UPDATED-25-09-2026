import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auditUserAction } from '@/lib/audit';
import { requireFaceAdmin } from '@/lib/face/hr-auth';
import { clientIp, hashSetupKey, newSetupKey } from '@/lib/face/connector-auth';
import { ONLINE_WINDOW_SECONDS, SETUP_KEY_TTL_HOURS } from '@/lib/face/constants';

/** GET /api/face/connectors — paired PCs with their cameras and health. */
export async function GET(req: NextRequest) {
  const a = await requireFaceAdmin(req);
  if (a.response) return a.response;
  const [connectors, tenant, openKeys] = await Promise.all([
    prisma.faceConnector.findMany({
      where: { tenantId: a.user.tenantId },
      include: { cameras: { orderBy: { createdAt: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.tenant.findUnique({ where: { id: a.user.tenantId }, select: { slug: true, name: true } }),
    prisma.faceSetupKey.count({ where: { tenantId: a.user.tenantId, usedAt: null, expiresAt: { gt: new Date() } } }),
  ]);
  const cutoff = Date.now() - ONLINE_WINDOW_SECONDS * 1000;
  return NextResponse.json({
    companyCode: tenant?.slug,
    openSetupKeys: openKeys,
    connectors: connectors.map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      online: c.status === 'ACTIVE' && !!c.lastSeenAt && c.lastSeenAt.getTime() > cutoff,
      lastSeenAt: c.lastSeenAt,
      appVersion: c.appVersion,
      queueSize: c.queueSize,
      clockOffsetSeconds: c.clockOffsetSeconds,
      createdAt: c.createdAt,
      cameras: c.cameras.map((cam) => ({
        id: cam.id, name: cam.name, direction: cam.direction, status: cam.status, fps: cam.fps, tooDark: cam.tooDark,
      })),
    })),
  });
}

/** POST /api/face/connectors — create a one-time setup key. The key is shown once and never stored in clear. */
export async function POST(req: NextRequest) {
  const a = await requireFaceAdmin(req);
  if (a.response) return a.response;
  const key = newSetupKey();
  const expiresAt = new Date(Date.now() + SETUP_KEY_TTL_HOURS * 3_600_000);
  const row = await prisma.faceSetupKey.create({
    data: { tenantId: a.user.tenantId, keyHash: hashSetupKey(key), createdByUserId: a.user.userId, expiresAt },
  });
  const tenant = await prisma.tenant.findUnique({ where: { id: a.user.tenantId }, select: { slug: true } });
  await auditUserAction(a.user, 'CREATE', 'ATTENDANCE', row.id, null, { event: 'face_setup_key_created', expiresAt }, clientIp(req));
  return NextResponse.json({ setupKey: key, companyCode: tenant?.slug, expiresAt });
}
