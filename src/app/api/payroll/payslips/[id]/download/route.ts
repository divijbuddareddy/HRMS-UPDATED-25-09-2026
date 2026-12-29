import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { can, forbidden } from "@/lib/access";
import { findPayslipForPdf, renderPayslipPdf } from "@/lib/payroll/render-payslip";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await context.params;

    const payslip = await findPayslipForPdf(user.tenantId, id);

    if (!payslip) {
      return NextResponse.json({ error: "Payslip not found" }, { status: 404 });
    }

    if (payslip.employeeId !== user.employeeId && !can(user, "payroll:manage")) {
      return forbidden("You can only download your own payslips.");
    }

    const pdfDoc = await renderPayslipPdf(payslip);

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
