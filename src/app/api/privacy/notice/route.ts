import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/audit';
import { privacyUser, clientIp, fail, bad } from '@/lib/privacy/api';
import { text, DEFAULT_NOTICE_BODY, DEFAULT_NOTICE_TITLE } from '@/lib/privacy/policy';

/** GET: the active notice, whether I acknowledged it; admins also get all versions + acknowledgement count. */
export async function GET(req: NextRequest) {
  try {
    const { user, res, admin } = await privacyUser(req);
    if (!user) return res!;
    let active = await prisma.privacyNotice.findFirst({ where: { tenantId: user.tenantId, isActive: true } });
    if (!active) {
      // First use: publish the default notice so employees always have something to read.
      active = await prisma.privacyNotice.create({
        data: {
          tenantId: user.tenantId, version: 1, title: DEFAULT_NOTICE_TITLE, body: DEFAULT_NOTICE_BODY,
          isActive: true, createdById: user.userId, publishedAt: new Date(),
        },
      }).catch(async () => (await prisma.privacyNotice.findFirst({ where: { tenantId: user.tenantId, isActive: true } }))!);
    }
    const ack = await prisma.noticeAcknowledgement.findUnique({
      where: { noticeId_userId: { noticeId: active.id, userId: user.userId } },
    });
    const out: any = { active, acknowledged: !!ack, acknowledgedAt: ack?.createdAt ?? null };
    if (admin) {
      const [versions, acks, users] = await Promise.all([
        prisma.privacyNotice.findMany({ where: { tenantId: user.tenantId }, orderBy: { version: 'desc' } }),
        prisma.noticeAcknowledgement.count({ where: { tenantId: user.tenantId, noticeId: active.id } }),
        prisma.user.count({ where: { tenantId: user.tenantId } }),
      ]);
      out.versions = versions; out.ackCount = acks; out.userCount = users;
    }
    return NextResponse.json(out);
  } catch (e) { return fail(e); }
}

/** POST { title, body }: admin publishes a new version (becomes active; everyone must re-acknowledge). */
export async function POST(req: NextRequest) {
  try {
    const { user, res, admin } = await privacyUser(req);
    if (!user) return res!;
    if (!admin) return bad('Only HR or the company owner can publish a privacy notice.', 403);
    const b = await req.json().catch(() => null);
    const title = text(b?.title, 200), body = text(b?.body, 20000);
    if (!title || body.length < 20) return bad('Title and notice text are required.');
    const last = await prisma.privacyNotice.findFirst({ where: { tenantId: user.tenantId }, orderBy: { version: 'desc' } });
    const version = (last?.version ?? 0) + 1;
    const created = await prisma.$transaction(async (tx) => {
      await tx.privacyNotice.updateMany({ where: { tenantId: user.tenantId, isActive: true }, data: { isActive: false } });
      return tx.privacyNotice.create({
        data: { tenantId: user.tenantId, version, title, body, isActive: true, createdById: user.userId, publishedAt: new Date() },
      });
    });
    await createAuditLog({ tenantId: user.tenantId, actorId: user.userId, actorRole: user.roles[0], action: 'CREATE',
      entityType: 'PRIVACY', entityId: created.id, afterState: { kind: 'NOTICE_PUBLISHED', version } });
    return NextResponse.json({ notice: created }, { status: 201 });
  } catch (e) { return fail(e); }
}

/** PUT: I acknowledge the active notice. */
export async function PUT(req: NextRequest) {
  try {
    const { user, res } = await privacyUser(req);
    if (!user) return res!;
    const active = await prisma.privacyNotice.findFirst({ where: { tenantId: user.tenantId, isActive: true } });
    if (!active) return bad('No active notice.', 404);
    await prisma.noticeAcknowledgement.upsert({
      where: { noticeId_userId: { noticeId: active.id, userId: user.userId } },
      update: {},
      create: { tenantId: user.tenantId, noticeId: active.id, version: active.version, userId: user.userId, ipAddress: clientIp(req) },
    });
    await createAuditLog({ tenantId: user.tenantId, actorId: user.userId, actorRole: user.roles[0], action: 'APPROVE',
      entityType: 'PRIVACY', entityId: active.id, afterState: { kind: 'NOTICE_ACKNOWLEDGED', version: active.version }, ipAddress: clientIp(req) });
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}
