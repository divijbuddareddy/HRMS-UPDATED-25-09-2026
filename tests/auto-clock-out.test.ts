import { describe, it, expect } from 'vitest';
import { autoClockOutAt, autoClockOutRule } from '../src/lib/attendance/auto-clock-out';

const at = (s: string) => new Date(`2026-12-31T${s}`);

describe('Automatic clock-out', () => {
  it('is off unless both settings are valid', () => {
    expect(autoClockOutRule('{"autoClockOutTime":"18:00","autoClockOutFrom":"2026-12-31"}')).toEqual({ time: '18:00', from: '2026-12-31' });
    for (const raw of [null, '', 'x', '{}', '{"autoClockOutTime":"18:00"}', '{"autoClockOutTime":"6pm","autoClockOutFrom":"2026-12-31"}']) {
      expect(autoClockOutRule(raw)).toBeNull();
    }
  });

  it('clocks out at the cut-off once it is reached', () => {
    expect(autoClockOutAt(at('10:00:00'), '18:00', at('17:59:59'))).toBeNull();
    expect(autoClockOutAt(at('10:00:00'), '18:00', at('18:00:00'))).toEqual(at('18:00:00'));
  });

  it('closes a late clock-in only after the day is over', () => {
    expect(autoClockOutAt(at('19:00:00'), '18:00', at('23:00:00'))).toBeNull();
    expect(autoClockOutAt(at('19:00:00'), '18:00', new Date('2027-01-01T00:10:00'))).toEqual(at('19:01:00'));
  });
});
