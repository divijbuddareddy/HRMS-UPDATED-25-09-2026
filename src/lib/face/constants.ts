/** Template model the Connector uses. Templates built with another model must never be mixed in. */
export const MODEL_VERSION = 'sface-2021dec';

export const DIRECTIONS = ['IN', 'OUT', 'BOTH'] as const;
export type Direction = (typeof DIRECTIONS)[number];

export const SETUP_KEY_TTL_HOURS = 24;
export const MAX_EVENTS_PER_BATCH = 100;
export const MAX_EVENT_AGE_DAYS = 7;
export const MAX_EVENT_FUTURE_MINUTES = 5;
export const RATE_LIMIT_PER_MINUTE = 60;
/** A connector that has not sent a heartbeat for this long is shown as offline. */
export const ONLINE_WINDOW_SECONDS = 180;

export const MIN_ENROLL_PHOTOS = 2;
export const MAX_ENROLL_PHOTOS = 8;

/** Settings HR may override per company (stored in Tenant.settings.faceAttendance). Anything else is ignored. */
export const ALLOWED_SERVER_SETTINGS = [
  'cooldown_seconds',
  'cross_camera_seconds',
  'snapshots_enabled',
  'match_threshold',
  'match_margin',
  'frames_required',
  'min_eye_distance_px',
] as const;

export const CONSENT_TEXT =
  'I agree that my face image may be used to create a numeric face template for marking my attendance. ' +
  'The photos are not stored, only the template. I can withdraw this consent at any time, after which ' +
  'my template is deleted from every connected device.';
