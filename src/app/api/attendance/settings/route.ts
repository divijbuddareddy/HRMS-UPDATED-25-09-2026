import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth';
import { can, forbidden } from '@/lib/access';
import { createAuditLog } from '@/lib/audit';
import {
  getAttendanceStartDateString,
  isValidStartDate,
  setAttendanceStartDate,
} from '@/lib/attendance/settings';

/** GET  /api/attendance/settings                       -> { attendanceStartDate: "YYYY-MM-DD" | null }
 *  PUT  /api/attendance/settings { attendanceStartDate } -> saves it ("" or null clears) and removes
 *       ABSENT days before it. HR / owners only. */
export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ attendanceStartDate: await getAttendanceStartDateString(user.tenantId) });
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!can(user, 'attendance:manage')) return forbidden('Only HR or the company owner can change attendance settings.');

    const body = await req.json().catch(() => ({}));
    const raw = body?.attendanceStartDate;
    const value = raw === null || raw === '' ? null : raw;
    if (value !== null && !isValidStartDate(value)) {
      return NextResponse.json({ error: 'Enter the date as YYYY-MM-DD.' }, { status: 400 });
    }

    const before = await getAttendanceStartDateString(user.tenantId);
    const result = await setAttendanceStartDate(user.tenantId, value);

    await createAuditLog({
      tenantId: user.tenantId,
      actorId: user.userId,
      actorRole: user.roles[0],
      action: 'UPDATE',
      entityType: 'ATTENDANCE',
      beforeState: { attendanceStartDate: before },
      afterState: { attendanceStartDate: value, ...result },
    });

    return NextResponse.json({ attendanceStartDate: value, ...result });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
