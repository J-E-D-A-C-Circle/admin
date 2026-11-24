'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { emsPerms } from '@/lib/ems-constants';
import {
  LayoutDashboard,
  Send,
  FileCheck2,
  FileBarChart2,
  Building2,
  Layers,
  ShieldCheck,
  LogOut,
  Users,
  ChevronLeft,
  ChevronRight,
  X,
  LayoutGrid,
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
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const collapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;
  const [user, setUser] = useState<any>(null);
  const [portalUrl, setPortalUrl] = useState('http://localhost:3000');

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hostname) {
      setPortalUrl(`http://${window.location.hostname}:3000`);
    }
    const storedUser = localStorage.getItem('ems_user') || localStorage.getItem('dams_user');
    if (storedUser) {
      try {
        setUser(JSON.parse(storedUser));
      } catch (e) {
        console.error('Failed to parse user', e);
      }
    }
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('dams_token');
    localStorage.removeItem('dams_user');
    localStorage.removeItem('ems_token');
    localStorage.removeItem('ems_user');
    router.replace('/login');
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
  const navItems = allNavItems.filter(
    (item) => item.id !== 'users' || canManage
  );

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
          className="fixed inset-0 bg-zinc-950/50 backdrop-blur-sm z-30 md:hidden transition-opacity"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`fixed top-[3px] bottom-0 left-0 z-40 transition-all duration-300 bg-gradient-to-b from-[#065f46] via-[#064e3b] to-[#033a2c] border-r border-emerald-950/50 text-emerald-50 flex flex-col shadow-[6px_0_28px_-14px_rgba(2,44,34,0.45)] ${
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
            onClick={toggleCollapse}
            className="hidden md:flex p-1.5 rounded-lg hover:bg-white/[0.12] text-emerald-100/75 hover:text-white ml-auto shrink-0 transition-colors cursor-pointer"
            aria-label="Collapse sidebar"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button
            onClick={onCloseMobile}
            className="md:hidden p-1.5 rounded-lg hover:bg-white/[0.12] text-emerald-100/80 hover:text-white ml-auto shrink-0 transition-colors cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Items */}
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
                  {user?.role?.replace(/_/g, ' ') || 'EMS Officer'}
                </p>
              </div>
            </div>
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
    </>
  );
}
