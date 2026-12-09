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
  let tx = L;
  if (d.logoDataUrl) {
    doc.addImage(d.logoDataUrl, d.logoDataUrl.startsWith("data:image/png") ? "PNG" : "JPEG", L, 13, 18, 22);
    tx = L + 24;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  ink(INK);
  spaced((d.companyName || "").toUpperCase(), tx, 25, 0.9);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const dot = (x: number, y: number) => {
    fill(GRID);
    doc.circle(x, y - 1, 1.1, "F");
  };
  const leftC = [d.companyAddress, d.companyPhone].filter(Boolean) as string[];
  const rightC = [d.companyEmail, d.companyWebsite].filter(Boolean) as string[];
  leftC.forEach((t, i) => { dot(tx + 1, 32 + i * 4.8); ink(INK); doc.text(t, tx + 4, 32 + i * 4.8); });
  rightC.forEach((t, i) => { dot(tx + 74, 32 + i * 4.8); ink(INK); doc.text(t, tx + 77, 32 + i * 4.8); });

  doc.setDrawColor(INK[0], INK[1], INK[2]);
  doc.setLineWidth(1);
  doc.line(tx, 43, R - 8, 43);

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
  y += details.length * 5.4 + 3;

  // Tables
  const gap = 2;
  const tw = (R - L - gap) / 2;
  const aw = 29;
  const lw = tw - aw;
  const earn = Object.entries(d.earningsBreakdown || {});
  const ded = Object.entries(d.deductionsBreakdown || {});
  const rows = Math.max(earn.length, ded.length, 6);
  const rh = rows > 8 ? 8 : 11;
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
  ["HR Signature", "Employee Signature"].forEach((k, i) => {
    const sy = y + i * 15;
    ink(INK);
    doc.text(k, L, sy, { charSpace: 0.3 });
    doc.text(":", L + 54, sy);
    doc.line(L + 60, sy + 1, L + 110, sy + 1);
  });

  return doc;
}

export function downloadPayslipPDF(data: PayslipPDFData) {
  const doc = generatePayslipPDF(data);
  const monthStr = String(data.month).padStart(2, "0");
  doc.save(`Payslip_${data.employee.employeeCode}_${monthStr}_${data.year}.pdf`);
}
