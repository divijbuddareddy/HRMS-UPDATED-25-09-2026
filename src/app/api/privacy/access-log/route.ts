import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { privacyUser, fail, bad } from '@/lib/privacy/api';

/** Admin view of privacy-related and sensitive-data audit events (exports, deletes, privacy actions). */
export async function GET(req: NextRequest) {
  try {
    const { user, res, admin } = await privacyUser(req);
    if (!user) return res!;
    if (!admin) return bad('Only HR or the company owner can view the access log.', 403);
    const logs = await prisma.auditLog.findMany({
      where: {
        tenantId: user.tenantId,
        OR: [{ entityType: 'PRIVACY' }, { action: { in: ['EXPORT', 'DELETE', 'IMPERSONATE', 'LOGIN_FAILED'] } }, { entityType: 'DOCUMENT' }],
      },
      orderBy: { createdAt: 'desc' }, take: 200,
    });
    const users = await prisma.user.findMany({ where: { id: { in: [...new Set(logs.map((l) => l.actorId))] } }, select: { id: true, email: true } });
    const email = Object.fromEntries(users.map((u) => [u.id, u.email]));
    return NextResponse.json({ logs: logs.map((l) => ({ id: l.id, at: l.createdAt, actor: email[l.actorId] ?? l.actorId, role: l.actorRole, action: l.action, entityType: l.entityType, detail: l.afterState, ip: l.ipAddress })) });
  } catch (e) { return fail(e); }
}
