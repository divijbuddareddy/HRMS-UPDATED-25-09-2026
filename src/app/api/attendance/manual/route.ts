import { NextRequest, NextResponse } from 'next/server';
import { differenceInMinutes, endOfDay, isValid, parse, startOfDay, subDays } from 'date-fns';
import { getAuthenticatedUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { canActOnEmployee, forbidden } from '@/lib/access';
import { createAuditLog } from '@/lib/audit';

/**
 * Manual attendance entry.
 *
 * A manager can mark attendance for their DIRECT REPORTS; HR / the company owner for anyone in the
 * company. Nobody can mark their own. Every entry needs a reason, is limited to today and the
 * previous MAX_DAYS_BACK days, is flagged as manually entered on the record, and is audit-logged
 * with the before/after state. Real punches (RawAttendancePunch) are never created or edited.
 */
const MAX_DAYS_BACK = 31;
const STATUSES = ['PRESENT', 'HALF_DAY', 'ABSENT', 'WFH', 'ON_DUTY'] as const;
type ManualStatus = (typeof STATUSES)[number];

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const employeeId: string = typeof body.employeeId === 'string' ? body.employeeId : '';
    const dateStr: string = typeof body.date === 'string' ? body.date : '';
    const status = body.status as ManualStatus;
    const reason: string = typeof body.reason === 'string' ? body.reason.trim() : '';
    const checkInStr: string = typeof body.checkIn === 'string' ? body.checkIn : '';
    const checkOutStr: string = typeof body.checkOut === 'string' ? body.checkOut : '';

    if (!employeeId || !dateStr) {
      return NextResponse.json({ error: 'employeeId and date are required' }, { status: 400 });
    }
    if (!STATUSES.includes(status)) {
      return NextResponse.json({ error: `status must be one of: ${STATUSES.join(', ')}` }, { status: 400 });
    }
    if (reason.length < 3) {
      return NextResponse.json({ error: 'A reason is required' }, { status: 400 });
    }

    // Authorization: manager -> direct reports only, HR/owner -> whole company, never yourself.
    if (user.employeeId && user.employeeId === employeeId) {
      return forbidden('You cannot mark your own attendance. Ask your manager or HR.');
    }
    if (!(await canActOnEmployee(user, employeeId, 'attendance:approve'))) {
      return forbidden('You can only mark attendance for your direct reports.');
    }

    const date = parse(dateStr, 'yyyy-MM-dd', new Date());
    if (!isValid(date)) {
      return NextResponse.json({ error: 'date must be YYYY-MM-DD' }, { status: 400 });
    }
    const dayStart = startOfDay(date);
    const today = startOfDay(new Date());
    if (dayStart > today) {
      return NextResponse.json({ error: 'You cannot mark attendance for a future date.' }, { status: 400 });
    }
    if (dayStart < subDays(today, MAX_DAYS_BACK)) {
      return NextResponse.json(
        { error: `You can only mark attendance up to ${MAX_DAYS_BACK} days back. Ask HR for older dates.` },
        { status: 400 },
      );
    }

    const employee = await prisma.employee.findFirst({
      where: { id: employeeId, tenantId: user.tenantId },
      select: { id: true, firstName: true, lastName: true, joiningDate: true, status: true },
    });
    if (!employee) return NextResponse.json({ error: 'Employee not found' }, { status: 404 });
    if (dayStart < startOfDay(employee.joiningDate)) {
      return NextResponse.json({ error: 'This date is before the employee joined.' }, { status: 400 });
    }

    // Approved leave on that day already decides the attendance.
    const leave = await prisma.leaveRequest.findFirst({
      where: {
        tenantId: user.tenantId,
        employeeId,
        status: 'APPROVED',
        startDate: { lte: endOfDay(dayStart) },
        endDate: { gte: dayStart },
      },
      select: { id: true },
    });
    if (leave) {
      return NextResponse.json(
        { error: 'This employee has approved leave on that date. Cancel the leave first if it is wrong.' },
        { status: 409 },
      );
    }

    // Times: optional for everything except ABSENT. Defaults come from the standard 10:00-18:00 day.
    let firstCheckIn: Date | null = null;
    let lastCheckOut: Date | null = null;
    let totalWorkedMinutes = 0;
    if (status !== 'ABSENT') {
      const inStr = checkInStr || '10:00';
      const outStr = checkOutStr || (status === 'HALF_DAY' ? '14:00' : '18:00');
      firstCheckIn = parse(`${dateStr} ${inStr}`, 'yyyy-MM-dd HH:mm', new Date());
      lastCheckOut = parse(`${dateStr} ${outStr}`, 'yyyy-MM-dd HH:mm', new Date());
      if (!isValid(firstCheckIn) || !isValid(lastCheckOut)) {
        return NextResponse.json({ error: 'Times must be HH:mm' }, { status: 400 });
      }
      if (lastCheckOut <= firstCheckIn) {
        return NextResponse.json({ error: 'Check-out must be after check-in' }, { status: 400 });
      }
      totalWorkedMinutes = differenceInMinutes(lastCheckOut, firstCheckIn);
    }

    const storedStatus: ManualStatus = status;
    const notes = `Manually marked by ${user.email}: ${reason}`;

    const existing = await prisma.dailyAttendanceRecord.findUnique({
      where: { tenantId_employeeId_date: { tenantId: user.tenantId, employeeId, date: dayStart } },
    });

    const data = {
      firstCheckIn,
      lastCheckOut,
      totalWorkedMinutes,
      status: storedStatus,
      isLate: false,
      isEarlyDeparture: false,
      lateMinutes: 0,
      earlyDepartureMinutes: 0,
      overtimeMinutes: 0,
      isRegularized: true, // the attendance engine leaves regularized days untouched
      notes,
    };

    const record = await prisma.dailyAttendanceRecord.upsert({
      where: { tenantId_employeeId_date: { tenantId: user.tenantId, employeeId, date: dayStart } },
      update: data,
      create: { tenantId: user.tenantId, employeeId, date: dayStart, ...data },
    });

    await createAuditLog({
      tenantId: user.tenantId,
      actorId: user.userId,
      actorRole: user.roles[0] || 'MANAGER',
      action: 'ATTENDANCE_MANUAL_ENTRY',
      entityType: 'DAILY_ATTENDANCE',
      entityId: record.id,
      beforeState: existing
        ? { status: existing.status, firstCheckIn: existing.firstCheckIn, lastCheckOut: existing.lastCheckOut }
        : null,
      afterState: { employeeId, date: dateStr, status: storedStatus, firstCheckIn, lastCheckOut, reason },
    });

    return NextResponse.json({
      success: true,
      record,
      message: `Marked ${employee.firstName} ${employee.lastName} as ${storedStatus.replace('_', ' ')} on ${dateStr}.`,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Could not save attendance' }, { status: 500 });
  }
}
