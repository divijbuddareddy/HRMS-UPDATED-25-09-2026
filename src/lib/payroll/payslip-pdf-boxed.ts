import { jsPDF } from "jspdf";
import type { PayslipPDFData } from "./payslip-pdf";

/**
 * The payslip layout for every company.
 */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const LABELS: Record<string, string> = {
  BASIC: "Basic Salary",
  HRA: "HRA",
  SPECIAL_ALLOWANCE: "Special Allowance",
  PF_EE: "Provident Fund",
  ESI_EE: "ESI",
  PT: "Profession Tax",
  TDS: "Income Tax",
  LOSS_OF_PAY: "Loss of Pay",
  HALF_DAY_LOP: "Loss of Pay (half day)",
  CONVEYANCE: "Conveyance Allowance",
  BONUS: "Bonus / Incentive",
  OVERTIME: "Overtime Pay",
  SALARY_FOR_20_DAYS: "Salary for 20 days",
};
const label = (k: string) => LABELS[k] || k.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const money = (v: number) => Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
  "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

const below100 = (n: number) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]} ${ONES[n % 10]}`.trim());

/** Indian numbering: crore, lakh, thousand, hundred. */
function words(n: number): string {
  const parts: string[] = [];
  if (n >= 10000000) { parts.push(`${words(Math.floor(n / 10000000))} Crore`); n %= 10000000; }
  if (n >= 100000) { parts.push(`${below100(Math.floor(n / 100000))} Lakh`); n %= 100000; }
  if (n >= 1000) { parts.push(`${below100(Math.floor(n / 1000))} Thousand`); n %= 1000; }
  if (n >= 100) { parts.push(`${ONES[Math.floor(n / 100)]} Hundred`); n %= 100; }
  if (n) parts.push(below100(n));
  return parts.join(" ");
}

export function amountInWords(v: number): string {
  const total = Math.round(Math.abs(v || 0) * 100);
  const rupees = Math.floor(total / 100);
  const paise = total % 100;
  return `Rupees ${words(rupees) || "Zero"}${paise ? ` and ${below100(paise)} Paise` : ""} Only.`;
}

export function generateBoxedPayslipPDF(d: PayslipPDFData): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const L = 18;
  const R = 192;
  const MID = 105;

  const line = (x1: number, y1: number, x2: number, y2: number) => doc.line(x1, y1, x2, y2);
  const text = (t: string, x: number, y: number, size = 8.5, style: "normal" | "bold" | "italic" = "normal", align: "left" | "center" | "right" = "left") => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.text(t, x, y, { align });
  };
  const rule = (r = 0, g = 0, b = 0, w = 0.25) => { doc.setDrawColor(r, g, b); doc.setLineWidth(w); };
  doc.setTextColor(0, 0, 0);

  // Logo on the left, company name and address on the right
  if (d.logoDataUrl) {
    try {
      const fmt = d.logoDataUrl.startsWith("data:image/png") ? "PNG" : "JPEG";
      const props = doc.getImageProperties(d.logoDataUrl);
      const scale = Math.min(60 / props.width, 20 / props.height);
      doc.addImage(d.logoDataUrl, fmt, L, 12, props.width * scale, props.height * scale);
    } catch {
      // payslip is still valid without the logo
    }
  }
  text(d.companyName || "", R, 16, 12, "bold", "right");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  ((d.companyAddress ? doc.splitTextToSize(d.companyAddress, 75) : []) as string[])
    .slice(0, 4)
    .forEach((t, i) => doc.text(t, R, 21.5 + i * 4, { align: "right" }));

  // Title band
  rule();
  line(L, 37, R, 37);
  doc.setTextColor(16, 24, 96);
  text(`Pay Slip for ${MONTHS[(d.month - 1) % 12]} ${d.year}`, MID, 43.5, 13, "bold", "center");
  doc.setTextColor(0, 0, 0);
  line(L, 46, R, 46);

  // Employee details
  const e = d.employee;
  const left: [string, string][] = [
    ["EmpNo", e.employeeCode],
    ["Name", `${e.firstName} ${e.lastName}`.replace(/\s+/g, " ").trim()],
    ["Designation", e.designation || "-"],
    ["Bank Name", e.bankName || "-"],
    ["A/c Holder", e.accountHolderName || "-"],
  ];
  const right: [string, string][] = [
    ["Payable Days", d.payableDays === undefined ? "-" : String(d.payableDays)],
    ["Date of Joining", e.dateOfJoining || "-"],
    ["Bank A/c No", e.accountNumber || "-"],
    ["Location", e.location || "-"],
  ];
  left.forEach(([k, v], i) => { text(k, L + 2, 50.5 + i * 4, 8.5, i < 2 ? "bold" : "normal"); text(v || "-", L + 24, 50.5 + i * 4, 8.5, i < 2 ? "bold" : "normal"); });
  right.forEach(([k, v], i) => { text(k, 128, 50.5 + i * 4); text(v, 154, 50.5 + i * 4); });
  [L + 22, 126, 152].forEach((x) => line(x, 46, x, 77));
  rule(100, 0, 100, 0.35);
  line(L, 77, R, 77);

  // Earnings / deductions
  const cols = [L, 84, MID, 171, R];
  rule();
  text("Earnings", (cols[0] + cols[1]) / 2, 82, 8.5, "normal", "center");
  text("Current Month", (cols[1] + cols[2]) / 2, 82, 8.5, "normal", "center");
  text("Deductions", (cols[2] + cols[3]) / 2, 82, 8.5, "normal", "center");
  text("Current Month", (cols[3] + cols[4]) / 2, 82, 8.5, "normal", "center");
  rule(220, 0, 0, 0.7);
  line(L, 85, R, 85);
  rule();

  const earn = Object.entries(d.earningsBreakdown || {});
  const ded = Object.entries(d.deductionsBreakdown || {});
  earn.forEach(([k, v], i) => { text(label(k), L + 1, 89 + i * 4.5); text(money(v), cols[2] - 1, 89 + i * 4.5, 8.5, "normal", "right"); });
  ded.forEach(([k, v], i) => { text(label(k), MID + 1, 89 + i * 4.5); text(money(v), R - 1, 89 + i * 4.5, 8.5, "normal", "right"); });

  line(L, 196, R, 196);
  text("Total", (cols[0] + cols[1]) / 2, 200, 8.5, "bold", "center");
  text(money(d.grossEarnings), cols[2] - 1, 200, 8.5, "normal", "right");
  text(money(d.totalDeductions), R - 1, 200, 8.5, "normal", "right");
  line(L, 202, R, 202);
  cols.slice(1, 4).forEach((x) => line(x, 77, x, 202));

  // Net pay
  text(`Net Pay : Rs. ${money(d.netSalary)}`, L + 2, 207.5, 11, "bold");
  doc.setFont("helvetica", "italic");
  doc.setFontSize(9);
  (doc.splitTextToSize(amountInWords(d.netSalary), R - 82) as string[]).forEach((t, i) => doc.text(t, 80, 207.5 + i * 4));
  line(L, 213, R, 213);

  // Leave taken and payment date
  let y = 219;
  if (d.leave) {
    text(`Leave Taken : ${d.leave.total} day${d.leave.total === 1 ? "" : "s"}`, L + 2, y);
    d.leave.entries.slice(0, 5).forEach((t) => text(t, L + 2, (y += 4.2), 8));
    y += 6;
  }
  if (d.paymentDate) text(`Payment Date : ${d.paymentDate}`, L + 2, y);
  line(L, 250, R, 250);
  text("THIS IS A SYSTEM GENERATED PAYSLIP AND DOESN'T REQUIRE A SIGNATURE", L + 2, 255, 7.5);

  // Outer frame
  doc.rect(L, 37, R - L, 221, "S");

  return doc;
}
