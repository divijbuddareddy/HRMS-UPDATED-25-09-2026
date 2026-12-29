'use client';

import React, { useState, useEffect } from 'react';
import { DashboardLayout } from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import {
  Users,
  UserPlus,
  Upload,
  Search,
  Building,
  Briefcase,
  Shield,
  Eye,
  CheckCircle,
  AlertCircle,
  X,
  CreditCard,
  FileText,
  Edit,
  Trash2,
  Lock,
  Check,
  LogOut,
  KeyRound,
  Copy,
} from 'lucide-react';

const LOGIN_ROLE_OPTIONS = [
  { value: 'EMPLOYEE', label: 'Employee' },
  { value: 'MANAGER', label: 'Manager' },
  { value: 'HR_EXECUTIVE', label: 'HR Executive' },
  { value: 'HR_ADMIN', label: 'HR Admin' },
  { value: 'FINANCE', label: 'Finance' },
  { value: 'COMPANY_ADMIN', label: 'Company Admin' },
];

const roleLabel = (r?: string) => LOGIN_ROLE_OPTIONS.find((o) => o.value === r)?.label || (r || '').replace(/_/g, ' ');
import { format } from 'date-fns';

export default function EmployeesPage() {
  const { user } = useAuth();
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedDept, setSelectedDept] = useState('ALL');
  const [selectedEmp, setSelectedEmp] = useState<any | null>(null);

  // Admin access check: only admins can create, edit, or delete employee data
  const isAdmin =
    user?.roles.includes('COMPANY_ADMIN') ||
    user?.roles.includes('PLATFORM_SUPER_ADMIN') ||
    user?.roles.includes('HR_ADMIN');

  // Modal states
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [orgData, setOrgData] = useState<any>(null);

  // Add form state
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    workEmail: '',
    mobilePhone: '',
    gender: 'MALE',
    legalEntityId: '',
    branchLocationId: '',
    departmentId: '',
    designationId: '',
    panNumber: '',
    aadhaarNumber: '',
    bankAccountNumber: '',
    bankName: 'HDFC Bank',
  });

  // Edit form state
  const [editFormData, setEditFormData] = useState<any>({
    id: '',
    firstName: '',
    lastName: '',
    mobilePhone: '',
    personalEmail: '',
    departmentId: '',
    designationId: '',
    branchLocationId: '',
    status: 'ACTIVE',
    panNumber: '',
    aadhaarNumber: '',
    bankAccountNumber: '',
    bankName: 'HDFC Bank',
    bankIfsc: '',
  });

  // Import state
  const [csvText, setCsvText] = useState('');
  const [importResult, setImportResult] = useState<any | null>(null);
  const [importing, setImporting] = useState(false);

  // Quick inline creation states for Department, Designation, Branch in Add/Edit modals
  const [empQuickAddType, setEmpQuickAddType] = useState<'NONE' | 'DEPT' | 'DESIG' | 'BRANCH'>('NONE');
  const [newDeptName, setNewDeptName] = useState('');
  const [newDesigTitle, setNewDesigTitle] = useState('');
  const [newBranchCity, setNewBranchCity] = useState('');
  const [newBranchName, setNewBranchName] = useState('');
  const [savingOrgEntity, setSavingOrgEntity] = useState(false);

  // Employee login (portal access) management
  const [createLogin, setCreateLogin] = useState(true);
  const [newLoginRole, setNewLoginRole] = useState('EMPLOYEE');
  const [credentials, setCredentials] = useState<{ name: string; email: string; password: string; note?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [manageRole, setManageRole] = useState('EMPLOYEE');

  // Company (legal entity) setup
  const [companyForm, setCompanyForm] = useState({ name: '', code: '', pan: '', gstin: '', registeredAddress: '' });
  const [savingCompany, setSavingCompany] = useState(false);

  const fetchEmployees = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/employees');
      if (res.ok) {
        const data = await res.json();
        setEmployees(data.employees || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const fetchOrg = async () => {
    try {
      const res = await fetch('/api/organization');
      if (res.ok) {
        const data = await res.json();
        setOrgData(data);
        if (data.legalEntities?.[0] && !formData.legalEntityId) setFormData((f) => ({ ...f, legalEntityId: data.legalEntities[0].id }));
        if (data.branchLocations?.[0] && !formData.branchLocationId) setFormData((f) => ({ ...f, branchLocationId: data.branchLocations[0].id }));
        if (data.departments?.[0] && !formData.departmentId) setFormData((f) => ({ ...f, departmentId: data.departments[0].id }));
        if (data.designations?.[0] && !formData.designationId) setFormData((f) => ({ ...f, designationId: data.designations[0].id }));
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleQuickCreateDept = async (isEdit = false) => {
    if (!newDeptName.trim()) return;
    setSavingOrgEntity(true);
    try {
      const code = newDeptName.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'DEPT';
      const res = await fetch('/api/organization', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'DEPARTMENT',
          data: { name: newDeptName.trim(), code },
        }),
      });
      const created = await res.json();
      if (res.ok) {
        await fetchOrg();
        if (isEdit) {
          setEditFormData((prev: any) => ({ ...prev, departmentId: created.id }));
        } else {
          setFormData((prev) => ({ ...prev, departmentId: created.id }));
        }
        setNewDeptName('');
        setEmpQuickAddType('NONE');
      } else {
        alert(created.error || 'Failed to create department');
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSavingOrgEntity(false);
    }
  };

  const handleQuickCreateDesig = async (isEdit = false) => {
    if (!newDesigTitle.trim()) return;
    setSavingOrgEntity(true);
    try {
      const code = newDesigTitle.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'ROLE';
      const departmentId = isEdit ? editFormData.departmentId : formData.departmentId;
      const res = await fetch('/api/organization', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'DESIGNATION',
          data: { title: newDesigTitle.trim(), code, departmentId: departmentId || null },
        }),
      });
      const created = await res.json();
      if (res.ok) {
        await fetchOrg();
        if (isEdit) {
          setEditFormData((prev: any) => ({ ...prev, designationId: created.id }));
        } else {
          setFormData((prev) => ({ ...prev, designationId: created.id }));
        }
        setNewDesigTitle('');
        setEmpQuickAddType('NONE');
      } else {
        alert(created.error || 'Failed to create designation');
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSavingOrgEntity(false);
    }
  };

  const handleQuickCreateBranch = async (isEdit = false) => {
    if (!newBranchCity.trim()) return;
    setSavingOrgEntity(true);
    try {
      const name = newBranchName.trim() || `${newBranchCity.trim()} Office`;
      const code = newBranchCity.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'LOC';
      const legalEntityId = isEdit ? (editFormData.legalEntityId || orgData?.legalEntities?.[0]?.id) : (formData.legalEntityId || orgData?.legalEntities?.[0]?.id);
      const res = await fetch('/api/organization', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'BRANCH',
          data: {
            name,
            code,
            city: newBranchCity.trim(),
            state: 'KARNATAKA',
            country: 'India',
            legalEntityId,
          },
        }),
      });
      const created = await res.json();
      if (res.ok) {
        await fetchOrg();
        if (isEdit) {
          setEditFormData((prev: any) => ({ ...prev, branchLocationId: created.id }));
        } else {
          setFormData((prev) => ({ ...prev, branchLocationId: created.id }));
        }
        setNewBranchName('');
        setNewBranchCity('');
        setEmpQuickAddType('NONE');
      } else {
        alert(created.error || 'Failed to create branch location');
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSavingOrgEntity(false);
    }
  };

  useEffect(() => {
    fetchEmployees();
    fetchOrg();
  }, []);

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      alert('Forbidden: Only administrators have access to add employees.');
      return;
    }
    try {
      const res = await fetch('/api/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      if (res.ok) {
        const created = await res.json();
        setIsAddOpen(false);
        if (createLogin && created?.id) {
          const loginRes = await fetch(`/api/employees/${created.id}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role: newLoginRole }),
          });
          const loginData = await loginRes.json();
          if (loginRes.ok) {
            setCopied(false);
            setCredentials({
              name: `${created.firstName} ${created.lastName}`,
              email: loginData.login.email,
              password: loginData.tempPassword,
              note: `Role: ${roleLabel(newLoginRole)}`,
            });
          } else {
            alert(`Employee created, but the login could not be created: ${loginData.error || 'unknown error'}`);
          }
        }
        setFormData((f) => ({ ...f, firstName: '', lastName: '', workEmail: '', mobilePhone: '', panNumber: '', aadhaarNumber: '', bankAccountNumber: '' }));
        await fetchEmployees();
      } else {
        const d = await res.json();
        alert(d.error || 'Failed to create employee');
      }
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleCreateLogin = async (emp: any, role: string) => {
    setLoginBusy(true);
    try {
      const res = await fetch(`/api/employees/${emp.id}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const d = await res.json();
      if (!res.ok) {
        alert(d.error || 'Failed to create login');
        return;
      }
      setSelectedEmp(null);
      setCopied(false);
      setCredentials({ name: emp.displayName || `${emp.firstName} ${emp.lastName}`, email: d.login.email, password: d.tempPassword, note: `Role: ${roleLabel(role)}` });
      await fetchEmployees();
    } catch (e: any) {
      alert(e.message);
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLoginAction = async (emp: any, action: 'RESET_PASSWORD' | 'DISABLE' | 'ENABLE' | 'CHANGE_ROLE', role?: string) => {
    const name = emp.displayName || `${emp.firstName} ${emp.lastName}`;
    const prompts: Record<string, string> = {
      RESET_PASSWORD: `Reset the password for ${name}? Their current password will stop working.`,
      DISABLE: `Disable login for ${name}? They will not be able to sign in until enabled again.`,
      ENABLE: `Enable login for ${name}?`,
      CHANGE_ROLE: `Change ${name}'s access role to ${roleLabel(role)}?`,
    };
    if (!confirm(prompts[action])) return;
    setLoginBusy(true);
    try {
      const res = await fetch(`/api/employees/${emp.id}/login`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, role }),
      });
      const d = await res.json();
      if (!res.ok) {
        alert(d.error || 'Action failed');
        return;
      }
      setSelectedEmp(null);
      if (action === 'RESET_PASSWORD' && d.tempPassword) {
        setCopied(false);
        setCredentials({ name, email: emp.workEmail, password: d.tempPassword, note: 'Password reset' });
      }
      await fetchEmployees();
    } catch (e: any) {
      alert(e.message);
    } finally {
      setLoginBusy(false);
    }
  };

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCompany(true);
    try {
      const res = await fetch('/api/organization', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'LEGAL_ENTITY', data: companyForm }),
      });
      const d = await res.json();
      if (!res.ok) {
        alert(d.error || 'Failed to save company details');
        return;
      }
      setFormData((f) => ({ ...f, legalEntityId: d.id }));
      await fetchOrg();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSavingCompany(false);
    }
  };

  const copyCredentials = async () => {
    if (!credentials) return;
    const text = `MeritSpring login\nLink: ${window.location.origin}/login\nCompany ID: ${user?.tenantSlug || ''}\nEmail: ${credentials.email}\nTemporary password: ${credentials.password}\nYou will be asked to set your own password after signing in.`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      alert(text);
    }
  };

  const needsCompanySetup = isAdmin && orgData && (orgData.legalEntities?.length ?? 0) === 0;

  const handleOpenEdit = (emp: any) => {
    if (!isAdmin) {
      alert('Forbidden: Only administrators have access to edit employee records.');
      return;
    }
    setEditFormData({
      id: emp.id,
      firstName: emp.firstName,
      lastName: emp.lastName,
      mobilePhone: emp.mobilePhone || '',
      personalEmail: emp.personalEmail || '',
      departmentId: emp.departmentId,
      designationId: emp.designationId,
      branchLocationId: emp.branchLocationId,
      status: emp.status,
      joiningDate: emp.joiningDate ? String(emp.joiningDate).slice(0, 10) : '',
      reportingManagerId: emp.reportingManagerId || '',
      panNumber: emp.identity?.panNumber || '',
      aadhaarNumber: emp.identity?.aadhaarNumber || '',
      bankAccountNumber: emp.bank?.accountNumber || '',
      bankName: emp.bank?.bankName || 'HDFC Bank',
      bankIfsc: emp.bank?.ifscCode || '',
    });
    setIsEditOpen(true);
  };

  const handleUpdateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      alert('Forbidden: Only administrators have access to edit employee records.');
      return;
    }
    try {
      const res = await fetch(`/api/employees/${editFormData.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editFormData),
      });
      if (res.ok) {
        setIsEditOpen(false);
        setSelectedEmp(null);
        await fetchEmployees();
      } else {
        const d = await res.json();
        alert(d.error || 'Failed to update employee');
      }
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleDeleteEmployee = async (empId: string, empName: string) => {
    if (!isAdmin) {
      alert('Forbidden: Only administrators have access to delete employee records.');
      return;
    }
    if (!confirm(`Are you sure you want to permanently delete ${empName}? This will remove all associated user and employee data.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/employees/${empId}`, {
        method: 'DELETE',
      });
      const d = await res.json();
      if (res.ok) {
        setSelectedEmp(null);
        setIsEditOpen(false);
        await fetchEmployees();
      } else {
        alert(d.error || 'Failed to delete employee');
      }
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleCsvImport = async () => {
    if (!csvText || !isAdmin) return;
    setImporting(true);
    setImportResult(null);
    try {
      const res = await fetch('/api/employees/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvContent: csvText }),
      });
      const data = await res.json();
      setImportResult(data);
      if (res.ok) {
        await fetchEmployees();
      }
    } catch (e: any) {
      setImportResult({ error: e.message });
    } finally {
      setImporting(false);
    }
  };

  const companyCode = orgData?.legalEntities?.[0]?.code || 'COMPANY_CODE';
  const sampleCsvTemplate = `firstName,lastName,workEmail,employeeCode,mobilePhone,gender,joiningDate,legalEntityCode,branch,department,designation,annualCtc,pan,aadhaar,bankAccount,bankName,ifsc
Amit,Kapoor,amit.kapoor@yourcompany.com,,9876543210,Male,2026-01-15,${companyCode},Head Office,Engineering,Software Engineer,1200000,ABCDE1234F,123412341234,50100998811223,HDFC Bank,HDFC0001234
`;

  const downloadTemplate = () => {
    const blob = new Blob([sampleCsvTemplate], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'employee-import-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvFile = (file?: File | null) => {
    if (!file) return;
    if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') {
      setImportResult({ error: 'Please choose a .csv file. In Excel use File > Save As > "CSV UTF-8 (Comma delimited)".' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ''));
      setImportResult(null);
    };
    reader.onerror = () => setImportResult({ error: 'Could not read the file' });
    reader.readAsText(file);
  };

  const filteredEmployees = employees.filter((emp) => {
    const matchesSearch =
      emp.displayName?.toLowerCase().includes(search.toLowerCase()) ||
      emp.employeeCode?.toLowerCase().includes(search.toLowerCase()) ||
      emp.workEmail?.toLowerCase().includes(search.toLowerCase());
    const matchesDept = selectedDept === 'ALL' || emp.departmentId === selectedDept;
    return matchesSearch && matchesDept;
  });

  return (
    <DashboardLayout title="Employee Master & Directory" subtitle="Manage employee profiles, identity, bank, and organizational roles">
      <div className="space-y-6">
        {/* Company setup (required before adding employees) */}
        {needsCompanySetup && (
          <form onSubmit={handleCreateCompany} className="bg-white p-5 rounded-2xl border border-amber-200 shadow-sm space-y-3 text-xs">
            <div>
              <h3 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
                <Building className="h-4 w-4 text-amber-600" />
                Set up your company first
              </h3>
              <p className="text-slate-500 mt-0.5">Employees are attached to a legal company. Enter your company details once to start adding employees.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input required placeholder="Legal company name *" value={companyForm.name} onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })} className="p-2 bg-slate-50 border border-slate-200 rounded-lg" />
              <input required placeholder="Short code * (e.g. AL_IN)" value={companyForm.code} onChange={(e) => setCompanyForm({ ...companyForm, code: e.target.value })} className="p-2 bg-slate-50 border border-slate-200 rounded-lg uppercase" />
              <input placeholder="Company PAN" value={companyForm.pan} onChange={(e) => setCompanyForm({ ...companyForm, pan: e.target.value })} className="p-2 bg-slate-50 border border-slate-200 rounded-lg uppercase" />
              <input placeholder="GSTIN" value={companyForm.gstin} onChange={(e) => setCompanyForm({ ...companyForm, gstin: e.target.value })} className="p-2 bg-slate-50 border border-slate-200 rounded-lg uppercase" />
              <input placeholder="Registered address" value={companyForm.registeredAddress} onChange={(e) => setCompanyForm({ ...companyForm, registeredAddress: e.target.value })} className="p-2 bg-slate-50 border border-slate-200 rounded-lg sm:col-span-2" />
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={savingCompany} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-xl font-medium">
                {savingCompany ? 'Saving…' : 'Save company'}
              </button>
            </div>
          </form>
        )}

        {/* Action Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search name, code, email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <select
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg text-xs py-1.5 px-3 focus:outline-none"
            >
              <option value="ALL">All Departments</option>
              {orgData?.departments?.map((d: any) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          {/* Admin-Only Action Controls */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {isAdmin ? (
              <>
                <button
                  onClick={() => {
                    setCsvText('');
                    setImportResult(null);
                    setIsImportOpen(true);
                  }}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs rounded-xl flex items-center gap-1.5 border border-slate-200 transition-colors"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import CSV
                </button>
                <button
                  onClick={() => setIsAddOpen(true)}
                  disabled={!!needsCompanySetup}
                  title={needsCompanySetup ? 'Set up your company first' : undefined}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-xs rounded-xl flex items-center gap-1.5 shadow-sm shadow-emerald-600/20 transition-colors"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add Employee
                </button>
              </>
            ) : (
              <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                <Lock className="h-3.5 w-3.5 text-slate-400" />
                <span>Read-Only Directory</span>
              </div>
            )}
          </div>
        </div>

        {/* Employees Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase font-semibold">
                <tr>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Department & Role</th>
                  <th className="py-3 px-4">Branch Location</th>
                  <th className="py-3 px-4">Identity (Masked)</th>
                  <th className="py-3 px-4">Status</th>
                  {isAdmin && <th className="py-3 px-4">Login</th>}
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEmployees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-full bg-slate-800 text-white font-bold flex items-center justify-center text-xs">
                          {emp.firstName[0]}
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900">{emp.displayName}</div>
                          <div className="text-[11px] text-slate-400 font-mono">{emp.employeeCode} • {emp.workEmail}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-800">{emp.designation?.title || '—'}</div>
                      <div className="text-[11px] text-slate-500">{emp.department?.name || '—'}</div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">
                      <div>{emp.branchLocation?.name || '—'}</div>
                      <div className="text-[11px] text-slate-400">{emp.branchLocation?.state || ''}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-slate-700 font-mono text-[11px]">
                        PAN: {emp.identity?.panNumber || '—'}
                      </div>
                      <div className="text-slate-500 font-mono text-[11px]">
                        Aadhaar: {emp.identity?.aadhaarNumber || '—'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {emp.status}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="py-3.5 px-4">
                        {!emp.user ? (
                          <span className="text-[11px] text-slate-400">No login</span>
                        ) : emp.user.status !== 'ACTIVE' ? (
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">Disabled</span>
                        ) : (
                          <div>
                            <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
                              {roleLabel(emp.user.userRoles?.[0]?.role?.name)}
                            </span>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {emp.user.mustChangePassword ? 'Awaiting first sign-in' : emp.user.lastLoginAt ? `Last login ${format(new Date(emp.user.lastLoginAt), 'dd MMM yyyy')}` : 'Active'}
                            </div>
                          </div>
                        )}
                      </td>
                    )}
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex justify-end items-center gap-1.5">
                        <button
                          onClick={() => {
                            setManageRole(emp.user?.userRoles?.[0]?.role?.name || 'EMPLOYEE');
                            setSelectedEmp(emp);
                          }}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 rounded-lg text-slate-700 font-medium transition-colors border border-slate-200"
                        >
                          View
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              onClick={() => handleOpenEdit(emp)}
                              className="p-1.5 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 rounded-lg text-slate-600 transition-colors border border-slate-200"
                              title="Edit Employee"
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteEmployee(emp.id, `${emp.firstName} ${emp.lastName}`)}
                              className="p-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 rounded-lg text-slate-600 transition-colors border border-slate-200"
                              title="Delete Employee"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* View Profile Drawer / Modal */}
        {selectedEmp && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center text-sm">
                    {selectedEmp.firstName[0]}
                  </div>
                  <div>
                    <h3 className="font-semibold text-slate-900 text-base">{selectedEmp.displayName}</h3>
                    <p className="text-xs text-slate-500 font-mono">{selectedEmp.employeeCode} • {selectedEmp.workEmail}</p>
                  </div>
                </div>
                <button onClick={() => setSelectedEmp(null)} className="p-1 hover:bg-slate-100 rounded-lg text-slate-400">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <div>
                    <span className="text-slate-500 block">Department</span>
                    <span className="font-semibold text-slate-900">{selectedEmp.department?.name}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Designation</span>
                    <span className="font-semibold text-slate-900">{selectedEmp.designation?.title}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Branch & State</span>
                    <span className="font-semibold text-slate-900">{selectedEmp.branchLocation?.name} ({selectedEmp.branchLocation?.state})</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Reporting Manager</span>
                    <span className="font-semibold text-slate-900">{selectedEmp.reportingManager?.firstName ? `${selectedEmp.reportingManager.firstName} ${selectedEmp.reportingManager.lastName}` : 'Direct to CEO'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Joining Date</span>
                    <span className="font-semibold text-slate-900">{selectedEmp.joiningDate ? format(new Date(selectedEmp.joiningDate), 'dd MMM yyyy') : '—'}</span>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-2">
                  <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5 text-emerald-600" />
                    Identity & Compliance (RBAC Protected)
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div>PAN: <span className="font-mono font-medium">{selectedEmp.identity?.panNumber || '—'}</span></div>
                    <div>Aadhaar: <span className="font-mono font-medium">{selectedEmp.identity?.aadhaarNumber || '—'}</span></div>
                    <div>UAN: <span className="font-mono font-medium">{selectedEmp.identity?.uanNumber || '—'}</span></div>
                    <div>Bank Acc: <span className="font-mono font-medium">{selectedEmp.bank?.accountNumber || '—'}</span></div>
                  </div>
                </div>

                {isAdmin && (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-2">
                    <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
                      Login Access
                    </div>
                    {!selectedEmp.user ? (
                      <div className="space-y-2">
                        <p className="text-[11px] text-slate-500">
                          This employee cannot sign in yet. Create a login to generate a temporary password for <span className="font-mono">{selectedEmp.workEmail}</span>.
                        </p>
                        <div className="flex items-center gap-2">
                          <select value={manageRole} onChange={(e) => setManageRole(e.target.value)} className="p-1.5 bg-white border border-slate-200 rounded-lg text-xs">
                            {LOGIN_ROLE_OPTIONS.map((o) => (
                              <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                          </select>
                          <button
                            disabled={loginBusy}
                            onClick={() => handleCreateLogin(selectedEmp, manageRole)}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg text-xs font-medium flex items-center gap-1"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Create login
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="text-[11px] text-slate-600">
                          Status:{' '}
                          <span className={`font-semibold ${selectedEmp.user.status === 'ACTIVE' ? 'text-emerald-700' : 'text-rose-700'}`}>
                            {selectedEmp.user.status === 'ACTIVE' ? 'Active' : 'Disabled'}
                          </span>
                          {selectedEmp.user.mustChangePassword && ' • awaiting first sign-in'}
                          {selectedEmp.user.lastLoginAt && ` • last login ${format(new Date(selectedEmp.user.lastLoginAt), 'dd MMM yyyy, HH:mm')}`}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={manageRole}
                            onChange={(e) => setManageRole(e.target.value)}
                            className="p-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                          >
                            {LOGIN_ROLE_OPTIONS.map((o) => (
                              <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                          </select>
                          <button
                            disabled={loginBusy || manageRole === selectedEmp.user.userRoles?.[0]?.role?.name}
                            onClick={() => handleLoginAction(selectedEmp, 'CHANGE_ROLE', manageRole)}
                            className="px-2.5 py-1.5 bg-white hover:bg-slate-100 disabled:opacity-50 border border-slate-200 rounded-lg text-xs font-medium"
                          >
                            Change role
                          </button>
                          <button
                            disabled={loginBusy}
                            onClick={() => handleLoginAction(selectedEmp, 'RESET_PASSWORD')}
                            className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-medium"
                          >
                            Reset password
                          </button>
                          {selectedEmp.user.status === 'ACTIVE' ? (
                            <button
                              disabled={loginBusy}
                              onClick={() => handleLoginAction(selectedEmp, 'DISABLE')}
                              className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-medium"
                            >
                              Disable login
                            </button>
                          ) : (
                            <button
                              disabled={loginBusy}
                              onClick={() => handleLoginAction(selectedEmp, 'ENABLE')}
                              className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-medium"
                            >
                              Enable login
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-2 flex justify-between items-center border-t border-slate-100">
                <div>
                  {isAdmin && (
                    <button
                      onClick={() => {
                        const empToDelete = selectedEmp;
                        handleDeleteEmployee(empToDelete.id, `${empToDelete.firstName} ${empToDelete.lastName}`);
                      }}
                      className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-medium border border-rose-200 flex items-center gap-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  )}
                </div>

                <div className="flex gap-2">
                  {isAdmin && (
                    <>
                      <button
                        onClick={() => {
                          if (confirm(`Initiate separation/exit pipeline for ${selectedEmp.displayName}?`)) {
                            window.location.href = `/exit`;
                          }
                        }}
                        className="px-3.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-xl text-xs font-semibold flex items-center gap-1 border border-amber-200 transition-colors"
                        title="Add employee to Separation & Exit pipeline"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Initiate Exit
                      </button>
                      <button
                        onClick={() => {
                          const empToEdit = selectedEmp;
                          setSelectedEmp(null);
                          handleOpenEdit(empToEdit);
                        }}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-medium flex items-center gap-1"
                      >
                        <Edit className="h-3.5 w-3.5" />
                        Edit Profile
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => setSelectedEmp(null)}
                    className="px-4 py-1.5 bg-slate-800 text-white rounded-xl text-xs font-medium"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Edit Employee Modal (Admin Only) */}
        {isEditOpen && isAdmin && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 my-8">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3 mb-4">
                <h3 className="font-semibold text-slate-900 text-base flex items-center gap-2">
                  <Edit className="h-5 w-5 text-emerald-600" />
                  Edit Employee Record (Admin)
                </h3>
                <button onClick={() => setIsEditOpen(false)} className="p-1 hover:bg-slate-100 rounded-lg text-slate-400">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleUpdateEmployee} className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-medium text-slate-700 block mb-1">First Name *</label>
                    <input
                      type="text"
                      required
                      value={editFormData.firstName}
                      onChange={(e) => setEditFormData({ ...editFormData, firstName: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="font-medium text-slate-700 block mb-1">Last Name *</label>
                    <input
                      type="text"
                      required
                      value={editFormData.lastName}
                      onChange={(e) => setEditFormData({ ...editFormData, lastName: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-medium text-slate-700 block mb-1">Personal Email</label>
                    <input
                      type="email"
                      value={editFormData.personalEmail}
                      onChange={(e) => setEditFormData({ ...editFormData, personalEmail: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="font-medium text-slate-700 block mb-1">Mobile Phone</label>
                    <input
                      type="text"
                      value={editFormData.mobilePhone}
                      onChange={(e) => setEditFormData({ ...editFormData, mobilePhone: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {/* Department */}
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="font-medium text-slate-700">Department</label>
                      <button
                        type="button"
                        onClick={() => {
                          setEmpQuickAddType(empQuickAddType === 'DEPT' ? 'NONE' : 'DEPT');
                          setNewDeptName('');
                        }}
                        className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 hover:underline"
                      >
                        {empQuickAddType === 'DEPT' ? 'Cancel' : '+ Add New'}
                      </button>
                    </div>
                    {empQuickAddType === 'DEPT' ? (
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="New department name"
                          value={newDeptName}
                          onChange={(e) => setNewDeptName(e.target.value)}
                          className="flex-1 p-2 bg-slate-50 border border-emerald-400 rounded-lg text-xs"
                          autoFocus
                        />
                        <button
                          type="button"
                          disabled={savingOrgEntity || !newDeptName.trim()}
                          onClick={() => handleQuickCreateDept(true)}
                          className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg font-bold text-xs"
                        >
                          {savingOrgEntity ? '...' : 'Save'}
                        </button>
                      </div>
                    ) : (
                      <select
                        value={editFormData.departmentId}
                        onChange={(e) => {
                          if (e.target.value === '__NEW_DEPT__') {
                            setEmpQuickAddType('DEPT');
                          } else {
                            setEditFormData({ ...editFormData, departmentId: e.target.value });
                          }
                        }}
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      >
                        {orgData?.departments?.map((d: any) => (
                          <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                        <option value="__NEW_DEPT__" className="text-emerald-600 font-semibold">+ Add New Department...</option>
                      </select>
                    )}
                  </div>

                  {/* Designation */}
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="font-medium text-slate-700">Designation</label>
                      <button
                        type="button"
                        onClick={() => {
                          setEmpQuickAddType(empQuickAddType === 'DESIG' ? 'NONE' : 'DESIG');
                          setNewDesigTitle('');
                        }}
                        className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 hover:underline"
                      >
                        {empQuickAddType === 'DESIG' ? 'Cancel' : '+ Add New'}
                      </button>
                    </div>
                    {empQuickAddType === 'DESIG' ? (
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="New designation title"
                          value={newDesigTitle}
                          onChange={(e) => setNewDesigTitle(e.target.value)}
                          className="flex-1 p-2 bg-slate-50 border border-emerald-400 rounded-lg text-xs"
                          autoFocus
                        />
                        <button
                          type="button"
                          disabled={savingOrgEntity || !newDesigTitle.trim()}
                          onClick={() => handleQuickCreateDesig(true)}
                          className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg font-bold text-xs"
                        >
                          {savingOrgEntity ? '...' : 'Save'}
                        </button>
                      </div>
                    ) : (
                      <select
                        value={editFormData.designationId}
                        onChange={(e) => {
                          if (e.target.value === '__NEW_DESIG__') {
                            setEmpQuickAddType('DESIG');
                          } else {
                            setEditFormData({ ...editFormData, designationId: e.target.value });
                          }
                        }}
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      >
                        {orgData?.designations?.map((d: any) => (
                          <option key={d.id} value={d.id}>{d.title}</option>
                        ))}
                        <option value="__NEW_DESIG__" className="text-emerald-600 font-semibold">+ Add New Designation...</option>
                      </select>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {/* Branch Location */}
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="font-medium text-slate-700">Branch Location</label>
                      <button
                        type="button"
                        onClick={() => {
                          setEmpQuickAddType(empQuickAddType === 'BRANCH' ? 'NONE' : 'BRANCH');
                          setNewBranchCity('');
                          setNewBranchName('');
                        }}
                        className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 hover:underline"
                      >
                        {empQuickAddType === 'BRANCH' ? 'Cancel' : '+ Add New'}
                      </button>
                    </div>
                    {empQuickAddType === 'BRANCH' ? (
                      <div className="space-y-1.5 p-2 bg-slate-50 border border-emerald-400 rounded-lg">
                        <input
                          type="text"
                          placeholder="City (e.g. Pune, Chennai)"
                          value={newBranchCity}
                          onChange={(e) => setNewBranchCity(e.target.value)}
                          className="w-full p-1.5 bg-white border border-slate-200 rounded text-xs"
                          autoFocus
                        />
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            placeholder="Branch Name (Optional)"
                            value={newBranchName}
                            onChange={(e) => setNewBranchName(e.target.value)}
                            className="flex-1 p-1.5 bg-white border border-slate-200 rounded text-xs"
                          />
                          <button
                            type="button"
                            disabled={savingOrgEntity || !newBranchCity.trim()}
                            onClick={() => handleQuickCreateBranch(true)}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded font-bold text-xs"
                          >
                            {savingOrgEntity ? '...' : 'Save'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <select
                        value={editFormData.branchLocationId}
                        onChange={(e) => {
                          if (e.target.value === '__NEW_BRANCH__') {
                            setEmpQuickAddType('BRANCH');
                          } else {
                            setEditFormData({ ...editFormData, branchLocationId: e.target.value });
                          }
                        }}
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      >
                        {orgData?.branchLocations?.map((b: any) => (
                          <option key={b.id} value={b.id}>{b.name} ({b.state})</option>
                        ))}
                        <option value="__NEW_BRANCH__" className="text-emerald-600 font-semibold">+ Add New Branch Location...</option>
                      </select>
                    )}
                  </div>
                  <div>
                    <label className="font-medium text-slate-700 block mb-1">Status</label>
                    <select
                      value={editFormData.status}
                      onChange={(e) => setEditFormData({ ...editFormData, status: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="PROBATION">PROBATION</option>
                      <option value="CONFIRMED">CONFIRMED</option>
                      <option value="NOTICE">NOTICE</option>
                      <option value="EXITED">EXITED</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-medium text-slate-700 block mb-1">Joining Date</label>
                    <input
                      type="date"
                      value={editFormData.joiningDate || ''}
                      onChange={(e) => setEditFormData({ ...editFormData, joiningDate: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-medium text-slate-700 block mb-1">Reporting Manager</label>
                    <select
                      value={editFormData.reportingManagerId || ''}
                      onChange={(e) => setEditFormData({ ...editFormData, reportingManagerId: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                    >
                      <option value="">— None (top of the organization chart) —</option>
                      {employees
                        .filter((m) => m.id !== editFormData.id && m.status !== 'EXITED')
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.firstName} {m.lastName} ({m.employeeCode}){m.designation?.title ? ` · ${m.designation.title}` : ''}
                          </option>
                        ))}
                    </select>
                    <p className="text-[10px] text-slate-400 mt-1">
                      Used for the organization chart and for manager approvals (leave, attendance, goals).
                    </p>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <span className="font-semibold text-slate-700 block">Identity & Banking (Admin Override)</span>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="PAN Number"
                      value={editFormData.panNumber}
                      onChange={(e) => setEditFormData({ ...editFormData, panNumber: e.target.value })}
                      className="p-2 bg-white border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Aadhaar Number"
                      value={editFormData.aadhaarNumber}
                      onChange={(e) => setEditFormData({ ...editFormData, aadhaarNumber: e.target.value })}
                      className="p-2 bg-white border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Bank Account Number"
                      value={editFormData.bankAccountNumber}
                      onChange={(e) => setEditFormData({ ...editFormData, bankAccountNumber: e.target.value })}
                      className="p-2 bg-white border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Bank Name"
                      value={editFormData.bankName}
                      onChange={(e) => setEditFormData({ ...editFormData, bankName: e.target.value })}
                      className="p-2 bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => setIsEditOpen(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-medium shadow-sm shadow-emerald-600/20"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Add Employee Modal */}
        {isAddOpen && isAdmin && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 my-8">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3 mb-4">
                <h3 className="font-semibold text-slate-900 text-base flex items-center gap-2">
                  <UserPlus className="h-5 w-5 text-emerald-600" />
                  Add New Employee
                </h3>
                <button onClick={() => setIsAddOpen(false)} className="p-1 hover:bg-slate-100 rounded-lg text-slate-400">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleCreateEmployee} className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-medium text-slate-700 block mb-1">First Name *</label>
                    <input
                      type="text"
                      required
                      value={formData.firstName}
                      onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                      placeholder="e.g. Rahul"
                    />
                  </div>
                  <div>
                    <label className="font-medium text-slate-700 block mb-1">Last Name *</label>
                    <input
                      type="text"
                      required
                      value={formData.lastName}
                      onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                      placeholder="e.g. Verma"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-medium text-slate-700 block mb-1">Work Email *</label>
                    <input
                      type="email"
                      required
                      value={formData.workEmail}
                      onChange={(e) => setFormData({ ...formData, workEmail: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                      placeholder="rahul.verma@aiautomationlabs.com"
                    />
                  </div>
                  <div>
                    <label className="font-medium text-slate-700 block mb-1">Mobile Phone</label>
                    <input
                      type="text"
                      value={formData.mobilePhone}
                      onChange={(e) => setFormData({ ...formData, mobilePhone: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                      placeholder="+91 9876543210"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {/* Department */}
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="font-medium text-slate-700">Department *</label>
                      <button
                        type="button"
                        onClick={() => {
                          setEmpQuickAddType(empQuickAddType === 'DEPT' ? 'NONE' : 'DEPT');
                          setNewDeptName('');
                        }}
                        className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 hover:underline"
                      >
                        {empQuickAddType === 'DEPT' ? 'Cancel' : '+ Add New'}
                      </button>
                    </div>
                    {empQuickAddType === 'DEPT' ? (
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="New department name"
                          value={newDeptName}
                          onChange={(e) => setNewDeptName(e.target.value)}
                          className="flex-1 p-2 bg-slate-50 border border-emerald-400 rounded-lg text-xs"
                          autoFocus
                        />
                        <button
                          type="button"
                          disabled={savingOrgEntity || !newDeptName.trim()}
                          onClick={() => handleQuickCreateDept(false)}
                          className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg font-bold text-xs"
                        >
                          {savingOrgEntity ? '...' : 'Save'}
                        </button>
                      </div>
                    ) : (
                      <select
                        value={formData.departmentId}
                        onChange={(e) => {
                          if (e.target.value === '__NEW_DEPT__') {
                            setEmpQuickAddType('DEPT');
                          } else {
                            setFormData({ ...formData, departmentId: e.target.value });
                          }
                        }}
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      >
                        {orgData?.departments?.map((d: any) => (
                          <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                        <option value="__NEW_DEPT__" className="text-emerald-600 font-semibold">+ Add New Department...</option>
                      </select>
                    )}
                  </div>

                  {/* Designation */}
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="font-medium text-slate-700">Designation *</label>
                      <button
                        type="button"
                        onClick={() => {
                          setEmpQuickAddType(empQuickAddType === 'DESIG' ? 'NONE' : 'DESIG');
                          setNewDesigTitle('');
                        }}
                        className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 hover:underline"
                      >
                        {empQuickAddType === 'DESIG' ? 'Cancel' : '+ Add New'}
                      </button>
                    </div>
                    {empQuickAddType === 'DESIG' ? (
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="New designation title"
                          value={newDesigTitle}
                          onChange={(e) => setNewDesigTitle(e.target.value)}
                          className="flex-1 p-2 bg-slate-50 border border-emerald-400 rounded-lg text-xs"
                          autoFocus
                        />
                        <button
                          type="button"
                          disabled={savingOrgEntity || !newDesigTitle.trim()}
                          onClick={() => handleQuickCreateDesig(false)}
                          className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg font-bold text-xs"
                        >
                          {savingOrgEntity ? '...' : 'Save'}
                        </button>
                      </div>
                    ) : (
                      <select
                        value={formData.designationId}
                        onChange={(e) => {
                          if (e.target.value === '__NEW_DESIG__') {
                            setEmpQuickAddType('DESIG');
                          } else {
                            setFormData({ ...formData, designationId: e.target.value });
                          }
                        }}
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      >
                        {orgData?.designations?.map((d: any) => (
                          <option key={d.id} value={d.id}>{d.title}</option>
                        ))}
                        <option value="__NEW_DESIG__" className="text-emerald-600 font-semibold">+ Add New Designation...</option>
                      </select>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {/* Branch Location */}
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="font-medium text-slate-700">Branch Location *</label>
                      <button
                        type="button"
                        onClick={() => {
                          setEmpQuickAddType(empQuickAddType === 'BRANCH' ? 'NONE' : 'BRANCH');
                          setNewBranchCity('');
                          setNewBranchName('');
                        }}
                        className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 hover:underline"
                      >
                        {empQuickAddType === 'BRANCH' ? 'Cancel' : '+ Add New'}
                      </button>
                    </div>
                    {empQuickAddType === 'BRANCH' ? (
                      <div className="space-y-1.5 p-2 bg-slate-50 border border-emerald-400 rounded-lg">
                        <input
                          type="text"
                          placeholder="City (e.g. Pune, Chennai)"
                          value={newBranchCity}
                          onChange={(e) => setNewBranchCity(e.target.value)}
                          className="w-full p-1.5 bg-white border border-slate-200 rounded text-xs"
                          autoFocus
                        />
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            placeholder="Branch Name (Optional)"
                            value={newBranchName}
                            onChange={(e) => setNewBranchName(e.target.value)}
                            className="flex-1 p-1.5 bg-white border border-slate-200 rounded text-xs"
                          />
                          <button
                            type="button"
                            disabled={savingOrgEntity || !newBranchCity.trim()}
                            onClick={() => handleQuickCreateBranch(false)}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded font-bold text-xs"
                          >
                            {savingOrgEntity ? '...' : 'Save'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <select
                        value={formData.branchLocationId}
                        onChange={(e) => {
                          if (e.target.value === '__NEW_BRANCH__') {
                            setEmpQuickAddType('BRANCH');
                          } else {
                            setFormData({ ...formData, branchLocationId: e.target.value });
                          }
                        }}
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      >
                        {orgData?.branchLocations?.map((b: any) => (
                          <option key={b.id} value={b.id}>{b.name} ({b.state})</option>
                        ))}
                        <option value="__NEW_BRANCH__" className="text-emerald-600 font-semibold">+ Add New Branch Location...</option>
                      </select>
                    )}
                  </div>

                  {/* Legal Entity */}
                  <div>
                    <label className="font-medium text-slate-700 block mb-1">Legal Entity *</label>
                    <select
                      value={formData.legalEntityId}
                      onChange={(e) => setFormData({ ...formData, legalEntityId: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                    >
                      {orgData?.legalEntities?.map((l: any) => (
                        <option key={l.id} value={l.id}>{l.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <span className="font-semibold text-slate-700 block">Identity & Banking</span>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="PAN Number (e.g. ABCDE1234F)"
                      value={formData.panNumber}
                      onChange={(e) => setFormData({ ...formData, panNumber: e.target.value })}
                      className="p-2 bg-white border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Aadhaar Number (e.g. 9876 5432 1098)"
                      value={formData.aadhaarNumber}
                      onChange={(e) => setFormData({ ...formData, aadhaarNumber: e.target.value })}
                      className="p-2 bg-white border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Bank Account Number"
                      value={formData.bankAccountNumber}
                      onChange={(e) => setFormData({ ...formData, bankAccountNumber: e.target.value })}
                      className="p-2 bg-white border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Bank Name"
                      value={formData.bankName}
                      onChange={(e) => setFormData({ ...formData, bankName: e.target.value })}
                      className="p-2 bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div className="p-3 bg-emerald-50/60 rounded-xl border border-emerald-200 space-y-2">
                  <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                    <input type="checkbox" checked={createLogin} onChange={(e) => setCreateLogin(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
                    <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
                    Create login for this employee
                  </label>
                  {createLogin && (
                    <div className="flex items-center gap-2 pl-6">
                      <span className="text-slate-600">Access role:</span>
                      <select value={newLoginRole} onChange={(e) => setNewLoginRole(e.target.value)} className="p-1.5 bg-white border border-slate-200 rounded-lg text-xs">
                        {LOGIN_ROLE_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                      <span className="text-[11px] text-slate-500">A temporary password will be shown once.</span>
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => setIsAddOpen(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-medium shadow-sm shadow-emerald-600/20"
                  >
                    Create Employee
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* One-time login credentials */}
        {credentials && (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 text-xs">
              <div className="flex items-center gap-2">
                <div className="h-9 w-9 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <CheckCircle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 text-base">Login ready for {credentials.name}</h3>
                  {credentials.note && <p className="text-slate-500">{credentials.note}</p>}
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 font-mono text-[12px]">
                <div><span className="text-slate-500">Link:</span> {typeof window !== 'undefined' ? `${window.location.origin}/login` : '/login'}</div>
                <div><span className="text-slate-500">Company ID:</span> {user?.tenantSlug}</div>
                <div><span className="text-slate-500">Email:</span> {credentials.email}</div>
                <div><span className="text-slate-500">Temporary password:</span> <span className="font-bold text-slate-900">{credentials.password}</span></div>
              </div>

              <div className="flex items-start gap-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-800">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>This password is shown only once. Share it privately with the employee. They will be asked to set their own password at first sign-in.</span>
              </div>

              <div className="flex justify-end gap-2">
                <button onClick={copyCredentials} className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-medium flex items-center gap-1.5 border border-slate-200">
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy details'}
                </button>
                <button onClick={() => setCredentials(null)} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-medium">
                  Done
                </button>
              </div>
            </div>
          </div>
        )}

        {/* CSV Import Modal */}
        {isImportOpen && isAdmin && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <h3 className="font-semibold text-slate-900 text-base flex items-center gap-2">
                  <Upload className="h-5 w-5 text-emerald-600" />
                  Bulk Employee Import (CSV)
                </h3>
                <button onClick={() => setIsImportOpen(false)} className="p-1 hover:bg-slate-100 rounded-lg text-slate-400">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="text-xs text-slate-500 space-y-1.5">
                <p>
                  Upload a CSV file (in Excel: <em>Save As &rarr; CSV UTF-8</em>) or paste CSV text below. Required columns:{' '}
                  <code>firstName, lastName, workEmail</code>. Optional: <code>employeeCode, mobilePhone, gender, joiningDate (YYYY-MM-DD or DD/MM/YYYY), dob, legalEntityCode, branch, department, designation, annualCtc, pan, aadhaar, uan, bankAccount, bankName, ifsc</code>.
                </p>
                <p>Branches, departments and designations that don&apos;t exist yet are created automatically from the names in your file.</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-medium cursor-pointer flex items-center gap-1.5">
                  <Upload className="h-3.5 w-3.5" />
                  Choose CSV file
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      handleCsvFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                <button type="button" onClick={downloadTemplate} className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-medium flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5" />
                  Download template
                </button>
                <button type="button" onClick={() => setCsvText(sampleCsvTemplate)} className="px-3 py-2 text-slate-500 hover:text-slate-700 text-xs underline">
                  Insert sample row
                </button>
              </div>

              <textarea
                rows={8}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full p-3 font-mono text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="firstName,lastName,workEmail,department,designation&#10;Amit,Kapoor,amit@yourcompany.com,Engineering,Software Engineer"
              />

              {importResult && (
                <div className={`p-3 rounded-xl text-xs ${importResult.failedCount > 0 ? 'bg-amber-50 border border-amber-200 text-amber-900' : 'bg-emerald-50 border border-emerald-200 text-emerald-900'}`}>
                  <div className="font-semibold mb-1 flex items-center gap-1.5">
                    {importResult.success ? (
                      <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                    )}
                    <span>
                      {importResult.success
                        ? `Imported ${importResult.importedCount} of ${importResult.totalProcessed} employees.`
                        : `Error: ${importResult.error}`}
                    </span>
                  </div>
                  {importResult.success && (importResult.created?.branches?.length > 0 || importResult.created?.departments?.length > 0 || importResult.created?.designations?.length > 0) && (
                    <div className="mt-1 text-slate-600 space-y-0.5">
                      {importResult.created.branches?.length > 0 && <div>New branches: {importResult.created.branches.join(', ')}</div>}
                      {importResult.created.departments?.length > 0 && <div>New departments: {importResult.created.departments.join(', ')}</div>}
                      {importResult.created.designations?.length > 0 && <div>New designations: {importResult.created.designations.join(', ')}</div>}
                    </div>
                  )}
                  {importResult.failedCount > 0 && (
                    <div className="space-y-1 mt-2 text-rose-700 max-h-40 overflow-y-auto">
                      <div>Failed rows ({importResult.failedCount}):</div>
                      {importResult.errors?.map((err: any, idx: number) => (
                        <div key={idx}>• Row {err.row}: {err.message}{err.email ? ` (${err.email})` : ''}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setIsImportOpen(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl text-xs font-medium"
                >
                  Close
                </button>
                <button
                  disabled={importing || !csvText}
                  onClick={handleCsvImport}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-medium shadow-sm shadow-emerald-600/20 flex items-center gap-1.5"
                >
                  {importing ? 'Importing...' : 'Start Import'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
