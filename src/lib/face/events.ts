import { DIRECTIONS, MAX_EVENT_AGE_DAYS, MAX_EVENT_FUTURE_MINUTES } from './constants';

export interface RawEvent {
  event_id?: unknown;
  employee_id?: unknown;
  camera_id?: unknown;
  direction?: unknown;
  occurred_at?: unknown;
  confidence?: unknown;
  model_version?: unknown;
}

export interface ParsedEvent {
  eventId: string;
  employeeCode: string;
  cameraKey: string;
  direction: 'IN' | 'OUT';
  occurredAt: Date;
  confidence: number;
  modelVersion: string | null;
}

/** Returns the parsed event, or a reason string when the event is malformed. */
export function parseEvent(raw: RawEvent): ParsedEvent | string {
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
  const eventId = str(raw.event_id, 64);
  const employeeCode = str(raw.employee_id, 64);
  const cameraKey = str(raw.camera_id, 64);
  if (!eventId || !employeeCode || !cameraKey) return 'bad_event';
  // Cameras can be BOTH; the Connector always decides IN or OUT before sending.
  if (raw.direction !== 'IN' && raw.direction !== 'OUT') return 'bad_event';
  if (typeof raw.occurred_at !== 'string') return 'bad_event';
  const occurredAt = new Date(raw.occurred_at);
  if (Number.isNaN(occurredAt.getTime())) return 'bad_event';
  const confidence = typeof raw.confidence === 'number' && Number.isFinite(raw.confidence) ? raw.confidence : 0;
  return {
    eventId,
    employeeCode,
    cameraKey,
    direction: raw.direction,
    occurredAt,
    confidence,
    modelVersion: typeof raw.model_version === 'string' ? raw.model_version.slice(0, 40) : null,
  };
}

/** Older than 7 days or more than 5 minutes ahead of the server clock is rejected. */
export function isTimeAcceptable(occurredAt: Date, now = new Date()): boolean {
  const oldest = now.getTime() - MAX_EVENT_AGE_DAYS * 86_400_000;
  const latest = now.getTime() + MAX_EVENT_FUTURE_MINUTES * 60_000;
  const t = occurredAt.getTime();
  return t >= oldest && t <= latest;
}

export function isDirection(v: unknown): v is (typeof DIRECTIONS)[number] {
  return typeof v === 'string' && (DIRECTIONS as readonly string[]).includes(v);
}
