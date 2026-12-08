import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '../auth';
import { canManagePrivacy } from './policy';

export async function privacyUser(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return { user: null as null, res: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  return { user, res: null as null, admin: canManagePrivacy(user) };
}

export const clientIp = (req: NextRequest) =>
  req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || undefined;

export const fail = (e: any) => NextResponse.json({ error: e?.message || 'Server error' }, { status: 500 });
export const bad = (m: string, status = 400) => NextResponse.json({ error: m }, { status });
