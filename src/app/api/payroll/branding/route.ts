import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth';
import { can, forbidden } from '@/lib/access';
import { createAuditLog } from '@/lib/audit';
import { getPayslipBranding, savePayslipBranding, validateLogo } from '@/lib/payroll/branding';

/** Payslip branding (logo + header contact lines) for the user's company. */
export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!can(user, 'payroll:manage')) return forbidden('Only HR, Finance or the company owner can view payslip settings.');
    return NextResponse.json({ branding: await getPayslipBranding(user.tenantId) });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * HR / Finance / owner: save payslip branding.
 * Body: { address, phone, email, website, logoDataUrl? } — logoDataUrl: PNG/JPEG data URL,
 * null to remove the logo, or omitted to keep it.
 */
export async function PUT(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!can(user, 'payroll:manage')) return forbidden('Only HR, Finance or the company owner can change payslip settings.');

    const body = await req.json().catch(() => ({}));
    if (body.logoDataUrl !== undefined && body.logoDataUrl !== null) {
      const invalid = validateLogo(body.logoDataUrl);
      if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
    }
    if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email).trim())) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }

    const branding = await savePayslipBranding(user.tenantId, {
      logoDataUrl: body.logoDataUrl,
      address: body.address,
      phone: body.phone,
      email: body.email,
      website: body.website,
    });

    await createAuditLog({
      tenantId: user.tenantId,
      actorId: user.userId,
      actorRole: user.roles[0],
      action: 'UPDATE_PAYSLIP_BRANDING',
      entityType: 'TENANT_SETTINGS',
      entityId: user.tenantId,
      afterState: {
        logo: body.logoDataUrl === undefined ? 'unchanged' : body.logoDataUrl ? 'updated' : 'removed',
        address: branding.address,
        phone: branding.phone,
        email: branding.email,
        website: branding.website,
      },
    });

    return NextResponse.json({ success: true, branding });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
