import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/audit';
import { privacyUser, fail, bad } from '@/lib/privacy/api';
import { REQUEST_STATUSES, oneOf, text } from '@/lib/privacy/policy';

/** PATCH { status, resolution? }: admin works the request. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, res, admin } = await privacyUser(req);
    if (!user) return res!;
    if (!admin) return bad('Only HR or the company owner can process data requests.', 403);
    const { id } = await params;
    const b = await req.json().catch(() => null);
    if (!oneOf(REQUEST_STATUSES, b?.status)) return bad('Invalid status.');
    const resolution = text(b?.resolution, 4000);
    if ((b.status === 'COMPLETED' || b.status === 'REJECTED') && !resolution) return bad('A resolution note is required to close a request.');
    const existing = await prisma.dataRequest.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!existing) return bad('Request not found.', 404);
    const done = b.status === 'COMPLETED' || b.status === 'REJECTED';
    const updated = await prisma.dataRequest.update({
      where: { id },
      data: { status: b.status, resolution: resolution || existing.resolution, handledById: user.userId, resolvedAt: done ? new Date() : null },
    });
    await createAuditLog({ tenantId: user.tenantId, actorId: user.userId, actorRole: user.roles[0], action: 'UPDATE',
      entityType: 'PRIVACY', entityId: id, beforeState: { status: existing.status }, afterState: { kind: 'DATA_REQUEST', status: b.status } });
    return NextResponse.json({ request: updated });
  } catch (e) { return fail(e); }
}
