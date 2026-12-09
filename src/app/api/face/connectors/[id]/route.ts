import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auditUserAction } from '@/lib/audit';
import { requireFaceAdmin } from '@/lib/face/hr-auth';
import { clientIp } from '@/lib/face/connector-auth';

/** PATCH /api/face/connectors/:id  {action:'revoke'} — the PC's next request gets 401 and it wipes its data. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireFaceAdmin(req);
  if (a.response) return a.response;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const connector = await prisma.faceConnector.findFirst({ where: { id, tenantId: a.user.tenantId } });
  if (!connector) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  if (body.action === 'revoke') {
    if (connector.status === 'REVOKED') return NextResponse.json({ ok: true });
    await prisma.faceConnector.update({ where: { id }, data: { status: 'REVOKED', revokedAt: new Date() } });
    await auditUserAction(a.user, 'UPDATE', 'ATTENDANCE', id, { status: 'ACTIVE' }, { status: 'REVOKED', event: 'face_connector_revoked' }, clientIp(req));
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
