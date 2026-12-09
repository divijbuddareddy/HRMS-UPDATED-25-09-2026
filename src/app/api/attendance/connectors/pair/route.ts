import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { checkRateLimit } from '@/lib/auth';
import { createAuditLog } from '@/lib/audit';
import { clientIp, hashSetupKey, newConnectorToken, sha256 } from '@/lib/face/connector-auth';

/** POST /api/attendance/connectors/pair — exchange a one-time setup key for a connector token. */
export async function POST(req: NextRequest) {
  const ip = clientIp(req) || 'unknown';
  // Guessing setup keys: 10 tries per 15 minutes per address.
  const rate = checkRateLimit(`face-pair:${ip}`, 10, 15 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many attempts. Try again later.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil((rate.remainingMs || 60_000) / 1000)) } },
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
  const companyCode = typeof body?.company_code === 'string' ? body.company_code.trim() : '';
  const setupKey = typeof body?.setup_key === 'string' ? body.setup_key : '';
  const pcName = typeof body?.pc_name === 'string' && body.pc_name.trim() ? body.pc_name.trim().slice(0, 80) : 'Unnamed PC';
  if (!companyCode || !setupKey) return NextResponse.json({ error: 'Bad request' }, { status: 400 });

  // One answer for every failure so nobody can tell which company codes exist.
  const refuse = () => NextResponse.json({ error: 'Setup key not accepted' }, { status: 403 });

  const tenant = await prisma.tenant.findFirst({
    where: { OR: [{ slug: companyCode }, { slug: companyCode.toLowerCase() }] },
    select: { id: true, status: true },
  });
  if (!tenant || tenant.status === 'SUSPENDED' || tenant.status === 'ARCHIVED') return refuse();

  const key = await prisma.faceSetupKey.findUnique({ where: { keyHash: hashSetupKey(setupKey) } });
  if (!key || key.tenantId !== tenant.id || key.usedAt || key.expiresAt.getTime() < Date.now()) return refuse();

  // Single use: only one request can flip usedAt from null.
  const claimed = await prisma.faceSetupKey.updateMany({
    where: { id: key.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (claimed.count !== 1) return refuse();

  const token = newConnectorToken();
  const connector = await prisma.faceConnector.create({
    data: {
      tenantId: tenant.id,
      name: pcName,
      tokenHash: sha256(token),
      appVersion: typeof body.version === 'string' ? body.version.slice(0, 20) : null,
      lastSeenAt: new Date(),
    },
  });
  await createAuditLog({
    tenantId: tenant.id,
    actorId: key.createdByUserId,
    action: 'CREATE',
    entityType: 'ATTENDANCE',
    entityId: connector.id,
    afterState: { event: 'face_connector_paired', name: connector.name },
    ipAddress: ip,
  });
  return NextResponse.json({ connector_id: connector.id, token });
}
