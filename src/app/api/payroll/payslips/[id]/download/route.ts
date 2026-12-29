import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { can, forbidden } from "@/lib/access";
import { generatePayslipPDF } from "@/lib/payroll/payslip-pdf";
import { getPayslipBranding } from "@/lib/payroll/branding";
import { summarizeLeave } from "@/lib/payroll/payslip-leave";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await context.params;

    const payslip = await prisma.payslip.findFirst({
      where: {
        id,
        tenantId: user.tenantId,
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

    if (!payslip) {
      return NextResponse.json({ error: "Payslip not found" }, { status: 404 });
    }

    if (payslip.employeeId !== user.employeeId && !can(user, "payroll:manage")) {
      return forbidden("You can only download your own payslips.");
    }

    const earningsBreakdown = JSON.parse(payslip.payrollItem?.earningsBreakdown || "{}");
    const deductionsBreakdown = JSON.parse(payslip.payrollItem?.deductionsBreakdown || "{}");

    // Real company / employee data only; no sample fallbacks.
    const tenant = await prisma.tenant.findUnique({ where: { id: user.tenantId }, select: { name: true } });
    const entity = payslip.employee.legalEntity;
    const branch = payslip.employee.branchLocation;
    const branding = await getPayslipBranding(user.tenantId);

    // Payment date = when the run was published (or locked); HR signature = adopted e-signature of
    // whoever locked the run; employee signature = the employee's own adopted e-signature.
    const run = payslip.payrollItem
      ? await prisma.payrollRun.findUnique({
          where: { id: payslip.payrollItem.payrollRunId },
          select: { lockedBy: true, lockedAt: true, publishedAt: true },
        })
      : null;
    const paidOn = run?.publishedAt || run?.lockedAt;
    const hrEmployee = run?.lockedBy
      ? await prisma.employee.findFirst({ where: { userId: run.lockedBy, tenantId: user.tenantId }, select: { id: true } })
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
          tenantId: user.tenantId,
          employeeId: payslip.employeeId,
          status: "APPROVED",
          startDate: { lte: monthEnd },
          endDate: { gte: monthStart },
        },
        include: { leaveType: true },
      }),
      prisma.holiday.findMany({
        where: { tenantId: user.tenantId, date: { gte: monthStart, lte: monthEnd } },
        select: { date: true },
      }),
    ]);

    const pdfDoc = generatePayslipPDF({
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

    const pdfArrayBuffer = pdfDoc.output("arraybuffer");
    const monthStr = String(payslip.month).padStart(2, "0");
    const filename = `Payslip_${payslip.employee.employeeCode}_${monthStr}_${payslip.year}.pdf`;

    return new NextResponse(pdfArrayBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(pdfArrayBuffer.byteLength),
      },
    });
  } catch (error: any) {
    console.error("Payslip PDF download error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
