/**
 * The holiday CSV that can be downloaded, edited in a spreadsheet and uploaded again.
 * A row with a known ID updates that holiday; a row without one adds it. Nothing is ever deleted.
 */
export const HOLIDAY_COLUMNS = ['ID', 'Holiday name', 'Date (DD-MM-YYYY)', 'Location', 'Optional (Yes/No)'];
export const ALL_LOCATIONS = 'All Locations';

export interface FileHoliday {
  id: string;
  name: string;
  /** "YYYY-MM-DD" */
  date: string;
  isOptional: boolean;
  branchLocationId: string | null;
}

export interface Branch {
  id: string;
  name: string;
}

export type HolidayChange = Omit<FileHoliday, 'id'> & { id: string | null };

const cell = (s: string) => `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;

export function holidaysToCsv(holidays: FileHoliday[], branches: Branch[]): string {
  const branchName = new Map(branches.map((b) => [b.id, b.name]));
  const rows = holidays.map((h) => [
    h.id,
    h.name,
    h.date.split('-').reverse().join('-'),
    (h.branchLocationId && branchName.get(h.branchLocationId)) || ALL_LOCATIONS,
    h.isOptional ? 'Yes' : 'No',
  ]);
  return '\uFEFF' + [HOLIDAY_COLUMNS, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

/** Splits CSV text into rows of cells, honouring quoted cells. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (src[i + 1] === '"') value += src[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(value);
      value = '';
    } else if (c === '\n') {
      rows.push([...row, value]);
      row = [];
      value = '';
    } else if (c !== '\r') value += c;
  }
  rows.push([...row, value]);
  return rows;
}

/** Accepts DD-MM-YYYY, DD/MM/YYYY or YYYY-MM-DD and returns YYYY-MM-DD, or null. */
export function parseFileDate(raw: string): string | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(raw);
  const [y, m, d] = iso ? [+iso[1], +iso[2], +iso[3]] : dmy ? [+dmy[3], +dmy[2], +dmy[1]] : [0, 0, 0];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (y < 2000 || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/** Works out what an uploaded file changes. If there is any error, apply nothing. */
export function planHolidayImport(text: string, existing: FileHoliday[], branches: Branch[]) {
  const errors: string[] = [];
  const changes: HolidayChange[] = [];
  let unchanged = 0;

  const [header = [], ...rows] = parseCsv(text);
  const columns = HOLIDAY_COLUMNS.map((name) => header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase()));
  if (columns.slice(1, 3).some((i) => i < 0)) {
    return { changes, unchanged, errors: ['The file needs the columns "Holiday name" and "Date (DD-MM-YYYY)". Download the file and edit it.'] };
  }

  const branchByName = new Map(branches.map((b) => [b.name.trim().toLowerCase(), b.id]));
  const byId = new Map(existing.map((h) => [h.id, h]));
  const key = (h: { date: string; name: string }) => `${h.date}|${h.name}`;
  const byKey = new Map(existing.map((h) => [key(h), h]));
  const result = new Map(existing.map((h) => [h.id, key(h)]));
  const seen = new Set<string>();

  rows.forEach((r, i) => {
    if (r.every((v) => !v.trim())) return;
    const line = `Row ${i + 2}`;
    const [id, rawName, rawDate, location, optional] = columns.map((c) => (c < 0 ? '' : (r[c] || '').trim()));
    const name = rawName.replace(/^'(?=[=+\-@])/, '');
    const date = parseFileDate(rawDate);
    const branchLocationId = !location || location.toLowerCase() === ALL_LOCATIONS.toLowerCase() ? null : branchByName.get(location.toLowerCase());
    const yesNo = optional.toLowerCase();

    if (!name) return errors.push(`${line}: holiday name is missing.`);
    if (!date) return errors.push(`${line}: "${rawDate}" is not a valid date. Use DD-MM-YYYY.`);
    if (branchLocationId === undefined) return errors.push(`${line}: there is no office location called "${location}".`);
    if (!['', 'yes', 'no'].includes(yesNo)) return errors.push(`${line}: Optional must be Yes or No.`);

    const current = byId.get(id) || byKey.get(key({ date, name }));
    const change: HolidayChange = { id: current?.id || null, name, date, branchLocationId, isOptional: yesNo === 'yes' };
    const target = current?.id || `new-${i}`;
    if (seen.has(target)) return errors.push(`${line}: this holiday appears twice in the file.`);
    seen.add(target);
    result.set(target, key(change));

    if (
      current &&
      current.name === name &&
      current.date === date &&
      current.isOptional === change.isOptional &&
      current.branchLocationId === branchLocationId
    ) {
      unchanged += 1;
    } else {
      changes.push(change);
    }
  });

  const keys = Array.from(result.values());
  for (const k of new Set(keys.filter((v, i) => keys.indexOf(v) !== i))) {
    const [date, name] = k.split('|');
    errors.push(`Two holidays would be called "${name}" on ${date.split('-').reverse().join('-')}.`);
  }
  return { changes, unchanged, errors };
}
