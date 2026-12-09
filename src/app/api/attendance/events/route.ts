import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { recordRawAttendancePunch } from '@/lib/attendance/engine';
import { authenticateConnector } from '@/lib/face/connector-auth';
import { MAX_EVENTS_PER_BATCH } from '@/lib/face/constants';
import { isTimeAcceptable, parseEvent } from '@/lib/face/events';

type Result = { event_id: string; status: 'saved' | 'duplicate' | 'rejected'; reason?: string };

/** POST /api/attendance/events — recognition events from a Connector, turned into attendance punches. */
export async function POST(req: NextRequest) {
  const auth = await authenticateConnector(req);
  if (auth.response) return auth.response;
  const connector = auth.connector;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
  if (!Array.isArray(body?.events) || body.events.length > MAX_EVENTS_PER_BATCH) {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
  // The company comes from the token. A different connector_id in the body is a bug or an attack.
  if (body.connector_id && body.connector_id !== connector.id) {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }

  const tenantId = connector.tenantId;
  const now = new Date();
  const results: Result[] = [];

  for (const raw of body.events) {
    const eventId = typeof raw?.event_id === 'string' ? raw.event_id : '';
    const parsed = parseEvent(raw || {});
    if (typeof parsed === 'string') {
      results.push({ event_id: eventId, status: 'rejected', reason: parsed });
      continue;
    }
    if (!isTimeAcceptable(parsed.occurredAt, now)) {
      results.push({ event_id: parsed.eventId, status: 'rejected', reason: 'bad_time' });
      continue;
    }

    const existing = await prisma.faceEvent.findUnique({
      where: { connectorId_eventId: { connectorId: connector.id, eventId: parsed.eventId } },
    });
    if (existing?.status === 'SAVED') {
      results.push({ event_id: parsed.eventId, status: 'duplicate' });
      continue;
    }

    const camera = await prisma.faceCamera.findUnique({
      where: { connectorId_cameraKey: { connectorId: connector.id, cameraKey: parsed.cameraKey } },
    });
    if (!camera) {
      results.push({ event_id: parsed.eventId, status: 'rejected', reason: 'unknown_camera' });
      continue;
    }
    const employee = await prisma.employee.findFirst({
      where: {
        tenantId,
        employeeCode: parsed.employeeCode,
        status: { notIn: ['EXITED', 'ARCHIVED', 'DRAFT'] },
      },
      select: { id: true },
    });
    if (!employee) {
      results.push({ event_id: parsed.eventId, status: 'rejected', reason: 'unknown_employee' });
      continue;
    }
    const consent = await prisma.faceConsent.findUnique({
      where: { tenantId_employeeId: { tenantId, employeeId: employee.id } },
    });
    if (!consent || consent.status !== 'GIVEN') {
      results.push({ event_id: parsed.eventId, status: 'rejected', reason: 'no_consent' });
      continue;
    }

    // Claim the event id first so a retry can never write a second punch.
    const row =
      existing ||
      (await prisma.faceEvent.create({
        data: {
          tenantId,
          connectorId: connector.id,
          cameraKey: parsed.cameraKey,
          eventId: parsed.eventId,
          employeeId: employee.id,
          direction: parsed.direction,
          occurredAt: parsed.occurredAt,
          confidence: parsed.confidence,
          modelVersion: parsed.modelVersion,
        },
      }));

    const punch = await recordRawAttendancePunch({
      tenantId,
      employeeId: employee.id,
      punchType: parsed.direction === 'IN' ? 'CHECK_IN' : 'CHECK_OUT',
      deviceType: 'FACE',
      timestamp: parsed.occurredAt,
    });
    await prisma.faceEvent.update({ where: { id: row.id }, data: { status: 'SAVED', punchId: punch.id } });
    results.push({ event_id: parsed.eventId, status: 'saved' });
  }
  return NextResponse.json({ results });
}
