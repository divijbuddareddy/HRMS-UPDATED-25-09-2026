import { ALLOWED_SERVER_SETTINGS } from './constants';

/** Company-level Connector settings that HR may override, taken from Tenant.settings.faceAttendance. */
export function serverSettingsFrom(tenantSettings: string | null | undefined): Record<string, unknown> {
  try {
    const all = JSON.parse(tenantSettings || '{}');
    const fa = all?.faceAttendance;
    if (!fa || typeof fa !== 'object') return {};
    const out: Record<string, unknown> = {};
    for (const k of ALLOWED_SERVER_SETTINGS) {
      if (k in fa && (typeof fa[k] === 'number' || typeof fa[k] === 'boolean')) out[k] = fa[k];
    }
    return out;
  } catch {
    return {};
  }
}
