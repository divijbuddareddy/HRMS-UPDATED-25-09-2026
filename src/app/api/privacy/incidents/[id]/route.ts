import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/audit';
import { privacyUser, fail, bad } from '@/lib/privacy/api';
import { INCIDENT_STATUSES, oneOf, text } from '@/lib/privacy/policy';

/** PATCH { status?, actionsTaken?, boardNotified?, individualsNotified? } */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, res, admin } = await privacyUser(req);
    if (!user) return res!;
    if (!admin) return bad('Only HR or the company owner can update an incident.', 403);
    const { id } = await params;
    const b = await req.json().catch(() => null);
    const existing = await prisma.securityIncident.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!existing) return bad('Incident not found.', 404);
    const data: any = {};
    if (b?.status !== undefined) { if (!oneOf(INCIDENT_STATUSES, b.status)) return bad('Invalid status.'); data.status = b.status; }
    if (b?.actionsTaken !== undefined) data.actionsTaken = text(b.actionsTaken, 4000) || null;
    if (b?.boardNotified === true && !existing.boardNotifiedAt) data.boardNotifiedAt = new Date();
    if (b?.individualsNotified === true && !existing.individualsNotifiedAt) data.individualsNotifiedAt = new Date();
    const updated = await prisma.securityIncident.update({ where: { id }, data });
    await createAuditLog({ tenantId: user.tenantId, actorId: user.userId, actorRole: user.roles[0], action: 'UPDATE',
      entityType: 'PRIVACY', entityId: id, beforeState: { status: existing.status }, afterState: { kind: 'INCIDENT_UPDATED', ...data } });
    return NextResponse.json({ incident: updated });
  } catch (e) { return fail(e); }
}
