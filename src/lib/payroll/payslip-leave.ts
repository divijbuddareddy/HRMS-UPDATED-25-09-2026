import { eachDayOfInterval, endOfMonth, format, isWeekend, startOfMonth } from 'date-fns';

export interface PayslipLeaveRequest {
  startDate: Date;
  endDate: Date;
  isHalfDay: boolean;
  leaveType: { name: string; isPaid: boolean };
}

/** Approved leave falling in one month, for the payslip. Weekends and holidays are not leave days. */
export function summarizeLeave(requests: PayslipLeaveRequest[], month: number, year: number, holidays: Date[] = []) {
  const first = startOfMonth(new Date(year, month - 1, 1));
  const last = endOfMonth(first);
  const off = new Set(holidays.map((h) => format(h, 'yyyy-MM-dd')));
  let total = 0;
  const entries: string[] = [];

  for (const r of [...requests].sort((a, b) => a.startDate.getTime() - b.startDate.getTime())) {
    const from = r.startDate > first ? r.startDate : first;
    const to = r.endDate < last ? r.endDate : last;
    if (from > to) continue;
    const days = eachDayOfInterval({ start: from, end: to }).filter((d) => !isWeekend(d) && !off.has(format(d, 'yyyy-MM-dd')));
    if (days.length === 0) continue;
    total += r.isHalfDay ? 0.5 : days.length;
    const dates = days.map((d) => format(d, 'dd MMM')).join(', ');
    const kind = `${r.leaveType.name}, ${r.leaveType.isPaid ? 'paid' : 'unpaid'}`;
    entries.push(`${dates}${r.isHalfDay ? ' (half day)' : ''} - ${kind}`);
  }

  return { total, entries };
}
