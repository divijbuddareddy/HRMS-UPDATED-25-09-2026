import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/audit';
import { privacyUser, fail, bad } from '@/lib/privacy/api';
import { RETENTION_ACTIONS, RETENTION_TRIGGERS, oneOf, text } from '@/lib/privacy/policy';

/** Retention schedule. Definition only: this app does NOT delete anything automatically. */
export async function GET(req: NextRequest) {
  try {
    const { user, res, admin } = await privacyUser(req);
    if (!user) return res!;
    if (!admin) return bad('Only HR or the company owner can view the retention schedule.', 403);
    const policies = await prisma.retentionPolicy.findMany({ where: { tenantId: user.tenantId }, orderBy: { category: 'asc' } });
    return NextResponse.json({ policies });
  } catch (e) { return fail(e); }
}

/** PUT { category, retentionDays, trigger, action, legalBasisNote? } upserts by category. */
export async function PUT(req: NextRequest) {
  try {
    const { user, res, admin } = await privacyUser(req);
    if (!user) return res!;
    if (!admin) return bad('Only HR or the company owner can change the retention schedule.', 403);
    const b = await req.json().catch(() => null);
    const category = text(b?.category, 200);
    const days = Math.floor(Number(b?.retentionDays));
    if (!category || !Number.isFinite(days) || days < 1 || days > 36500) return bad('Category and retention days (1–36500) are required.');
    const data = {
      retentionDays: days,
      trigger: oneOf(RETENTION_TRIGGERS, b?.trigger) ? b.trigger : 'EXIT_DATE',
      action: oneOf(RETENTION_ACTIONS, b?.action) ? b.action : 'ANONYMISE',
      legalBasisNote: text(b?.legalBasisNote, 1000) || null,
      updatedById: user.userId,
    };
    const policy = await prisma.retentionPolicy.upsert({
      where: { tenantId_category: { tenantId: user.tenantId, category } },
      update: data, create: { tenantId: user.tenantId, category, ...data },
    });
    await createAuditLog({ tenantId: user.tenantId, actorId: user.userId, actorRole: user.roles[0], action: 'UPDATE',
      entityType: 'PRIVACY', entityId: policy.id, afterState: { kind: 'RETENTION_POLICY', category, days } });
    return NextResponse.json({ policy });
  } catch (e) { return fail(e); }
}
