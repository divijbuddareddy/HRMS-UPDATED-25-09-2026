import { describe, it, expect } from 'vitest';
import { parseLoginIdentifier, phoneKey, phoneMatches } from '../src/lib/login-identifier';

describe('Login with email or mobile number', () => {
  it('treats anything with @ as an email, lower-cased and trimmed', () => {
    expect(parseLoginIdentifier('  Divij@AutomationLabs.Online ')).toEqual({ kind: 'email', email: 'divij@automationlabs.online' });
  });

  it('reads mobile numbers in the formats people type', () => {
    for (const v of ['9876543210', '+91 98765 43210', '+919876543210', '098765-43210', '(+91) 98765.43210']) {
      expect(parseLoginIdentifier(v)).toEqual({ kind: 'phone', key: '9876543210' });
    }
  });

  it('rejects empty, short or non-phone text', () => {
    for (const v of ['', '   ', '12345', 'divij', '98765abc10', null, undefined, 42]) {
      expect(parseLoginIdentifier(v as any).kind).toBe('invalid');
    }
  });

  it('matches a stored number regardless of its format', () => {
    expect(phoneMatches('9876543210', null, '+91 98765 43210')).toBe(true);
    expect(phoneMatches('9876543210', '+919876543210', null)).toBe(true);
    expect(phoneMatches('9876543210', '+91 98765 43211', null)).toBe(false);
    expect(phoneMatches('9876543210', null, undefined)).toBe(false);
    expect(phoneKey('12345')).toBeNull();
  });
});
