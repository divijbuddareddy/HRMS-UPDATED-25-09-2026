import { jsPDF } from "jspdf";
import { generateBoxedPayslipPDF } from "./payslip-pdf-boxed";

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
    accountHolderName?: string;
    branchName?: string;
    panNumber?: string;
    uanNumber?: string;
    taxRegime?: string;
    location?: string;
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

export function generatePayslipPDF(d: PayslipPDFData): jsPDF {
  return generateBoxedPayslipPDF(d);
}

export function downloadPayslipPDF(data: PayslipPDFData) {
  const doc = generatePayslipPDF(data);
  const monthStr = String(data.month).padStart(2, "0");
  doc.save(`Payslip_${data.employee.employeeCode}_${monthStr}_${data.year}.pdf`);
}
