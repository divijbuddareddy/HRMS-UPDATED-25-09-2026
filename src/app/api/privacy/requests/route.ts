import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/audit';
import { privacyUser, clientIp, fail, bad } from '@/lib/privacy/api';
import { REQUEST_TYPES, REQUEST_SLA_DAYS, oneOf, text } from '@/lib/privacy/policy';

/** GET: my requests; admins get every request in the company (with requester email). */
export async function GET(req: NextRequest) {
  try {
    const { user, res, admin } = await privacyUser(req);
    if (!user) return res!;
    const all = admin && req.nextUrl.searchParams.get('scope') === 'all';
    const rows = await prisma.dataRequest.findMany({
      where: { tenantId: user.tenantId, ...(all ? {} : { userId: user.userId }) },
      orderBy: { createdAt: 'desc' }, take: 300,
    });
    let emails: Record<string, string> = {};
    if (all) {
      const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId))] } }, select: { id: true, email: true } });
      emails = Object.fromEntries(users.map((u) => [u.id, u.email]));
    }
    return NextResponse.json({ requests: rows.map((r) => ({ ...r, requesterEmail: emails[r.userId] ?? null })) });
  } catch (e) { return fail(e); }
}

/** POST { type, subject, details } */
export async function POST(req: NextRequest) {
  try {
    const { user, res } = await privacyUser(req);
    if (!user) return res!;
    const b = await req.json().catch(() => null);
    if (!oneOf(REQUEST_TYPES, b?.type)) return bad('Choose a valid request type.');
    const subject = text(b?.subject, 200), details = text(b?.details, 4000);
    if (!subject || !details) return bad('Subject and details are required.');
    const created = await prisma.dataRequest.create({
      data: {
        tenantId: user.tenantId, userId: user.userId, employeeId: user.employeeId ?? null, type: b.type, subject, details,
        dueDate: new Date(Date.now() + REQUEST_SLA_DAYS * 86400000),
      },
    });
    await createAuditLog({ tenantId: user.tenantId, actorId: user.userId, actorRole: user.roles[0], action: 'CREATE',
      entityType: 'PRIVACY', entityId: created.id, afterState: { kind: 'DATA_REQUEST', type: b.type }, ipAddress: clientIp(req) });
    return NextResponse.json({ request: created }, { status: 201 });
  } catch (e) { return fail(e); }
}
