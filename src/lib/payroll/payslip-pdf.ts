import { jsPDF } from "jspdf";

export interface PayslipPDFData {
  companyName?: string;
  companyAddress?: string;
  companyTaxInfo?: string;
  companyPhone?: string;
  companyEmail?: string;
  companyWebsite?: string;
  logoDataUrl?: string;
  payslipNumber?: string;
  month: number;
  year: number;
  paymentDate?: string;
  /** Optional PNG data URLs printed on the signature lines. */
  hrSignatureDataUrl?: string | null;
  employeeSignatureDataUrl?: string | null;
  employee: {
    firstName: string;
    lastName: string;
    employeeCode: string;
    designation?: string;
    department?: string;
    dateOfJoining?: string;
    bankName?: string;
    accountNumber?: string;
    ifscCode?: string;
    panNumber?: string;
    uanNumber?: string;
    taxRegime?: string;
  };
  payableDays?: number;
  lopDays?: number;
  /** Approved leave in the month: total days and one line per request. */
  leave?: { total: number; entries: string[] };
  totalDaysInMonth?: number;
  earningsBreakdown: Record<string, number>;
  deductionsBreakdown: Record<string, number>;
  grossEarnings: number;
  totalDeductions: number;
  netSalary: number;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const LABELS: Record<string, string> = {
  BASIC: "Basic Salary",
  HRA: "House Rent Allowance",
  SPECIAL_ALLOWANCE: "Special Allowance",
  CONVEYANCE: "Conveyance Allowance",
  BONUS: "Bonus / Incentive",
  OVERTIME: "Overtime Pay",
  PF_EE: "Provident Fund",
  ESI_EE: "ESI",
  PT: "Professional Tax",
  TDS: "Income Tax (TDS)",
  SALARY_FOR_20_DAYS: "Salary for 20 days",
  HALF_DAY_LOP: "Half-day LOP deduction",
};
const label = (k: string) => LABELS[k] || k.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const money = (v: number) => Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type RGB = [number, number, number];
const ACCENT: RGB = [27, 172, 212];
const HEAD: RGB = [204, 213, 255];
const GRID: RGB = [21, 78, 160];
const INK: RGB = [17, 17, 17];

export function generatePayslipPDF(d: PayslipPDFData): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const L = 20;
  const R = W - 20;

  // jsPDF reuses the text colour as fill colour, so set colours explicitly every time.
  const fill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
  const ink = (c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
  const spaced = (t: string, x: number, y: number, s: number, center = false) => {
    const w = doc.getTextWidth(t) + s * Math.max(t.length - 1, 0);
    doc.text(t, center ? x - w / 2 : x, y, { charSpace: s });
  };

  // Decorations: top-left triangle and bottom wave
  fill(ACCENT);
  doc.triangle(0, 0, 34, 0, 0, 34, "F");
  fill(ACCENT);
  doc.lines([[55, 32, 125, 2, 210, -10], [0, 40], [-210, 0]], 0, 271, [1, 1], "F", true);

  // Header: logo (optional) + company name + contact lines
  // Dotted column on the right edge
  fill(INK);
  for (let i = 0; i < 13; i++) doc.circle(W - 9.5, 25 + i * 6.7, 1.25, "F");

  let tx = L;
  if (d.logoDataUrl) {
    try {
      const fmt = d.logoDataUrl.startsWith("data:image/png") ? "PNG" : "JPEG";
      const props = doc.getImageProperties(d.logoDataUrl);
      const boxW = 18;
      const boxH = 24;
      const scale = Math.min(boxW / props.width, boxH / props.height);
      const w = props.width * scale;
      const h = props.height * scale;
      doc.addImage(d.logoDataUrl, fmt, L + (boxW - w) / 2, 14 + (boxH - h) / 2, w, h);
      tx = L + 24;
    } catch {
      tx = L;
    }
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  ink(INK);
  spaced((d.companyName || "").toUpperCase(), tx, 25, 0.9);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  // Small round blue icons in front of each contact line
  const icon = (kind: "pin" | "phone" | "web" | "mail", x: number, y: number) => {
    const cy = y - 1;
    fill(GRID);
    doc.circle(x, cy, 1.5, "F");
    doc.setDrawColor(255, 255, 255);
    doc.setFillColor(255, 255, 255);
    doc.setLineWidth(0.25);
    if (kind === "pin") {
      doc.circle(x, cy - 0.3, 0.55, "F");
      doc.triangle(x - 0.45, cy, x + 0.45, cy, x, cy + 0.9, "F");
    } else if (kind === "phone") {
      doc.roundedRect(x - 0.45, cy - 0.85, 0.9, 1.7, 0.2, 0.2, "F");
    } else if (kind === "web") {
      doc.circle(x, cy, 0.85, "S");
      doc.line(x - 0.85, cy, x + 0.85, cy);
      doc.line(x, cy - 0.85, x, cy + 0.85);
    } else {
      doc.rect(x - 0.85, cy - 0.55, 1.7, 1.1, "S");
      doc.line(x - 0.85, cy - 0.55, x, cy + 0.1);
      doc.line(x, cy + 0.1, x + 0.85, cy - 0.55);
    }
  };
  const leftC = ([[d.companyAddress, "pin"], [d.companyPhone, "phone"]] as const).filter(([t]) => !!t);
  const rightC = ([[d.companyEmail, "mail"], [d.companyWebsite, "web"]] as const).filter(([t]) => !!t);
  // Wrapped lines (e.g. a long address) push the next item down so nothing overlaps.
  let leftY = 32;
  leftC.forEach(([t, k]) => {
    const lines = doc.splitTextToSize(String(t), 68) as string[];
    icon(k, tx + 1.5, leftY);
    ink(INK);
    lines.forEach((ln, li) => doc.text(ln, tx + 4.5, leftY + li * 3.6));
    leftY += (lines.length - 1) * 3.6 + 5.2;
  });
  rightC.forEach(([t, k], i) => { icon(k, tx + 74.5, 32 + i * 4.8); ink(INK); doc.text(String(t), tx + 77.5, 32 + i * 4.8); });

  doc.setDrawColor(INK[0], INK[1], INK[2]);
  doc.setLineWidth(1);
  doc.line(tx, 46, R - 8, 46);

  // Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  ink(INK);
  spaced("EMPLOYEE PAY SLIP", W / 2, 56, 1.2, true);

  // Employee details
  const e = d.employee;
  const details: [string, string][] = [
    ["Period", `${MONTHS[(d.month - 1) % 12]} ${d.year}`],
    ["Employee Name", `${e.firstName} ${e.lastName}`.trim()],
    ["Position", e.designation || "-"],
    ["Employee ID", e.employeeCode || "-"],
    ["Department", e.department || "-"],
  ];
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  let y = 68;
  details.forEach(([k, v], i) => {
    ink(INK);
    doc.text(k, L, y + i * 5.4, { charSpace: 0.3 });
    doc.text(":", L + 38, y + i * 5.4);
    doc.text(v, L + 41, y + i * 5.4, { charSpace: 0.3 });
  });
  y += details.length * 5.4;
  if (d.leave) {
    ink(INK);
    doc.text("Leave Taken", L, y, { charSpace: 0.3 });
    doc.text(":", L + 38, y);
    const lines = [`${d.leave.total} day${d.leave.total === 1 ? "" : "s"}`, ...d.leave.entries];
    lines.forEach((t) => {
      (doc.splitTextToSize(t, R - L - 41) as string[]).forEach((ln) => {
        doc.text(ln, L + 41, y);
        y += 5;
      });
    });
  }
  y += 3;

  // Tables
  const gap = 2;
  const tw = (R - L - gap) / 2;
  const aw = 29;
  const lw = tw - aw;
  const earn = Object.entries(d.earningsBreakdown || {});
  const ded = Object.entries(d.deductionsBreakdown || {});
  const rows = Math.max(earn.length, ded.length, 6);
  // Shorter rows make room for the leave lines so the page does not overflow.
  const rh = rows > 8 || d.leave?.entries.length ? 8 : 11;
  const hh = 16;

  doc.setDrawColor(GRID[0], GRID[1], GRID[2]);
  doc.setLineWidth(0.5);
  const box = (x: number, by: number, w: number, h: number, filled = false) => {
    if (filled) { fill(HEAD); doc.rect(x, by, w, h, "FD"); } else doc.rect(x, by, w, h, "S");
  };

  const table = (x: number, title: string, items: [string, number][], totalLabel: string, total: number) => {
    let ty = y;
    box(x, ty, lw, hh, true);
    box(x + lw, ty, aw, hh, true);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    ink(INK);
    spaced(title, x + lw / 2, ty + hh / 2 + 1.5, 1, true);
    spaced("Amount", x + lw + aw / 2, ty + hh / 2 - 1, 1, true);
    spaced("(INR)", x + lw + aw / 2, ty + hh / 2 + 3.8, 1, true);
    ty += hh;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    for (let i = 0; i < rows; i++) {
      box(x, ty, lw, rh);
      box(x + lw, ty, aw, rh);
      if (items[i]) {
        ink(INK);
        doc.text(label(items[i][0]), x + 3, ty + rh / 2 + 1.4, { maxWidth: lw - 5 });
        doc.text(money(items[i][1]), x + tw - 3, ty + rh / 2 + 1.4, { align: "right" });
      }
      ty += rh;
    }
    box(x, ty, lw, rh);
    box(x + lw, ty, aw, rh);
    doc.setFont("helvetica", "bold");
    ink(INK);
    doc.text(totalLabel, x + 3, ty + rh / 2 + 1.4);
    doc.text(money(total), x + tw - 3, ty + rh / 2 + 1.4, { align: "right" });
    return ty + rh;
  };

  table(L, "Earning", earn, "Gross Income Total", d.grossEarnings);
  const bottom = table(L + tw + gap, "Deductions", ded, "Total Deductions", d.totalDeductions);

  // Net salary box
  const nx = L + tw + gap;
  y = bottom + 3;
  box(nx, y, lw, rh, true);
  box(nx + lw, y, aw, rh, true);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  ink(INK);
  doc.text("Net Salary", nx + 3, y + rh / 2 + 1.4);
  doc.text(money(d.netSalary), nx + tw - 3, y + rh / 2 + 1.4, { align: "right" });

  // Payment details + signatures
  y += rh + 13;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  const name = `${e.firstName} ${e.lastName}`.trim();
  const rowsP: [string, string[]][] = [
    ["Payment Method", [e.bankName ? `${e.bankName} - ${name}` : "Bank Transfer", ...(e.accountNumber ? [`A/c No. ${e.accountNumber}`] : [])]],
  ];
  if (d.paymentDate) rowsP.push(["Payment Date", [d.paymentDate]]);
  rowsP.forEach(([k, lines]) => {
    ink(INK);
    doc.text(k, L, y, { charSpace: 0.3 });
    doc.text(":", L + 54, y);
    lines.forEach((t, j) => doc.text(t, L + 57, y + j * 5.2, { charSpace: 0.3 }));
    y += lines.length * 5.2 + 3;
  });

  y += 6;
  doc.setDrawColor(120, 120, 120);
  doc.setLineWidth(0.3);
  ([["HR Signature", d.hrSignatureDataUrl], ["Employee Signature", d.employeeSignatureDataUrl]] as const).forEach(([k, sig], i) => {
    const sy = y + i * 15;
    ink(INK);
    doc.text(k, L, sy, { charSpace: 0.3 });
    doc.text(":", L + 54, sy);
    if (sig) {
      try {
        const props = doc.getImageProperties(sig);
        const scale = Math.min(32 / props.width, 12 / props.height);
        doc.addImage(sig, "PNG", L + 60, sy - 9, props.width * scale, props.height * scale);
        return;
      } catch {
        // fall through to a blank line
      }
    }
    doc.line(L + 60, sy + 1, L + 110, sy + 1);
  });

  return doc;
}

export function downloadPayslipPDF(data: PayslipPDFData) {
  const doc = generatePayslipPDF(data);
  const monthStr = String(data.month).padStart(2, "0");
  doc.save(`Payslip_${data.employee.employeeCode}_${monthStr}_${data.year}.pdf`);
}
