/**
 * Sign-in identifier: a work email or a mobile number.
 *
 * Phone numbers are stored in many formats ("+919876543210", "+91 98765 43210",
 * "09876543210"), so they are compared on their last 10 digits: the national number
 * for India and most countries, without the country code or trunk 0.
 */
export type LoginIdentifier =
  | { kind: 'email'; email: string }
  | { kind: 'phone'; key: string }
  | { kind: 'invalid' };

export const PHONE_MATCH_DIGITS = 10;
const MIN_PHONE_DIGITS = 10;

export function phoneKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length < MIN_PHONE_DIGITS) return null;
  return digits.slice(-PHONE_MATCH_DIGITS);
}

export function parseLoginIdentifier(input: unknown): LoginIdentifier {
  if (typeof input !== 'string') return { kind: 'invalid' };
  const value = input.trim();
  if (!value) return { kind: 'invalid' };
  if (value.includes('@')) return { kind: 'email', email: value.toLowerCase() };
  // Only digits, spaces, +, -, ( ) and dots are allowed in a phone number
  if (!/^[+\d\s().-]+$/.test(value)) return { kind: 'invalid' };
  const key = phoneKey(value);
  return key ? { kind: 'phone', key } : { kind: 'invalid' };
}

/** True when either of the stored numbers is the same phone as `key`. */
export function phoneMatches(key: string, ...stored: (string | null | undefined)[]): boolean {
  return stored.some((s) => phoneKey(s) === key);
}
