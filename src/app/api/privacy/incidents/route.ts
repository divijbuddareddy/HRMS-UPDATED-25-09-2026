import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/audit';
import { privacyUser, fail, bad } from '@/lib/privacy/api';
import { INCIDENT_SEVERITIES, oneOf, text } from '@/lib/privacy/policy';

export async function GET(req: NextRequest) {
  try {
    const { user, res, admin } = await privacyUser(req);
    if (!user) return res!;
    if (!admin) return bad('Only HR or the company owner can view the incident register.', 403);
    const incidents = await prisma.securityIncident.findMany({ where: { tenantId: user.tenantId }, orderBy: { detectedAt: 'desc' }, take: 200 });
    return NextResponse.json({ incidents });
  } catch (e) { return fail(e); }
}

export async function POST(req: NextRequest) {
  try {
    const { user, res, admin } = await privacyUser(req);
    if (!user) return res!;
    if (!admin) return bad('Only HR or the company owner can log an incident.', 403);
    const b = await req.json().catch(() => null);
    const title = text(b?.title, 200), description = text(b?.description, 4000);
    if (!title || !description) return bad('Title and description are required.');
    const people = Number(b?.peopleAffected);
    const created = await prisma.securityIncident.create({
      data: {
        tenantId: user.tenantId, title, description, reportedById: user.userId,
        severity: oneOf(INCIDENT_SEVERITIES, b?.severity) ? b.severity : 'MEDIUM',
        dataAffected: text(b?.dataAffected, 1000) || null,
        peopleAffected: Number.isFinite(people) && people >= 0 ? Math.floor(people) : null,
      },
    });
    await createAuditLog({ tenantId: user.tenantId, actorId: user.userId, actorRole: user.roles[0], action: 'CREATE',
      entityType: 'PRIVACY', entityId: created.id, afterState: { kind: 'INCIDENT_LOGGED', severity: created.severity } });
    return NextResponse.json({ incident: created }, { status: 201 });
  } catch (e) { return fail(e); }
}
