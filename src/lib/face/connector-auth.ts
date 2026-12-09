import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { RATE_LIMIT_PER_MINUTE } from './constants';

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/** Long random token for a paired Connector. Only its hash is stored. */
export function newConnectorToken(): string {
  return 'fcon_' + crypto.randomBytes(32).toString('hex');
}

// No 0/O/1/I so the key can be read out over the phone.
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Setup key such as K7QM-2XPD-9TRB (60 bits of randomness, single use, 24 h). */
export function newSetupKey(): string {
  const bytes = crypto.randomBytes(12);
  const chars = Array.from(bytes, (b) => KEY_ALPHABET[b % KEY_ALPHABET.length]);
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8, 12)].map((g) => g.join('')).join('-');
}

export function normaliseSetupKey(key: string): string {
  return String(key || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashSetupKey(key: string): string {
  return sha256(normaliseSetupKey(key));
}

// ---- per-connector rate limit: 60 requests / minute, 429 + Retry-After ----
const hits = new Map<string, number[]>();

export function checkConnectorRate(connectorId: string, now = Date.now(), limit = RATE_LIMIT_PER_MINUTE) {
  const windowStart = now - 60_000;
  const recent = (hits.get(connectorId) || []).filter((t) => t > windowStart);
  if (recent.length >= limit) {
    hits.set(connectorId, recent);
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((recent[0] + 60_000 - now) / 1000)) };
  }
  recent.push(now);
  hits.set(connectorId, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetConnectorRate() {
  hits.clear();
}

export type ConnectorAuthResult =
  | { connector: NonNullable<Awaited<ReturnType<typeof findConnector>>>; response?: undefined }
  | { connector?: undefined; response: NextResponse };

function findConnector(tokenHash: string) {
  return prisma.faceConnector.findUnique({ where: { tokenHash } });
}

/**
 * Identify the Connector from its bearer token. The company always comes from the token,
 * never from the request body. Unknown or revoked token -> 401 (the Connector then wipes its data).
 */
export async function authenticateConnector(req: NextRequest): Promise<ConnectorAuthResult> {
  const header = req.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const unauthorized = () => ({
    response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
  });
  if (!token.startsWith('fcon_')) return unauthorized();

  const connector = await findConnector(sha256(token));
  if (!connector || connector.status !== 'ACTIVE') return unauthorized();

  const tenant = await prisma.tenant.findUnique({ where: { id: connector.tenantId }, select: { status: true } });
  if (!tenant || tenant.status === 'SUSPENDED' || tenant.status === 'ARCHIVED') return unauthorized();

  const rate = checkConnectorRate(connector.id);
  if (!rate.allowed) {
    return {
      response: NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } },
      ),
    };
  }
  return { connector };
}

export function clientIp(req: NextRequest): string | undefined {
  return req.headers.get('x-forwarded-for')?.split(',')[0].trim() || req.headers.get('x-real-ip') || undefined;
}
