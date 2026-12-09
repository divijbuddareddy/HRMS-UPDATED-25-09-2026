import { describe, it, expect, beforeEach } from 'vitest';
import {
  checkConnectorRate,
  hashSetupKey,
  newConnectorToken,
  newSetupKey,
  normaliseSetupKey,
  resetConnectorRate,
  sha256,
} from '../src/lib/face/connector-auth';
import { isTimeAcceptable, parseEvent } from '../src/lib/face/events';
import { serverSettingsFrom } from '../src/lib/face/settings';

describe('face attendance: keys and tokens', () => {
  it('setup keys look like XXXX-XXXX-XXXX and are unique', () => {
    const keys = new Set(Array.from({ length: 200 }, newSetupKey));
    expect(keys.size).toBe(200);
    for (const k of keys) expect(k).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  });

  it('a setup key hashes the same however it is typed', () => {
    const k = newSetupKey();
    expect(hashSetupKey(k.toLowerCase())).toBe(hashSetupKey(k));
    expect(hashSetupKey(k.replace(/-/g, ' '))).toBe(hashSetupKey(k));
    expect(normaliseSetupKey('ab-cd ef')).toBe('ABCDEF');
  });

  it('connector tokens are long, prefixed and only their hash is comparable', () => {
    const t = newConnectorToken();
    expect(t).toMatch(/^fcon_[0-9a-f]{64}$/);
    expect(sha256(t)).not.toContain(t);
  });
});

describe('face attendance: rate limit', () => {
  beforeEach(() => resetConnectorRate());
  it('allows 60 per minute, then answers with Retry-After, then recovers', () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 60; i++) expect(checkConnectorRate('c1', t0 + i * 10).allowed).toBe(true);
    const blocked = checkConnectorRate('c1', t0 + 700);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(checkConnectorRate('c2', t0 + 700).allowed).toBe(true); // other connectors are unaffected
    expect(checkConnectorRate('c1', t0 + 61_000).allowed).toBe(true);
  });
});

describe('face attendance: events', () => {
  const good = {
    event_id: 'e1', employee_id: 'EMP023', camera_id: 'cam_main', direction: 'IN',
    occurred_at: '2026-12-02T09:40:12+05:30', confidence: 0.94, model_version: 'sface-2021dec',
  };

  it('parses a valid event', () => {
    const p = parseEvent(good);
    expect(typeof p).toBe('object');
    if (typeof p === 'object') {
      expect(p.employeeCode).toBe('EMP023');
      expect(p.direction).toBe('IN');
      expect(p.occurredAt.toISOString()).toBe('2026-12-02T04:10:12.000Z');
    }
  });

  it('rejects malformed events', () => {
    expect(parseEvent({ ...good, event_id: '' })).toBe('bad_event');
    expect(parseEvent({ ...good, direction: 'BOTH' })).toBe('bad_event'); // the Connector must decide IN or OUT
    expect(parseEvent({ ...good, occurred_at: 'yesterday' })).toBe('bad_event');
    expect(parseEvent({ ...good, employee_id: 5 })).toBe('bad_event');
  });

  it('time window: not older than 7 days, not more than 5 minutes ahead', () => {
    const now = new Date('2026-12-09T10:00:00Z');
    expect(isTimeAcceptable(new Date('2026-12-09T09:59:00Z'), now)).toBe(true);
    expect(isTimeAcceptable(new Date('2026-12-02T10:01:00Z'), now)).toBe(true);
    expect(isTimeAcceptable(new Date('2026-12-02T09:59:00Z'), now)).toBe(false);
    expect(isTimeAcceptable(new Date('2026-12-09T10:04:00Z'), now)).toBe(true);
    expect(isTimeAcceptable(new Date('2026-12-09T10:06:00Z'), now)).toBe(false);
  });
});

describe('face attendance: server settings', () => {
  it('passes only allowed numeric/boolean settings to the Connector', () => {
    const s = JSON.stringify({ faceAttendance: { cooldown_seconds: 300, snapshots_enabled: true, evil: 1, match_threshold: 'x' } });
    expect(serverSettingsFrom(s)).toEqual({ cooldown_seconds: 300, snapshots_enabled: true });
    expect(serverSettingsFrom('not json')).toEqual({});
    expect(serverSettingsFrom(null)).toEqual({});
  });
});
