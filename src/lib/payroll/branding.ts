import { prisma } from '../prisma';

/**
 * Per-company payslip branding, stored in Tenant.settings.payslipBranding:
 * the company logo (PNG/JPEG data URL) and the contact lines printed in the payslip header.
 * HR / payroll managers set it on the Payroll > Payslip Settings tab.
 */
export type PayslipBranding = {
  logoDataUrl: string | null;
  address: string;
  phone: string;
  email: string;
  website: string;
};

export const EMPTY_BRANDING: PayslipBranding = { logoDataUrl: null, address: '', phone: '', email: '', website: '' };

/** ~400 KB image once decoded; keeps the settings row and every PDF small. */
const MAX_LOGO_DATA_URL_LENGTH = 560_000;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);

function parseSettings(raw: string | null | undefined): any {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** Returns an error message, or null when the logo is a real PNG/JPEG within the size limit. */
export function validateLogo(dataUrl: unknown): string | null {
  if (typeof dataUrl !== 'string' || !dataUrl) return 'Please choose a logo image.';
  if (dataUrl.length > MAX_LOGO_DATA_URL_LENGTH) return 'Logo is too large. Please use an image under 400 KB.';
  const m = dataUrl.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return 'Logo must be a PNG or JPG image.';
  const buf = Buffer.from(m[2], 'base64');
  const ok = m[1] === 'png' ? buf.subarray(0, 8).equals(PNG_MAGIC) : buf.subarray(0, 3).equals(JPEG_MAGIC);
  if (buf.length < 100 || !ok) return 'Logo image is not valid.';
  return null;
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export async function getPayslipBranding(tenantId: string): Promise<PayslipBranding> {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } });
  const b = parseSettings(tenant?.settings).payslipBranding || {};
  return {
    logoDataUrl: typeof b.logoDataUrl === 'string' && !validateLogo(b.logoDataUrl) ? b.logoDataUrl : null,
    address: clean(b.address, 120),
    phone: clean(b.phone, 40),
    email: clean(b.email, 80),
    website: clean(b.website, 80),
  };
}

/**
 * Save branding. Text fields are trimmed and length-capped; `logoDataUrl` may be
 * a new image, null (remove the logo) or undefined (keep the current one).
 */
export async function savePayslipBranding(
  tenantId: string,
  input: { logoDataUrl?: string | null; address?: string; phone?: string; email?: string; website?: string },
): Promise<PayslipBranding> {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } });
  const settings = parseSettings(tenant?.settings);
  const current = settings.payslipBranding || {};
  const next = {
    logoDataUrl: input.logoDataUrl === undefined ? current.logoDataUrl ?? null : input.logoDataUrl,
    address: clean(input.address, 120),
    phone: clean(input.phone, 40),
    email: clean(input.email, 80),
    website: clean(input.website, 80),
  };
  settings.payslipBranding = next;
  await prisma.tenant.update({ where: { id: tenantId }, data: { settings: JSON.stringify(settings) } });
  return getPayslipBranding(tenantId);
}
