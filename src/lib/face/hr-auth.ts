import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth';
import { can } from '@/lib/access-policy';
import type { AuthUser } from '@/lib/types';

/** Face attendance setup is for people who manage employees (HR admins, company admins). */
export async function requireFaceAdmin(
  req: NextRequest,
): Promise<{ user: AuthUser; response?: undefined } | { user?: undefined; response: NextResponse }> {
  const user = await getAuthenticatedUser(req);
  if (!user) return { response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  if (!can(user, 'employees:manage')) {
    return { response: NextResponse.json({ error: 'You do not have permission to manage face attendance.' }, { status: 403 }) };
  }
  return { user };
}
