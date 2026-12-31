/**
 * Automatic clock-out, on only for companies that set it in Tenant.settings:
 *   autoClockOutTime  "HH:mm" (server time zone)
 *   autoClockOutFrom  "YYYY-MM-DD"; earlier days are never touched
 */
export const AUTO_CLOCK_OUT = 'AUTO_CLOCK_OUT';

export interface AutoClockOutRule {
  time: string;
  from: string;
}

export function autoClockOutRule(rawSettings: string | null | undefined): AutoClockOutRule | null {
  try {
    const s = JSON.parse(rawSettings || '{}');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s.autoClockOutTime)) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.autoClockOutFrom)) return null;
    return { time: s.autoClockOutTime, from: s.autoClockOutFrom };
  } catch {
    return null;
  }
}

/**
 * The clock-out to record for a day that has a clock-in and no clock-out, or null if it is not due yet.
 * A clock-in at or after the cut-off is closed one minute later, and only once that day is over.
 */
export function autoClockOutAt(checkIn: Date, time: string, now: Date): Date | null {
  const [h, m] = time.split(':').map(Number);
  const cutOff = new Date(checkIn);
  cutOff.setHours(h, m, 0, 0);
  if (checkIn < cutOff) return now >= cutOff ? cutOff : null;
  const dayEnd = new Date(checkIn);
  dayEnd.setHours(23, 59, 59, 999);
  return now > dayEnd ? new Date(Math.min(checkIn.getTime() + 60000, dayEnd.getTime())) : null;
}
