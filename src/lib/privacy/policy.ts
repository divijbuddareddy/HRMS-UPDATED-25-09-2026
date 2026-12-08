import { canCompanyWide, isOwner } from '../access-policy';
import type { PolicyUser } from '../access-policy';

export const REQUEST_TYPES = ['ACCESS', 'CORRECTION', 'ERASURE', 'WITHDRAW_CONSENT', 'COMPLAINT'] as const;
export const REQUEST_STATUSES = ['OPEN', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'] as const;
export const LEGAL_BASES = ['CONSENT', 'EMPLOYMENT', 'LEGAL_OBLIGATION', 'LEGITIMATE_USE'] as const;
export const INCIDENT_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const INCIDENT_STATUSES = ['DETECTED', 'ASSESSING', 'CONTAINED', 'NOTIFIED', 'CLOSED'] as const;
export const RETENTION_TRIGGERS = ['EXIT_DATE', 'CREATION_DATE', 'END_OF_FINANCIAL_YEAR'] as const;
export const RETENTION_ACTIONS = ['ANONYMISE', 'DELETE', 'ARCHIVE'] as const;

/** Days an organisation has to answer a data request (internal service target). */
export const REQUEST_SLA_DAYS = 30;

/** Privacy administration: HR Admin / HR Executive / company owner. */
export function canManagePrivacy(user: PolicyUser | null | undefined): boolean {
  return isOwner(user) || canCompanyWide(user, 'employees:manage');
}

export function oneOf<T extends readonly string[]>(list: T, v: unknown): v is T[number] {
  return typeof v === 'string' && (list as readonly string[]).includes(v);
}

export function text(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

/** Default notice text used the first time a company opens the Privacy module. */
export const DEFAULT_NOTICE_TITLE = 'Employee Data Collection Notice';
export const DEFAULT_NOTICE_BODY = `What we collect
Identity and contact details (name, date of birth, gender, personal email, mobile number, address), government IDs you provide (Aadhaar, PAN, UAN, passport), bank account details for salary, employment, attendance, leave and payroll records, documents you upload, performance and skills information, and your location when you mark attendance from a device.

Why we collect it
To manage your employment: payroll and statutory deductions, attendance and leave, onboarding and documents, performance, and legal and tax compliance. We use your data only for these purposes.

Who can see it
Access is limited by role. HR can see employee records; your manager sees your team information such as attendance and leave; finance sees payroll; you see your own records. Bank and identity details are restricted to authorised users, and access is logged.

How long we keep it
We keep data only as long as needed for the purposes above and as the law requires. See your company's retention schedule for details.

Your rights
You can request access to your data, ask for corrections, ask for erasure where applicable, withdraw consent where consent is the basis, and raise a privacy complaint. Use the Privacy page in this application and your request will be tracked until it is resolved.`;
