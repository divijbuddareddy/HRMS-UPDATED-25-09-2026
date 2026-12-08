import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/audit';
import { privacyUser, clientIp, fail, bad } from '@/lib/privacy/api';

/** Right of access: download a copy of my own personal data as JSON. Always audited. */
export async function GET(req: NextRequest) {
  try {
    const { user, res } = await privacyUser(req);
    if (!user) return res!;
    if (!user.employeeId) return bad('Your login is not linked to an employee profile.');
    const [employee, consents, requests, acks] = await Promise.all([
      prisma.employee.findFirst({
        where: { id: user.employeeId, tenantId: user.tenantId },
        include: {
          identity: true, bank: true, emergencyContacts: true, skills: true,
          leaveRequests: true, dailyAttendance: { orderBy: { date: 'desc' }, take: 800 },
        },
      }),
      prisma.consentRecord.findMany({ where: { tenantId: user.tenantId, userId: user.userId } }),
      prisma.dataRequest.findMany({ where: { tenantId: user.tenantId, userId: user.userId } }),
      prisma.noticeAcknowledgement.findMany({ where: { tenantId: user.tenantId, userId: user.userId } }),
    ]);
    if (!employee) return bad('Employee profile not found.', 404);
    await createAuditLog({ tenantId: user.tenantId, actorId: user.userId, actorRole: user.roles[0], action: 'EXPORT',
      entityType: 'PRIVACY', entityId: user.employeeId, afterState: { kind: 'SELF_DATA_EXPORT' }, ipAddress: clientIp(req) });
    const body = JSON.stringify({ exportedAt: new Date().toISOString(), employee, consents, requests, noticeAcknowledgements: acks }, null, 2);
    return new NextResponse(body, {
      headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="my-personal-data.json"' },
    });
  } catch (e) { return fail(e); }
}
