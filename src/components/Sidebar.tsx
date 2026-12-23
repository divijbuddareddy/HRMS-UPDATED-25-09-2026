'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { can, canCompanyWide } from '@/lib/access-policy';
import { canSearchSkills } from '@/lib/skills';
import {
  LayoutDashboard,
  ShieldCheck,
  Users,
  Clock,
  CalendarCheck,
  Banknote,
  History,
  Building2,
  Sparkles,
  UserPlus2,
  CheckSquare,
  FileSignature,
  Target,
  Receipt,
  Laptop,
  LogOut,
  Crown,
  Layers,
  Key,
  X,
  ClipboardCheck,
  FolderOpen,
  Network,
  MapPin,
  Award,
  ScanFace,
  CalendarDays,
} from 'lucide-react';

interface SidebarProps {
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpenMobile = false,
  onCloseMobile,
}) => {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null);

  // Menu visibility follows the same capability table the API enforces (src/lib/access-policy.ts).
  // Pages that also serve self-service (leave, expenses, payslips, documents, exit ...)
  // stay visible to everyone; admin-only modules are shown only to roles that can use them.
  const isSuperAdmin = !!user?.roles.includes('PLATFORM_SUPER_ADMIN');
  const canManageEmployees = can(user, 'employees:manage');
  const canViewTeam = can(user, 'team:view');
  const canManagePayroll = can(user, 'payroll:manage');
  const canManageAssets = can(user, 'assets:manage');

  type NavItem = { label: string; href: string; icon: any };
  const coreNav: NavItem[] = [
    { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    {
      label: canCompanyWide(user, 'team:view') || canManageEmployees ? 'Employees' : canViewTeam ? 'My Team' : 'My Profile',
      href: '/employees',
      icon: Users,
    },
    { label: 'Org Chart', href: '/org-chart', icon: Network },
    ...(can(user, 'org:manage') ? [{ label: 'Departments', href: '/departments', icon: Building2 }] : []),
    ...(can(user, 'org:manage') ? [{ label: 'Office Locations', href: '/office-locations', icon: MapPin }] : []),
    { label: 'Attendance', href: '/attendance', icon: Clock },
    ...(canManageEmployees ? [{ label: 'Face Attendance', href: '/face-attendance', icon: ScanFace }] : []),
    { label: 'Leave Ledger', href: '/leave', icon: CalendarCheck },
    { label: 'Holidays', href: '/holidays', icon: CalendarDays },
    // Employees see their own payslips on the payroll page (runs are filtered server-side).
    { label: canManagePayroll ? 'Payroll & Tax' : 'My Payslips', href: '/payroll', icon: Banknote },
  ];

  const lifecycleNav: NavItem[] = [
    ...(can(user, 'recruitment:manage') ? [{ label: 'Recruitment (ATS)', href: '/recruitment', icon: UserPlus2 }] : []),
    { label: 'Careers Portal', href: '/careers', icon: Sparkles },
    ...(can(user, 'onboarding:manage') ? [{ label: 'Onboarding', href: '/onboarding', icon: CheckSquare }] : []),
    ...(user?.employee?.id ? [{ label: 'My Onboarding', href: '/my-onboarding', icon: ClipboardCheck }] : []),
    ...(canCompanyWide(user, 'onboarding:manage') || canCompanyWide(user, 'employees:manage')
      ? [{ label: 'Employee Documents', href: '/employee-documents', icon: FolderOpen }]
      : []),
    ...(canSearchSkills(user) ? [{ label: 'Skills Directory', href: '/skills', icon: Award }] : []),
    { label: 'Privacy & Data Protection', href: '/privacy', icon: ShieldCheck },
    { label: 'Documents & E-Sign', href: '/documents', icon: FileSignature },
    { label: 'Performance & OKRs', href: '/performance', icon: Target },
    { label: 'Expenses', href: '/expenses', icon: Receipt },
    ...(canManageAssets ? [{ label: 'Assets', href: '/assets', icon: Laptop }] : []),
    {
      label: can(user, 'exit:process') ? 'Exit & Settlement' : 'Resignation',
      href: '/exit',
      icon: LogOut,
    },
  ];

  const platformNav: NavItem[] = [
    ...(can(user, 'reports:view') ? [{ label: 'Reports & Analytics', href: '/reports', icon: Layers }] : []),
    ...(can(user, 'audit:view') ? [{ label: 'Audit Trail', href: '/audit', icon: History }] : []),
    ...(can(user, 'integrations:manage') ? [{ label: 'AI Configuration', href: '/settings/ai', icon: Key }] : []),
    ...(isSuperAdmin ? [{ label: 'Companies (Super Admin)', href: '/super-admin', icon: Crown }] : []),
  ];
  const navKey = (user?.roles || []).join(',');

  // Proactively prefetch all routes into Next.js cache on mount
  useEffect(() => {
    const allRoutes = [...coreNav, ...lifecycleNav, ...platformNav];
    allRoutes.forEach((item) => {
      try {
        router.prefetch(item.href);
      } catch {
        // ignore
      }
    });
  }, [router, navKey]);

  // Reset navigating state when pathname changes
  useEffect(() => {
    setNavigatingTo(null);
    if (onCloseMobile) {
      onCloseMobile();
    }
  }, [pathname]);

  const handleNavClick = (href: string) => {
    if (pathname !== href) {
      setNavigatingTo(href);
    }
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  const renderNavItem = (item: NavItem) => {
    const isSelected = navigatingTo ? navigatingTo === item.href : pathname === item.href;
    const isPending = navigatingTo === item.href && pathname !== item.href;
    const Icon = item.icon;

    return (
      <Link
        key={item.href}
        href={item.href}
        prefetch={true}
        onMouseEnter={() => {
          try {
            router.prefetch(item.href);
          } catch {}
        }}
        onClick={() => handleNavClick(item.href)}
        className={`flex items-center justify-between px-3 py-2 rounded-lg font-medium transition-all duration-100 active:scale-[0.97] select-none ${
          isSelected
            ? 'bg-emerald-600 text-white shadow-sm font-semibold'
            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Icon className={`h-4 w-4 transition-transform duration-100 ${isSelected ? 'text-white scale-105' : 'text-slate-400'}`} />
          <span>{item.label}</span>
        </div>
        {isPending && (
          <div className="w-3.5 h-3.5 border-2 border-white/80 border-t-transparent rounded-full animate-spin shrink-0" />
        )}
      </Link>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-100">
      {/* Brand Header */}
      <div className="h-16 px-6 flex items-center justify-between border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-emerald-500 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20 font-bold">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="font-semibold text-sm tracking-tight text-white flex items-center gap-1.5">
              AI Automation Labs
            </div>
            <div className="text-[11px] text-emerald-400 font-medium">Enterprise HRMS SaaS</div>
          </div>
        </div>

        {/* Mobile Close Button */}
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="md:hidden p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
            aria-label="Close Navigation"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <div className="flex-1 py-4 px-3 space-y-4 overflow-y-auto text-xs">
        {/* Core HR */}
        <div>
          <div className="px-3 pb-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
            Core HR & Payroll
          </div>
          <div className="space-y-0.5">
            {coreNav.map(renderNavItem)}
          </div>
        </div>

        {/* Full Lifecycle */}
        <div>
          <div className="px-3 pb-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
            Talent & Operations
          </div>
          <div className="space-y-0.5">
            {lifecycleNav.map(renderNavItem)}
          </div>
        </div>

        {/* Governance & SaaS */}
        {platformNav.length > 0 && (
          <div>
            <div className="px-3 pb-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              Governance & Admin
            </div>
            <div className="space-y-0.5">
              {platformNav.map(renderNavItem)}
            </div>
          </div>
        )}
      </div>

      {/* Tenant Indicator Footer */}
      <div className="p-3 border-t border-slate-800 bg-slate-950/40 shrink-0">
        <div className="flex items-center gap-2 text-xs text-slate-400 mb-0.5">
          <Building2 className="h-3.5 w-3.5 text-emerald-400" />
          <span className="truncate font-medium text-slate-200">
            {user?.tenantName || 'AI Automation Labs'}
          </span>
        </div>
        <div className="text-[11px] text-slate-400">
          Tenant: <span className="font-mono text-slate-400">{user?.tenantSlug || 'ai-automation-labs'}</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden md:flex w-64 flex-col h-screen sticky top-0 shrink-0 border-r border-slate-800 z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 md:hidden flex animate-in fade-in duration-200">
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full shadow-2xl z-10 animate-in slide-in-from-left duration-200">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};

export default Sidebar;
