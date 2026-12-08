import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/audit';
import { privacyUser, clientIp, fail, bad } from '@/lib/privacy/api';
import { LEGAL_BASES, oneOf, text } from '@/lib/privacy/policy';

/** GET: my records; admins with ?scope=all get the company register. */
export async function GET(req: NextRequest) {
  try {
    const { user, res, admin } = await privacyUser(req);
    if (!user) return res!;
    const all = admin && req.nextUrl.searchParams.get('scope') === 'all';
    const rows = await prisma.consentRecord.findMany({
      where: { tenantId: user.tenantId, ...(all ? {} : { userId: user.userId }) },
      orderBy: { grantedAt: 'desc' }, take: 500,
    });
    let emails: Record<string, string> = {};
    if (all) {
      const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId))] } }, select: { id: true, email: true } });
      emails = Object.fromEntries(users.map((u) => [u.id, u.email]));
    }
    return NextResponse.json({ consents: rows.map((r) => ({ ...r, userEmail: emails[r.userId] ?? null })) });
  } catch (e) { return fail(e); }
}

/** POST { purpose, legalBasis? }: record consent (or the employment legal basis) for a purpose, as myself. */
export async function POST(req: NextRequest) {
  try {
    const { user, res } = await privacyUser(req);
    if (!user) return res!;
    const b = await req.json().catch(() => null);
    const purpose = text(b?.purpose, 200);
    if (!purpose) return bad('Purpose is required.');
    const legalBasis = oneOf(LEGAL_BASES, b?.legalBasis) ? b.legalBasis : 'CONSENT';
    const notice = await prisma.privacyNotice.findFirst({ where: { tenantId: user.tenantId, isActive: true }, select: { version: true } });
    const rec = await prisma.consentRecord.create({
      data: { tenantId: user.tenantId, userId: user.userId, purpose, legalBasis, noticeVersion: notice?.version ?? null, ipAddress: clientIp(req) },
    });
    await createAuditLog({ tenantId: user.tenantId, actorId: user.userId, actorRole: user.roles[0], action: 'CREATE',
      entityType: 'PRIVACY', entityId: rec.id, afterState: { kind: 'CONSENT_GRANTED', purpose, legalBasis } });
    return NextResponse.json({ consent: rec }, { status: 201 });
  } catch (e) { return fail(e); }
}

/** PATCH { id }: withdraw my own consent (only where consent is the basis). */
export async function PATCH(req: NextRequest) {
  try {
    const { user, res } = await privacyUser(req);
    if (!user) return res!;
    const b = await req.json().catch(() => null);
    const rec = await prisma.consentRecord.findFirst({ where: { id: String(b?.id || ''), tenantId: user.tenantId, userId: user.userId } });
    if (!rec) return bad('Record not found.', 404);
    if (rec.legalBasis !== 'CONSENT') return bad('This purpose is processed under a legal basis other than consent, so it cannot be withdrawn here. Raise a data request instead.');
    if (rec.status === 'WITHDRAWN') return bad('Already withdrawn.');
    const updated = await prisma.consentRecord.update({ where: { id: rec.id }, data: { status: 'WITHDRAWN', withdrawnAt: new Date() } });
    await createAuditLog({ tenantId: user.tenantId, actorId: user.userId, actorRole: user.roles[0], action: 'UPDATE',
      entityType: 'PRIVACY', entityId: rec.id, afterState: { kind: 'CONSENT_WITHDRAWN', purpose: rec.purpose } });
    return NextResponse.json({ consent: updated });
  } catch (e) { return fail(e); }
}
