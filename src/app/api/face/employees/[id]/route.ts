import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auditUserAction } from '@/lib/audit';
import { requireFaceAdmin } from '@/lib/face/hr-auth';
import { clientIp } from '@/lib/face/connector-auth';
import { CONSENT_TEXT, MAX_ENROLL_PHOTOS, MIN_ENROLL_PHOTOS, MODEL_VERSION } from '@/lib/face/constants';
import { buildTemplates, TemplateServiceError } from '@/lib/face/template-service';

const MAX_IMAGE_CHARS = 3_000_000; // about 2.2 MB of image per photo; the screen shrinks photos before sending

/**
 * POST /api/face/employees/:id  {consent:true, images:[dataUrl|base64,...]}
 * Records consent, turns the photos into a template and stores ONLY the template.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireFaceAdmin(req);
  if (a.response) return a.response;
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Bad request' }, { status: 400 });

  const employee = await prisma.employee.findFirst({
    where: { id, tenantId: a.user.tenantId, status: { notIn: ['EXITED', 'ARCHIVED', 'DRAFT'] } },
    select: { id: true, employeeCode: true },
  });
  if (!employee) return NextResponse.json({ error: 'Employee not found' }, { status: 404 });

  if (body.consent !== true) {
    return NextResponse.json({ error: "The employee's consent must be recorded before enrolling a face.", code: 'CONSENT_REQUIRED' }, { status: 400 });
  }
  const images: string[] = Array.isArray(body.images) ? body.images : [];
  if (images.length < MIN_ENROLL_PHOTOS || images.length > MAX_ENROLL_PHOTOS) {
    return NextResponse.json({ error: `Add between ${MIN_ENROLL_PHOTOS} and ${MAX_ENROLL_PHOTOS} photos.` }, { status: 400 });
  }
  if (images.some((s) => typeof s !== 'string' || s.length > MAX_IMAGE_CHARS)) {
    return NextResponse.json({ error: 'A photo is missing or too large.' }, { status: 400 });
  }

  let results;
  try {
    results = await buildTemplates(images.map((s) => s.replace(/^data:[^;]+;base64,/, '')));
  } catch (e) {
    const status = e instanceof TemplateServiceError ? e.status : 502;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
  const good = results.filter((r) => r.ok && r.template).map((r) => r.template as string);
  const photoResults = results.map((r, i) => ({ photo: i + 1, ok: !!(r.ok && r.template), reason: r.reason || null }));
  if (good.length < MIN_ENROLL_PHOTOS) {
    return NextResponse.json(
      { error: `Only ${good.length} photo(s) were usable; at least ${MIN_ENROLL_PHOTOS} clear, front-facing photos are needed.`, photos: photoResults },
      { status: 422 },
    );
  }

  const now = new Date();
  await prisma.faceConsent.upsert({
    where: { tenantId_employeeId: { tenantId: a.user.tenantId, employeeId: id } },
    create: { tenantId: a.user.tenantId, employeeId: id, status: 'GIVEN', consentText: CONSENT_TEXT, givenAt: now, recordedByUserId: a.user.userId },
    update: { status: 'GIVEN', consentText: CONSENT_TEXT, givenAt: now, withdrawnAt: null, recordedByUserId: a.user.userId },
  });
  await prisma.faceTemplate.upsert({
    where: { tenantId_employeeId: { tenantId: a.user.tenantId, employeeId: id } },
    create: { tenantId: a.user.tenantId, employeeId: id, templatesJson: JSON.stringify(good), modelVersion: MODEL_VERSION, photoCount: good.length, enrolledByUserId: a.user.userId },
    update: { templatesJson: JSON.stringify(good), modelVersion: MODEL_VERSION, photoCount: good.length, enrolledByUserId: a.user.userId, deletedAt: null },
  });
  await auditUserAction(a.user, 'UPDATE', 'ATTENDANCE', id, null, { event: 'face_enrolled', employeeCode: employee.employeeCode, photos: good.length, consent: 'GIVEN' }, clientIp(req));
  return NextResponse.json({ ok: true, photos: photoResults, used: good.length });
}

/** DELETE /api/face/employees/:id — withdraw consent and delete the template everywhere. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireFaceAdmin(req);
  if (a.response) return a.response;
  const { id } = await params;
  const employee = await prisma.employee.findFirst({ where: { id, tenantId: a.user.tenantId }, select: { id: true, employeeCode: true } });
  if (!employee) return NextResponse.json({ error: 'Employee not found' }, { status: 404 });

  const now = new Date();
  await prisma.faceTemplate.updateMany({
    where: { tenantId: a.user.tenantId, employeeId: id },
    data: { deletedAt: now, templatesJson: '[]', photoCount: 0 },
  });
  await prisma.faceConsent.updateMany({
    where: { tenantId: a.user.tenantId, employeeId: id },
    data: { status: 'WITHDRAWN', withdrawnAt: now },
  });
  await auditUserAction(a.user, 'DELETE', 'ATTENDANCE', id, { event: 'face_enrolled' }, { event: 'face_consent_withdrawn', employeeCode: employee.employeeCode }, clientIp(req));
  return NextResponse.json({ ok: true });
}
