import { prisma } from '../prisma';
import { findPayslipForPdf, renderPayslipPdf } from './render-payslip';

/**
 * Emails each employee their payslip PDF (sent through Resend) when a payroll run is locked.
 * On only for companies with Tenant.settings.payslipEmail = true, from the month in
 * settings.payslipEmailFrom ("YYYY-MM") onwards.
 */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildPayslipEmail(p: { to: string; firstName: string; company: string; month: number; year: number }) {
  const period = `${MONTHS[p.month - 1]} ${p.year}`;
  const url = `${process.env.APP_URL || 'https://hrms.automationlabs.online'}/payroll`;
  const from = process.env.PAYSLIP_EMAIL_FROM || 'hr@automationlabs.online';
  return {
    from: `${p.company.replace(/[<>"]/g, '')} <${from}>`,
    to: [p.to],
    subject: `Your payslip for ${period}`,
    text: `Hi ${p.firstName},\n\nYour payslip for ${period} is attached. You can also sign in to view it:\n${url}\n\n${p.company}`,
    html: `<p>Hi ${escapeHtml(p.firstName)},</p><p>Your payslip for <strong>${period}</strong> is attached.</p><p><a href="${url}">Sign in to view it online</a></p><p>${escapeHtml(p.company)}</p>`,
  };
}

/** Never throws: a mail problem must not undo or block locking the run. */
export async function emailPayslips(params: {
  tenantId: string;
  month: number;
  year: number;
  employeeIds: string[];
}): Promise<{ sent: number; failed: number; error?: string }> {
  let sent = 0;
  let failed = 0;
  let error: string | undefined;
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: params.tenantId }, select: { name: true, settings: true } });
    const settings = JSON.parse(tenant?.settings || '{}');
    const period = `${params.year}-${String(params.month).padStart(2, '0')}`;
    if (!tenant || settings.payslipEmail !== true || period < (settings.payslipEmailFrom || '')) return { sent, failed };
    const key = process.env.RESEND_API_KEY;
    if (!key) return { sent, failed: params.employeeIds.length, error: 'RESEND_API_KEY is not set' };

    const payslips = await prisma.payslip.findMany({
      where: { tenantId: params.tenantId, month: params.month, year: params.year, employeeId: { in: params.employeeIds } },
      select: { id: true, employee: { select: { firstName: true, userId: true, employeeCode: true } } },
    });
    for (const row of payslips) {
      try {
        const user = row.employee.userId
          ? await prisma.user.findFirst({ where: { id: row.employee.userId, tenantId: params.tenantId }, select: { email: true } })
          : null;
        const payslip = user?.email ? await findPayslipForPdf(params.tenantId, row.id) : null;
        if (!user?.email || !payslip) throw new Error(`No email address for ${row.employee.employeeCode}`);
        const pdf = await renderPayslipPdf(payslip);
        const message = {
          ...buildPayslipEmail({ to: user.email, firstName: row.employee.firstName.trim(), company: tenant.name, month: params.month, year: params.year }),
          attachments: [{
            filename: `Payslip_${row.employee.employeeCode}_${String(params.month).padStart(2, '0')}_${params.year}.pdf`,
            content: Buffer.from(pdf.output('arraybuffer')).toString('base64'),
          }],
        };
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(message),
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) throw new Error(`Resend returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
        sent++;
      } catch (e: any) {
        failed++;
        error = e.message;
      }
      // Stay under Resend's request rate limit.
      await new Promise((r) => setTimeout(r, 600));
    }
    return { sent, failed, error };
  } catch (e: any) {
    return { sent, failed: params.employeeIds.length - sent, error: e.message };
  }
}
