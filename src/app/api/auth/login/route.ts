import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { verifyPassword, generateToken, checkRateLimit, resetRateLimit } from '@/lib/auth';
import { createAuditLog } from '@/lib/audit';
import { RoleName, DataScope } from '@/lib/types';
import { parseLoginIdentifier, phoneMatches } from '@/lib/login-identifier';

const userInclude = {
  tenant: true,
  userRoles: {
    include: {
      role: {
        include: {
          permissions: true,
        },
      },
    },
  },
  employee: true,
} satisfies Prisma.UserInclude;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    // `identifier` is a work email or a mobile number; `email` is still accepted from older clients.
    const rawIdentifier = body?.identifier ?? body?.email;
    const { password, tenantSlug } = body ?? {};

    if (!rawIdentifier || !password) {
      return NextResponse.json({ error: 'Email or mobile number and password are required' }, { status: 400 });
    }
    const identifier = parseLoginIdentifier(rawIdentifier);
    if (identifier.kind === 'invalid') {
      return NextResponse.json({ error: 'Enter a valid email or a 10-digit mobile number' }, { status: 400 });
    }

    const clientIp = req.headers.get('x-forwarded-for') || '127.0.0.1';
    const rateLimitKey = `${clientIp}:${identifier.kind === 'email' ? identifier.email : identifier.key}`;
    const rateCheck = checkRateLimit(rateLimitKey);

    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: `Too many failed login attempts. Please try again in ${Math.ceil((rateCheck.remainingMs || 0) / 60000)} minutes.` },
        { status: 429 }
      );
    }

    // Find tenant if slug provided, or find tenant by user email
    let tenantId: string | undefined;
    if (tenantSlug) {
      const tenant = await prisma.tenant.findUnique({ where: { slug: tenantSlug } });
      if (!tenant) {
        return NextResponse.json({ error: 'Tenant not found' }, { status: 404 });
      }
      tenantId = tenant.id;
    }

    let candidates;
    if (identifier.kind === 'email') {
      candidates = await prisma.user.findMany({
        take: 2,
        where: {
          email: identifier.email,
          ...(tenantId ? { tenantId } : {}),
        },
        include: userInclude,
      });
      if (candidates.length > 1) {
        return NextResponse.json(
          { error: 'This email is registered with more than one company. Please enter your Company ID (tenant slug).' },
          { status: 400 }
        );
      }
    } else {
      // Phone numbers are stored in mixed formats, so compare them in code on their last 10 digits.
      const withPhone = await prisma.user.findMany({
        where: {
          ...(tenantId ? { tenantId } : {}),
          OR: [{ phone: { not: null } }, { employee: { is: { mobilePhone: { not: null } } } }],
        },
        select: { id: true, tenantId: true, phone: true, employee: { select: { mobilePhone: true } } },
      });
      const matched = withPhone.filter((u) => phoneMatches(identifier.key, u.phone, u.employee?.mobilePhone));
      if (matched.length > 1) {
        const companies = new Set(matched.map((u) => u.tenantId));
        return NextResponse.json(
          {
            error: companies.size > 1
              ? 'This mobile number is registered with more than one company. Please enter your Company ID (tenant slug).'
              : 'This mobile number belongs to more than one account. Please sign in with your email.',
          },
          { status: 400 }
        );
      }
      candidates = matched.length
        ? await prisma.user.findMany({ where: { id: matched[0].id }, include: userInclude })
        : [];
    }
    const user = candidates[0];

    if (!user) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    if (user.status !== 'ACTIVE') {
      await createAuditLog({
        tenantId: user.tenantId,
        actorId: user.id,
        action: 'LOGIN_BLOCKED',
        entityType: 'USER',
        entityId: user.id,
        afterState: { reason: `User account is ${user.status}` },
        ipAddress: clientIp,
      });
      return NextResponse.json({ error: `Account is ${user.status.toLowerCase()}. Please contact HR admin.` }, { status: 403 });
    }

    const isMatch = await verifyPassword(password, user.passwordHash);
    if (!isMatch) {
      // Update failed login count
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: { increment: 1 } },
      });

      await createAuditLog({
        tenantId: user.tenantId,
        actorId: user.id,
        action: 'LOGIN_FAILED',
        entityType: 'USER',
        entityId: user.id,
        ipAddress: clientIp,
      });

      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    // Block sign-in for suspended companies (checked after the password so it reveals nothing to guessers)
    if (user.tenant.status === 'SUSPENDED' || user.tenant.status === 'ARCHIVED') {
      return NextResponse.json(
        { error: 'Access for your company is currently suspended. Please contact your service provider.' },
        { status: 403 }
      );
    }

    // Reset rate limit on success
    resetRateLimit(rateLimitKey);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lastLoginAt: new Date(),
      },
    });

    const roles = user.userRoles.map((ur) => ur.role.name as RoleName);
    const permissions = user.userRoles.flatMap((ur) =>
      ur.role.permissions.map((p) => ({
        permissionKey: p.permissionKey,
        dataScope: p.dataScope as DataScope,
        isSensitive: p.isSensitive,
      }))
    );

    const tokenPayload = {
      userId: user.id,
      tenantId: user.tenantId,
      email: user.email,
      employeeId: user.employee?.id,
      roles,
      permissions,
      departmentId: user.employee?.departmentId,
      branchLocationId: user.employee?.branchLocationId,
      legalEntityId: user.employee?.legalEntityId,
    };

    const token = generateToken(tokenPayload);

    await createAuditLog({
      tenantId: user.tenantId,
      actorId: user.id,
      actorRole: roles[0] || 'EMPLOYEE',
      action: 'LOGIN_SUCCESS',
      entityType: 'USER',
      entityId: user.id,
      ipAddress: clientIp,
    });

    const response = NextResponse.json({
      success: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        tenantId: user.tenantId,
        tenantName: user.tenant.name,
        mustChangePassword: user.mustChangePassword,
        roles,
        employee: user.employee
          ? {
              id: user.employee.id,
              employeeCode: user.employee.employeeCode,
              firstName: user.employee.firstName,
              lastName: user.employee.lastName,
              displayName: user.employee.displayName,
            }
          : null,
      },
    });

    response.cookies.set('token', token, {
      httpOnly: false, // Accessible to client app
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    });

    return response;
  } catch (error: any) {
    console.error('Login error:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
