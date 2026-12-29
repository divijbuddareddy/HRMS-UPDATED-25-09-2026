import { prisma } from "../prisma";
import { generatePayslipPDF } from "./payslip-pdf";
import { getPayslipBranding } from "./branding";
import { summarizeLeave } from "./payslip-leave";

/** The one place a published payslip PDF is put together, for downloads and emails. */
export async function findPayslipForPdf(tenantId: string, payslipId: string) {
    return prisma.payslip.findFirst({
      where: {
        id: payslipId,
        tenantId: tenantId,
      },
      include: {
        payrollItem: true,
        employee: {
          include: {
            legalEntity: true,
            branchLocation: true,
            department: true,
            designation: true,
            bank: true,
            identity: true,
          },
        },
      },
    });
}

export async function renderPayslipPdf(payslip: NonNullable<Awaited<ReturnType<typeof findPayslipForPdf>>>) {
    const earningsBreakdown = JSON.parse(payslip.payrollItem?.earningsBreakdown || "{}");
    const deductionsBreakdown = JSON.parse(payslip.payrollItem?.deductionsBreakdown || "{}");

    // Real company / employee data only; no sample fallbacks.
    const tenant = await prisma.tenant.findUnique({ where: { id: payslip.tenantId }, select: { name: true, settings: true } });
    // One payslip can be paid on a different day from its run: settings.paymentDates[payslipId] = "YYYY-MM-DD".
    let ownDate: string | undefined;
    try {
      ownDate = JSON.parse(tenant?.settings || "{}").paymentDates?.[payslip.id];
    } catch {
      ownDate = undefined;
    }
    const entity = payslip.employee.legalEntity;
    const branch = payslip.employee.branchLocation;
    const branding = await getPayslipBranding(payslip.tenantId);

    // Payment date = when the run was published (or locked); HR signature = adopted e-signature of
    // whoever locked the run; employee signature = the employee's own adopted e-signature.
    const run = payslip.payrollItem
      ? await prisma.payrollRun.findUnique({
          where: { id: payslip.payrollItem.payrollRunId },
          select: { lockedBy: true, lockedAt: true, publishedAt: true },
        })
      : null;
    const paidOn = ownDate ? new Date(`${ownDate}T12:00:00+05:30`) : run?.publishedAt || run?.lockedAt;
    const hrEmployee = run?.lockedBy
      ? await prisma.employee.findFirst({ where: { userId: run.lockedBy, tenantId: payslip.tenantId }, select: { id: true } })
      : null;
    const [hrSig, empSig] = await Promise.all([
      hrEmployee ? prisma.adoptedSignature.findUnique({ where: { employeeId: hrEmployee.id } }) : null,
      prisma.adoptedSignature.findUnique({ where: { employeeId: payslip.employeeId } }),
    ]);

    const monthStart = new Date(payslip.year, payslip.month - 1, 1);
    const monthEnd = new Date(payslip.year, payslip.month, 0, 23, 59, 59, 999);
    const [leaves, holidays] = await Promise.all([
      prisma.leaveRequest.findMany({
        where: {
          tenantId: payslip.tenantId,
          employeeId: payslip.employeeId,
          status: "APPROVED",
          startDate: { lte: monthEnd },
          endDate: { gte: monthStart },
        },
        include: { leaveType: true },
      }),
      prisma.holiday.findMany({
        where: { tenantId: payslip.tenantId, date: { gte: monthStart, lte: monthEnd } },
        select: { date: true },
      }),
    ]);

    return generatePayslipPDF({
      leave: summarizeLeave(leaves, payslip.month, payslip.year, holidays.map((h) => h.date)),
      companyName: entity?.name || tenant?.name || "",
      companyAddress:
        branding.address ||
        entity?.registeredAddress ||
        (branch ? [branch.city, branch.state, branch.country].filter(Boolean).join(", ") : undefined),
      companyPhone: branding.phone || undefined,
      companyEmail: branding.email || undefined,
      companyWebsite: branding.website || undefined,
      logoDataUrl: branding.logoDataUrl || undefined,
      paymentDate: paidOn
        ? new Date(paidOn).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" })
        : undefined,
      hrSignatureDataUrl: hrSig?.signatureDataUrl || null,
      employeeSignatureDataUrl: empSig?.signatureDataUrl || null,
      payslipNumber: payslip.payslipNumber,
      month: payslip.month,
      year: payslip.year,
      employee: {
        firstName: payslip.employee.firstName,
        lastName: payslip.employee.lastName,
        employeeCode: payslip.employee.employeeCode,
        designation: payslip.employee.designation?.title,
        department: payslip.employee.department?.name,
        dateOfJoining: payslip.employee.joiningDate ? new Date(payslip.employee.joiningDate).toLocaleDateString("en-IN") : undefined,
        bankName: payslip.employee.bank?.bankName || undefined,
        accountNumber: payslip.employee.bank?.accountNumber || undefined,
        accountHolderName: payslip.employee.bank?.accountHolderName || undefined,
        branchName: payslip.employee.bank?.branchName || undefined,
        ifscCode: payslip.employee.bank?.ifscCode || undefined,
        panNumber: payslip.employee.identity?.panNumber || undefined,
        uanNumber: payslip.employee.identity?.uanNumber || undefined,
        taxRegime: payslip.payrollItem?.taxRegime || "NEW",
        location: branch?.city || undefined,
      },
      payableDays: payslip.payableDays,
      lopDays: payslip.payrollItem?.unpaidLopDays || 0,
      earningsBreakdown,
      deductionsBreakdown,
      grossEarnings: payslip.grossEarnings,
      totalDeductions: payslip.totalDeductions,
      netSalary: payslip.netSalary,
    });
}
