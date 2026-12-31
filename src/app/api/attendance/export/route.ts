import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { startOfMonth, endOfMonth } from 'date-fns';
import { forbidden } from '@/lib/access';
import { can } from '@/lib/access-policy';
import { attendanceRegisterCsv } from '@/lib/attendance/register';

/** GET /api/attendance/export?month=1&year=2027 -> CSV of everyone's attendance (company admin and HR). */
export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!can(user, 'attendance:manage')) return forbidden('Only the company admin and HR can download attendance.');

    const month = Number(req.nextUrl.searchParams.get('month'));
    const year = Number(req.nextUrl.searchParams.get('year'));
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 2100) {
      return NextResponse.json({ error: 'A valid month and year are required.' }, { status: 400 });
    }

    const start = startOfMonth(new Date(year, month - 1, 1));
    const end = endOfMonth(start);
    const records = await prisma.dailyAttendanceRecord.findMany({
      where: { tenantId: user.tenantId, date: { gte: start, lte: end } },
      select: { employeeId: true, date: true, status: true },
    });
    const employees = await prisma.employee.findMany({
      where: {
        tenantId: user.tenantId,
        OR: [
          { joiningDate: { lte: end }, status: { in: ['ACTIVE', 'PROBATION', 'CONFIRMED', 'NOTICE', 'TRANSFERRED'] } },
          { id: { in: Array.from(new Set(records.map((r) => r.employeeId))) } },
        ],
      },
      select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });

    const csv = attendanceRegisterCsv(
      month,
      year,
      employees.map((e) => ({
        id: e.id,
        code: e.employeeCode,
        name: `${e.firstName} ${e.lastName}`.trim(),
        department: e.department?.name || '',
      })),
      records.map((r) => ({ employeeId: r.employeeId, day: r.date.getDate(), status: r.status })),
    );

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="attendance-${year}-${String(month).padStart(2, '0')}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
