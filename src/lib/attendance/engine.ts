import { holidaysForEmployee } from '@/lib/holidays';
import { prisma } from '../prisma';
import { AuthUser } from '../types';
import { createAuditLog } from '../audit';
import { startOfDay, endOfDay, differenceInMinutes, parse, format, subDays } from 'date-fns';
import { getAttendanceStartDate } from './settings';
import { AUTO_CLOCK_OUT, autoClockOutAt, autoClockOutRule } from './auto-clock-out';

// Office hours: 10:00 AM - 6:00 PM, no grace period.
export const DEFAULT_SHIFT = { startTime: '10:00', endTime: '18:00', graceMinutes: 0 };

export interface GeoCoordinate {
  latitude: number;
  longitude: number;
}

// Calculate distance between two coordinates in meters (Haversine formula)
export function calculateHaversineDistance(coord1: GeoCoordinate, coord2: GeoCoordinate): number {
  const R = 6371e3; // Earth's radius in meters
  const lat1 = (coord1.latitude * Math.PI) / 180;
  const lat2 = (coord2.latitude * Math.PI) / 180;
  const deltaLat = ((coord2.latitude - coord1.latitude) * Math.PI) / 180;
  const deltaLng = ((coord2.longitude - coord1.longitude) * Math.PI) / 180;

  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) * Math.sin(deltaLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

export interface RecordPunchParams {
  tenantId: string;
  employeeId: string;
  punchType: 'CHECK_IN' | 'CHECK_OUT';
  deviceType?: 'WEB' | 'MOBILE_GPS' | 'QR' | 'BIOMETRIC' | 'FACE';
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  selfieUrl?: string;
  ipAddress?: string;
  timestamp?: Date;
}

export async function recordRawAttendancePunch(params: RecordPunchParams) {
  const employee = await prisma.employee.findUnique({
    where: { id: params.employeeId },
    include: { branchLocation: true },
  });

  if (!employee) {
    throw new Error('Employee not found');
  }

  // Verification status of the punch location:
  //   VERIFIED            inside the employee's office radius
  //   GEOFENCE_WARNING    outside the office radius
  //   NO_OFFICE_LOCATION  punch has a location, but the employee's office has no coordinates set
  //   NO_LOCATION         punch has no location (hardware devices only; self-service punches require one)
  const hasPunchLocation = params.latitude != null && params.longitude != null;
  const office = employee.branchLocation;
  const hasOffice = office?.latitude != null && office?.longitude != null;
  let isGeofenced = true;
  let verificationStatus = 'NO_LOCATION';
  if (hasPunchLocation && hasOffice) {
    const dist = calculateHaversineDistance(
      { latitude: params.latitude!, longitude: params.longitude! },
      { latitude: office!.latitude!, longitude: office!.longitude! }
    );
    isGeofenced = dist <= (office!.geofenceRadiusMeters || 200);
    verificationStatus = isGeofenced ? 'VERIFIED' : 'GEOFENCE_WARNING';
  } else if (hasPunchLocation) {
    verificationStatus = 'NO_OFFICE_LOCATION';
  }

  const punchTimestamp = params.timestamp || new Date();

  // 1. IMMUTABLE Raw punch creation
  const punch = await prisma.rawAttendancePunch.create({
    data: {
      tenantId: params.tenantId,
      employeeId: params.employeeId,
      punchTimestamp,
      punchType: params.punchType,
      deviceType: params.deviceType || 'WEB',
      latitude: params.latitude,
      longitude: params.longitude,
      accuracy: params.accuracy,
      isGeofenced,
      selfieUrl: params.selfieUrl,
      ipAddress: params.ipAddress,
      verificationStatus,
    },
  });

  // 2. Trigger daily attendance derivation for this date
  await processDailyAttendanceRecord(params.tenantId, params.employeeId, punchTimestamp);

  return punch;
}

export async function processDailyAttendanceRecord(
  tenantId: string,
  employeeId: string,
  targetDate: Date
) {
  const dayStart = startOfDay(targetDate);
  const dayEnd = endOfDay(targetDate);

  // Fetch employee with shift & branch
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    include: { branchLocation: true },
  });
  if (!employee) return null;

  // Fetch shift policy (or default shift: 10:00 - 18:00)
  let shift = await prisma.shiftPolicy.findFirst({
    where: { tenantId, isDefault: true },
  });
  if (!shift) {
    shift = await prisma.shiftPolicy.create({
      data: {
        tenantId,
        name: 'General Shift (10:00 - 18:00)',
        code: 'GEN_1000_1800',
        startTime: DEFAULT_SHIFT.startTime,
        endTime: DEFAULT_SHIFT.endTime,
        graceMinutes: DEFAULT_SHIFT.graceMinutes,
        halfDayMinutes: 240,
        fullDayMinutes: 480,
        isDefault: true,
      },
    });
  }

  // Check if holiday
  const [holiday] = await holidaysForEmployee(tenantId, employeeId, dayStart, dayEnd);

  // Check if approved leave exists
  const approvedLeave = await prisma.leaveRequest.findFirst({
    where: {
      tenantId,
      employeeId,
      status: 'APPROVED',
      startDate: { lte: dayEnd },
      endDate: { gte: dayStart },
    },
    include: { leaveType: true },
  });

  // Check week-off (Saturday/Sunday for standard policy)
  const dayOfWeek = dayStart.getDay(); // 0 is Sunday, 6 is Saturday
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

  // Fetch all raw punches for this day
  const rawPunches = await prisma.rawAttendancePunch.findMany({
    where: {
      tenantId,
      employeeId,
      punchTimestamp: { gte: dayStart, lte: dayEnd },
    },
    orderBy: { punchTimestamp: 'asc' },
  });

  let firstCheckIn: Date | null = null;
  let lastCheckOut: Date | null = null;

  for (const p of rawPunches) {
    if (p.punchType === 'CHECK_IN' && !firstCheckIn) {
      firstCheckIn = p.punchTimestamp;
    }
    if (p.punchType === 'CHECK_OUT') {
      lastCheckOut = p.punchTimestamp;
    }
  }

  let totalWorkedMinutes = 0;
  if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn) {
    totalWorkedMinutes = differenceInMinutes(lastCheckOut, firstCheckIn);
  } else if (firstCheckIn && !lastCheckOut) {
    // Single punch logged so far
    totalWorkedMinutes = 0;
  }

  // Calculate Late / Early Departure
  let isLate = false;
  let lateMinutes = 0;
  let isEarlyDeparture = false;
  let earlyDepartureMinutes = 0;
  let overtimeMinutes = 0;

  if (firstCheckIn) {
    const shiftStartToday = parse(
      `${format(targetDate, 'yyyy-MM-dd')} ${shift.startTime}`,
      'yyyy-MM-dd HH:mm',
      new Date()
    );
    const lateThreshold = new Date(shiftStartToday.getTime() + shift.graceMinutes * 60000);
    if (firstCheckIn > lateThreshold) {
      isLate = true;
      lateMinutes = Math.max(0, differenceInMinutes(firstCheckIn, shiftStartToday));
    }
  }

  if (lastCheckOut) {
    const shiftEndToday = parse(
      `${format(targetDate, 'yyyy-MM-dd')} ${shift.endTime}`,
      'yyyy-MM-dd HH:mm',
      new Date()
    );
    if (lastCheckOut < shiftEndToday) {
      isEarlyDeparture = true;
      earlyDepartureMinutes = Math.max(0, differenceInMinutes(shiftEndToday, lastCheckOut));
    } else if (differenceInMinutes(lastCheckOut, shiftEndToday) > 30) {
      overtimeMinutes = differenceInMinutes(lastCheckOut, shiftEndToday);
    }
  }

  // Determine Attendance Status
  let status = 'ABSENT';
  if (holiday) {
    status = 'HOLIDAY';
  } else if (isWeekend) {
    // Weekends are never debited from leave balance, so leave spanning one must not turn it into LOP.
    status = 'WEEK_OFF';
  } else if (approvedLeave) {
    status = approvedLeave.isHalfDay ? 'HALF_DAY' : (approvedLeave.leaveType.isPaid ? 'PRESENT' : 'LOP');
  } else if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn) {
    // Clocked in AND clocked out => present. Late arrival / early exit are flagged separately.
    status = 'PRESENT';
  } else if (firstCheckIn && new Date() <= dayEnd) {
    // Clocked in, day still running: present until the day closes without a clock-out.
    status = 'PRESENT';
  }
  // Otherwise (no punch, or the day ended without a clock-out) => ABSENT.

  // Upsert Daily Attendance Record
  const existingRecord = await prisma.dailyAttendanceRecord.findUnique({
    where: {
      tenantId_employeeId_date: {
        tenantId,
        employeeId,
        date: dayStart,
      },
    },
  });

  // Before the company's attendance start date nobody is marked ABSENT: the HRMS was not in use yet,
  // and payroll would count those days as loss of pay. Drop a stale ABSENT record if one exists.
  if (status === 'ABSENT') {
    const startDate = await getAttendanceStartDate(tenantId);
    if (startDate && dayStart < startDate) {
      if (existingRecord && !existingRecord.isRegularized && existingRecord.status === 'ABSENT') {
        await prisma.dailyAttendanceRecord.delete({ where: { id: existingRecord.id } });
      }
      return existingRecord?.isRegularized ? existingRecord : null;
    }
  }

  if (existingRecord?.isRegularized) {
    // Preserve regularized state
    return existingRecord;
  }

  const record = await prisma.dailyAttendanceRecord.upsert({
    where: {
      tenantId_employeeId_date: {
        tenantId,
        employeeId,
        date: dayStart,
      },
    },
    update: {
      firstCheckIn,
      lastCheckOut,
      totalWorkedMinutes,
      status,
      isLate,
      isEarlyDeparture,
      lateMinutes,
      earlyDepartureMinutes,
      overtimeMinutes,
      shiftId: shift.id,
    },
    create: {
      tenantId,
      employeeId,
      date: dayStart,
      firstCheckIn,
      lastCheckOut,
      totalWorkedMinutes,
      status,
      isLate,
      isEarlyDeparture,
      lateMinutes,
      earlyDepartureMinutes,
      overtimeMinutes,
      shiftId: shift.id,
    },
  });

  return record;
}

export async function requestAttendanceRegularization(params: {
  tenantId: string;
  employeeId: string;
  requestedDate: Date;
  proposedCheckIn: Date;
  proposedCheckOut: Date;
  reason: string;
  attachmentUrl?: string;
  approverId?: string;
  backupApproverId?: string;
}) {
  const dayStart = startOfDay(params.requestedDate);

  // Ensure daily attendance record exists
  let record = await prisma.dailyAttendanceRecord.findUnique({
    where: {
      tenantId_employeeId_date: {
        tenantId: params.tenantId,
        employeeId: params.employeeId,
        date: dayStart,
      },
    },
  });

  if (!record) {
    record = await prisma.dailyAttendanceRecord.create({
      data: {
        tenantId: params.tenantId,
        employeeId: params.employeeId,
        date: dayStart,
        status: 'ABSENT',
      },
    });
  }

  const regularization = await prisma.attendanceRegularization.create({
    data: {
      tenantId: params.tenantId,
      employeeId: params.employeeId,
      attendanceRecordId: record.id,
      requestedDate: dayStart,
      proposedCheckIn: params.proposedCheckIn,
      proposedCheckOut: params.proposedCheckOut,
      reason: params.reason,
      attachmentUrl: params.attachmentUrl,
      approverId: params.approverId,
      backupApproverId: params.backupApproverId,
      status: 'PENDING',
    },
  });

  return regularization;
}

export async function approveAttendanceRegularization(params: {
  tenantId: string;
  regularizationId: string;
  actor: AuthUser;
  status: 'APPROVED' | 'REJECTED';
  notes?: string;
}) {
  const reg = await prisma.attendanceRegularization.findUnique({
    where: { id: params.regularizationId },
    include: { attendanceRecord: true },
  });

  if (!reg) throw new Error('Regularization request not found');
  if (reg.status !== 'PENDING') throw new Error('Regularization already processed');

  const updatedReg = await prisma.attendanceRegularization.update({
    where: { id: params.regularizationId },
    data: {
      status: params.status,
      approvedAt: new Date(),
      approverNotes: params.notes,
    },
  });

  if (params.status === 'APPROVED') {
    const workedMinutes = differenceInMinutes(reg.proposedCheckOut, reg.proposedCheckIn);
    await prisma.dailyAttendanceRecord.update({
      where: { id: reg.attendanceRecordId },
      data: {
        firstCheckIn: reg.proposedCheckIn,
        lastCheckOut: reg.proposedCheckOut,
        totalWorkedMinutes: workedMinutes,
        status: workedMinutes >= 240 ? 'PRESENT' : 'HALF_DAY',
        isRegularized: true,
        notes: `Regularized by ${params.actor.userId}: ${params.notes || 'Approved'}`,
      },
    });
  }

  await createAuditLog({
    tenantId: params.tenantId,
    actorId: params.actor.userId,
    actorRole: params.actor.roles[0] || 'APPROVER',
    action: `ATTENDANCE_REGULARIZATION_${params.status}`,
    entityType: 'ATTENDANCE_REGULARIZATION',
    entityId: reg.id,
    beforeState: { status: reg.status },
    afterState: { status: params.status, notes: params.notes },
  });

  return updatedReg;
}


// Employee statuses that are expected to mark attendance.
const ATTENDANCE_STATUSES = ['ACTIVE', 'PROBATION', 'CONFIRMED', 'NOTICE', 'TRANSFERRED'];

/**
 * Records a clock-out for every open day of companies with automatic clock-out (see auto-clock-out.ts).
 * Safe to run repeatedly: a day that has any clock-out is skipped.
 */
export async function applyAutoClockOut(now = new Date()) {
  let closed = 0;
  const tenants = await prisma.tenant.findMany({ select: { id: true, settings: true } });
  for (const tenant of tenants) {
    const rule = autoClockOutRule(tenant.settings);
    if (!rule) continue;
    const punches = await prisma.rawAttendancePunch.findMany({
      where: { tenantId: tenant.id, punchTimestamp: { gte: startOfDay(new Date(`${rule.from}T00:00:00`)), lte: now } },
      orderBy: { punchTimestamp: 'asc' },
      select: { employeeId: true, punchType: true, punchTimestamp: true },
    });
    const days = new Map<string, { employeeId: string; checkIn?: Date; checkedOut: boolean }>();
    for (const p of punches) {
      const key = `${p.employeeId}|${format(p.punchTimestamp, 'yyyy-MM-dd')}`;
      const day = days.get(key) || { employeeId: p.employeeId, checkedOut: false };
      if (p.punchType === 'CHECK_IN') day.checkIn ||= p.punchTimestamp;
      else day.checkedOut = true;
      days.set(key, day);
    }
    for (const day of days.values()) {
      if (!day.checkIn || day.checkedOut) continue;
      const at = autoClockOutAt(day.checkIn, rule.time, now);
      if (!at) continue;
      await prisma.rawAttendancePunch.create({
        data: {
          tenantId: tenant.id,
          employeeId: day.employeeId,
          punchTimestamp: at,
          punchType: 'CHECK_OUT',
          deviceType: 'AUTO',
          verificationStatus: AUTO_CLOCK_OUT,
        },
      });
      await processDailyAttendanceRecord(tenant.id, day.employeeId, at);
      closed += 1;
    }
  }
  return closed;
}

/**
 * Closes past days: for every working employee with a login, (re)computes each day from
 * `daysBack` days ago up to yesterday. Days with no punches, or with a clock-in but no clock-out,
 * become ABSENT; weekends / holidays / approved leave keep their own status. Regularized days are
 * left untouched. Safe to run repeatedly.
 */
export async function finalizeAttendance(daysBack = 7) {
  const autoClockOuts = await applyAutoClockOut();
  const today = startOfDay(new Date());
  const employees = await prisma.employee.findMany({
    where: { userId: { not: null }, status: { in: ATTENDANCE_STATUSES } },
    select: { id: true, tenantId: true, joiningDate: true },
  });

  let processed = 0;
  const startDates = new Map<string, Date | null>();
  let absent = 0;
  for (const emp of employees) {
    const joined = startOfDay(emp.joiningDate);
    if (!startDates.has(emp.tenantId)) startDates.set(emp.tenantId, await getAttendanceStartDate(emp.tenantId));
    const companyStart = startDates.get(emp.tenantId);
    for (let i = daysBack; i >= 1; i--) {
      const day = subDays(today, i);
      if (day < joined) continue;
      if (companyStart && day < companyStart) continue;
      const rec = await processDailyAttendanceRecord(emp.tenantId, emp.id, day);
      processed += 1;
      if (rec?.status === 'ABSENT') absent += 1;
    }
  }
  return { employees: employees.length, daysProcessed: processed, absentDays: absent, autoClockOuts };
}
