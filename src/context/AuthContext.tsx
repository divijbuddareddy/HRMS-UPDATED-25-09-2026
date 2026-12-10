'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';

export interface UserSession {
  id: string;
  email: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  roles: string[];
  activeRole: string;
  mustChangePassword?: boolean;
  permissions: {
    permissionKey: string;
    dataScope: string;
    isSensitive: boolean;
  }[];
  employee?: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    displayName: string;
    department?: { name: string };
    designation?: { title: string };
  } | null;
}

interface AuthContextType {
  user: UserSession | null;
  loading: boolean;
  login: (identifier: string, password: string, tenantSlug?: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  switchRole: (role: string) => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  login: async () => ({ success: false }),
  logout: async () => {},
  switchRole: () => {},
  refreshUser: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserSession | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  const fetchSession = async () => {
    try {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        // Open on the most senior role the user holds (e.g. a reporting manager lands on the manager view)
        const PRIORITY = ['PLATFORM_SUPER_ADMIN', 'COMPANY_ADMIN', 'HR_ADMIN', 'HR_EXECUTIVE', 'FINANCE', 'MANAGER', 'EMPLOYEE'];
        const roles: string[] = data.user.roles || [];
        const primaryRole = PRIORITY.find((r) => roles.includes(r)) || roles[0] || 'EMPLOYEE';
        setUser({
          ...data.user,
          activeRole: primaryRole,
        });
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSession();
  }, []);

  // `identifier` is a work email or a mobile number
  const login = async (identifier: string, password: string, tenantSlug?: string) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password, tenantSlug }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Login failed' };
      }
      await fetchSession();
      router.push(data.user?.mustChangePassword ? '/change-password' : '/dashboard');
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  };

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    router.push('/login');
  };

  const switchRole = (newRole: string) => {
    if (user && user.roles.includes(newRole)) {
      setUser({ ...user, activeRole: newRole });
    }
  };

  // Route protection redirect
  useEffect(() => {
    if (!loading && !user && pathname !== '/login' && !pathname.startsWith('/api/')) {
      router.push('/login');
    }
    // Force users holding a temporary password to set their own before using the app
    if (!loading && user?.mustChangePassword && pathname !== '/change-password') {
      router.push('/change-password');
    }
  }, [user, loading, pathname, router]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        logout,
        switchRole,
        refreshUser: fetchSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
