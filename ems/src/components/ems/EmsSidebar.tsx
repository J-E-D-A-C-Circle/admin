'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { emsPerms, emsRoleLabel } from '@/lib/ems-constants';
import { useToast } from '@/components/ui/toast';
import {
  LayoutDashboard,
  Send,
  FileCheck2,
  FileBarChart2,
  Building2,
  ShieldCheck,
  LogOut,
  Users,
  ChevronLeft,
  ChevronRight,
  X,
  LayoutGrid,
  KeyRound,
  Loader2,
  Eye,
  EyeOff,
} from 'lucide-react';

interface EmsSidebarProps {
  collapsed?: boolean;
  onCollapseChange?: (collapsed: boolean) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  activeView?: string;
  onSelectView?: (
    view: 'dashboard' | 'registry' | 'returns' | 'reports' | 'compliance' | 'stations' | 'users' | 'audit'
  ) => void;
}

export default function EmsSidebar({
  collapsed: controlledCollapsed,
  onCollapseChange,
  mobileOpen = false,
  onCloseMobile,
  activeView = 'dashboard',
  onSelectView,
}: EmsSidebarProps) {
  const router = useRouter();
  const toast = useToast();
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const collapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;
  const [user, setUser] = useState<any>(null);
  const [portalUrl, setPortalUrl] = useState(process.env.NEXT_PUBLIC_PORTAL_URL || 'http://localhost:3000');

  // Self-service Change Password modal state
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_PORTAL_URL) {
      setPortalUrl(process.env.NEXT_PUBLIC_PORTAL_URL);
    } else if (typeof window !== 'undefined' && window.location.hostname) {
      setPortalUrl(`${window.location.protocol}//${window.location.hostname}:3000`);
    }

    const loadStoredUser = () => {
      const storedUser = localStorage.getItem('ems_user') || localStorage.getItem('dams_user');
      if (storedUser) {
        try {
          setUser(JSON.parse(storedUser));
        } catch (e) {
          console.error('Failed to parse user', e);
        }
      }
    };

    loadStoredUser();
    const onUserUpdated = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail) setUser(detail);
      else loadStoredUser();
    };
    window.addEventListener('ems-user-updated', onUserUpdated);
    return () => window.removeEventListener('ems-user-updated', onUserUpdated);
  }, []);

  const handleLogout = async () => {
    try {
      const token = localStorage.getItem('ems_token') || localStorage.getItem('dams_token');
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
    } catch {
      // Proceed with local sign-out regardless of network error
    }
    localStorage.removeItem('dams_token');
    localStorage.removeItem('dams_user');
    localStorage.removeItem('ems_token');
    localStorage.removeItem('ems_user');
    router.replace('/login');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.warning('New password must be at least 8 characters long.', 'Password Too Short');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.warning('New password and confirmation do not match.', 'Password Mismatch');
      return;
    }

    setSavingPwd(true);
    try {
      const token = localStorage.getItem('ems_token') || localStorage.getItem('dams_token');
      const res = await fetch('/api/auth/me/password', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not update password');

      toast.success(data.message || 'Your password has been updated.', 'Password Changed');
      setPwdModalOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      toast.error(err?.message || 'Could not update password.', 'Password Update Failed');
    } finally {
      setSavingPwd(false);
    }
  };

  const toggleCollapse = () => {
    const next = !collapsed;
    setInternalCollapsed(next);
    if (onCollapseChange) onCollapseChange(next);
  };

  const allNavItems = [
    { id: 'dashboard', name: 'Dashboard', icon: LayoutDashboard },
    { id: 'registry', name: 'Dispatch Register', icon: Send },
    { id: 'returns', name: 'Monthly Returns', icon: FileCheck2 },
    { id: 'reports', name: 'Reports & Export', icon: FileBarChart2 },
    { id: 'compliance', name: 'CMS', icon: Building2 },
    { id: 'users', name: 'User Accounts', icon: Users },
    { id: 'audit', name: 'Audit Trail', icon: ShieldCheck },
  ];

  const canManage = emsPerms(user?.role).canManageUsers;
  const navItems = allNavItems.filter((item) => item.id !== 'users' || canManage);

  const initials = (user?.name || 'EMS')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p: string) => p[0]?.toUpperCase())
    .join('');

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-zinc-950/50 backdrop-blur-sm z-30 md:hidden transition-opacity print:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`fixed top-[3px] bottom-0 left-0 z-40 transition-all duration-300 bg-gradient-to-b from-[#065f46] via-[#064e3b] to-[#033a2c] border-r border-emerald-950/50 text-emerald-50 flex flex-col shadow-[6px_0_28px_-14px_rgba(2,44,34,0.45)] print:hidden ${
          collapsed ? 'md:w-20' : 'md:w-64'
        } w-64 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between h-[72px] px-4 border-b border-white/[0.1] shrink-0">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="h-11 w-11 rounded-xl bg-white p-0 overflow-hidden flex items-center justify-center shrink-0 shadow-[0_6px_18px_-6px_rgba(0,0,0,0.4)]">
              <img src="/logo.png" alt="DVLA" className="h-full w-full object-contain scale-[1.18]" />
            </div>
            {!collapsed && (
              <span className="text-[14.5px] font-bold text-white tracking-[-0.02em] truncate">
                Ghana Post EMS
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={toggleCollapse}
            className="hidden md:flex p-1.5 rounded-lg hover:bg-white/[0.12] text-emerald-100/75 hover:text-white ml-auto shrink-0 transition-colors cursor-pointer"
            aria-label="Collapse sidebar"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="md:hidden p-1.5 rounded-lg hover:bg-white/[0.12] text-emerald-100/80 hover:text-white ml-auto shrink-0 transition-colors cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Items (Strictly Single-Line) */}
        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (onSelectView) onSelectView(item.id as any);
                  if (mobileOpen && onCloseMobile) onCloseMobile();
                }}
                className={`w-full flex items-center rounded-xl text-left transition-all duration-150 group cursor-pointer ${
                  collapsed ? 'justify-center p-2.5' : 'px-3.5 py-2.5 gap-3'
                } ${
                  isActive
                    ? 'bg-white text-emerald-950 font-semibold shadow-[0_8px_22px_-8px_rgba(2,44,34,0.45)]'
                    : 'text-emerald-100/85 hover:text-white hover:bg-white/[0.1] font-medium'
                }`}
                title={collapsed ? item.name : undefined}
              >
                <Icon
                  className={`w-[17px] h-[17px] shrink-0 transition-colors ${
                    isActive ? 'text-emerald-800' : 'text-emerald-200/75 group-hover:text-white'
                  }`}
                />
                {!collapsed && (
                  <span className="text-[13px] tracking-[-0.01em] truncate">{item.name}</span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer */}
        <div className="p-3 border-t border-white/[0.1] space-y-1.5">
          {!collapsed && (
            <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-white/[0.09] border border-white/[0.12] mb-1">
              <div className="w-8 h-8 rounded-full bg-white text-emerald-900 flex items-center justify-center text-[11px] font-bold shrink-0 shadow-xs">
                {initials}
              </div>
              <div className="overflow-hidden flex-1">
                <p className="text-xs font-semibold text-white truncate leading-snug">
                  {user?.name || 'EMS Officer'}
                </p>
                <p className="text-[10px] font-medium text-emerald-200/85 truncate leading-none mt-0.5">
                  {emsRoleLabel(user?.role)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPwdModalOpen(true)}
                title="Change Password"
                aria-label="Change Password"
                className="p-1.5 rounded-lg text-emerald-100/80 hover:text-white hover:bg-white/[0.14] transition-colors shrink-0 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {collapsed && (
            <button
              type="button"
              onClick={() => setPwdModalOpen(true)}
              className="flex items-center justify-center w-full p-2.5 rounded-xl text-xs font-medium text-emerald-100/85 hover:text-white hover:bg-white/[0.1] transition-all cursor-pointer"
              title="Change Password"
            >
              <KeyRound className="w-4 h-4 shrink-0" />
            </button>
          )}

          <a
            href={portalUrl}
            className={`flex items-center w-full rounded-xl text-xs font-medium text-emerald-100/85 hover:text-white hover:bg-white/[0.1] transition-all ${
              collapsed ? 'justify-center p-2.5' : 'px-3 py-2 gap-2.5'
            }`}
            title="All DVLA Apps"
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            {!collapsed && <span>All DVLA Apps</span>}
          </a>

          <button
            type="button"
            onClick={handleLogout}
            className={`flex items-center w-full rounded-xl text-xs font-medium text-emerald-100/85 hover:text-rose-200 hover:bg-rose-500/20 transition-all cursor-pointer ${
              collapsed ? 'justify-center p-2.5' : 'px-3 py-2 gap-2.5'
            }`}
            title="Sign Out"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Self-Service Change Password Modal */}
      {pwdModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-md print:hidden"
          onClick={() => !savingPwd && setPwdModalOpen(false)}
        >
          <form
            onSubmit={handleChangePassword}
            onClick={(e) => e.stopPropagation()}
            className="ems-modal-shell w-full max-w-md bg-white dark:bg-[#0f1624] rounded-[28px] shadow-2xl border border-zinc-200/80 dark:border-white/10 overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-zinc-950 dark:text-white">Change Password</h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Update credentials for @{user?.username || 'account'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPwdModalOpen(false)}
                className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
                  Current Password *
                </label>
                <div className="relative">
                  <input
                    required
                    type={showCurrentPwd ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    autoComplete="current-password"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-zinc-50 border border-zinc-200 text-xs font-medium text-zinc-950 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPwd((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                    aria-label={showCurrentPwd ? 'Hide current password' : 'Show current password'}
                  >
                    {showCurrentPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
                  New Password * (min. 8 characters)
                </label>
                <div className="relative">
                  <input
                    required
                    minLength={8}
                    type={showNewPwd ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    autoComplete="new-password"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-zinc-50 border border-zinc-200 text-xs font-medium text-zinc-950 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPwd((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                    aria-label={showNewPwd ? 'Hide new password' : 'Show new password'}
                  >
                    {showNewPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
                  Confirm New Password *
                </label>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs font-medium text-zinc-950 outline-none"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-zinc-100 dark:border-white/10 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPwdModalOpen(false)}
                disabled={savingPwd}
                className="px-4 py-2 rounded-full text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPwd}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60"
              >
                {savingPwd && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{savingPwd ? 'Updating...' : 'Update Password'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
