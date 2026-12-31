/** Monthly attendance register as CSV: one row per employee, one column per day, then totals. */
const CODES: Record<string, string> = {
  PRESENT: 'P',
  ABSENT: 'A',
  HALF_DAY: 'HD',
  LOP: 'LOP',
  WEEK_OFF: 'WO',
  HOLIDAY: 'H',
};

const TOTALS: [string, string][] = [
  ['Present', 'P'],
  ['Absent', 'A'],
  ['Half day', 'HD'],
  ['Unpaid leave', 'LOP'],
  ['Week off', 'WO'],
  ['Holiday', 'H'],
];

export interface RegisterEmployee {
  id: string;
  code: string;
  name: string;
  department: string;
}

export interface RegisterRecord {
  employeeId: string;
  /** Day of the month, 1-31. */
  day: number;
  status: string;
}

// Quote every cell, and stop spreadsheet programs from running a value as a formula.
const cell = (v: string | number) => {
  const s = String(v);
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

export function attendanceRegisterCsv(month: number, year: number, employees: RegisterEmployee[], records: RegisterRecord[]): string {
  const days = Array.from({ length: new Date(year, month, 0).getDate() }, (_, i) => i + 1);
  const byDay = new Map(records.map((r) => [`${r.employeeId}|${r.day}`, CODES[r.status] || r.status]));
  const two = (n: number) => String(n).padStart(2, '0');
  const header = ['Employee code', 'Name', 'Department', ...days.map((d) => `${two(d)}-${two(month)}-${year}`), ...TOTALS.map(([label]) => label)];
  const rows = employees.map((e) => {
    const marks = days.map((d) => byDay.get(`${e.id}|${d}`) || '');
    return [e.code, e.name, e.department, ...marks, ...TOTALS.map(([, code]) => marks.filter((m) => m === code).length)];
  });
  // The BOM makes Excel read the file as UTF-8.
  return '\uFEFF' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}
