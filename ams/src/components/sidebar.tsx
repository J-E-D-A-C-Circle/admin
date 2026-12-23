'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Package,
  PlusCircle,
  ArrowRightLeft,
  FileSpreadsheet,
  ClipboardCheck,
  FileText,
  MapPin,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Layers,
  Search,
  History,
  LayoutGrid,
} from 'lucide-react';
import { api } from '@/lib/api';
import { type PermissionKey } from '@/lib/permissions';

interface SidebarProps {
  onCollapseChange?: (collapsed: boolean) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onOpenCommandPalette?: () => void;
}

interface NavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: string[];
  permission?: PermissionKey;
  badge?: string;
}

interface NavGroup {
  group: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    group: 'Overview',
    items: [
      { name: 'Analytics Overview', href: '/dashboard', icon: LayoutDashboard },
      { name: 'Geographic Map', href: '/map', icon: MapPin },
    ],
  },
  {
    group: 'Asset Operations',
    items: [
      { name: 'Asset Registry', href: '/assets', icon: Package },
      { name: 'Register Asset', href: '/assets/register', icon: PlusCircle, roles: ['Super Admin', 'Asset Officer'], permission: 'assets.create' },
      { name: 'Asset Transfers', href: '/transfers', icon: ArrowRightLeft },
      { name: 'Batch CSV Import', href: '/import', icon: FileSpreadsheet, roles: ['Super Admin', 'Asset Officer'], permission: 'assets.create' },
    ],
  },
  {
    group: 'Audit & Reporting',
    items: [
      { name: 'Audit Trail Logs', href: '/audit-logs', icon: History, roles: ['Super Admin', 'Auditor'], permission: 'audit.view' },
      { name: 'Verifications', href: '/verifications', icon: ClipboardCheck },
      { name: 'Executive Reports', href: '/reports', icon: FileText, permission: 'reports.view' },
    ],
  },
  {
    group: 'Administration',
    items: [
      { name: 'Authority Settings', href: '/settings', icon: Settings },
      { name: 'CMS', href: '/settings/lookups', icon: Layers, roles: ['Super Admin'], permission: 'lookups.manage' },
    ],
  },
];

export default function Sidebar({
  onCollapseChange,
  mobileOpen = false,
  onCloseMobile,
  onOpenCommandPalette,
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [userRole, setUserRole] = useState<string>('');
  const [userName, setUserName] = useState<string>('');
  const [permissions, setPermissions] = useState<Record<string, boolean> | null>(null);
  const [portalUrl, setPortalUrl] = useState(
    process.env.NEXT_PUBLIC_PORTAL_URL || 'http://localhost:3000'
  );

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_PORTAL_URL && typeof window !== 'undefined' && window.location.hostname) {
      setPortalUrl(`${window.location.protocol}//${window.location.hostname}:3000`);
    }
    const u = localStorage.getItem('dams_user');
    if (u) {
      try {
        const parsed = JSON.parse(u);
        setUserRole(parsed.role || '');
        setUserName(parsed.name || parsed.username || '');
      } catch (e) {}
    }
    api
      .getMyPermissions()
      .then((res) => {
        if (res?.permissions) setPermissions(res.permissions);
      })
      .catch(() => {});
  }, []);

  const toggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    onCollapseChange?.(next);
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout cleanup
    }
    localStorage.removeItem('dams_token');
    localStorage.removeItem('dams_user');
    router.replace('/login');
  };

  const isLinkActive = (href: string) => {
    if (href === '/dashboard') {
      return pathname === '/dashboard' || pathname === '/';
    }
    if (href === '/assets') {
      return (
        pathname === '/assets' ||
        (pathname.startsWith('/assets/') &&
          !pathname.startsWith('/assets/register') &&
          !pathname.startsWith('/assets/print-labels'))
      );
    }
    if (href === '/settings') {
      return (
        pathname === '/settings' ||
        (pathname.startsWith('/settings/') && !pathname.startsWith('/settings/lookups'))
      );
    }
    return pathname === href || pathname.startsWith(href + '/');
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/45 backdrop-blur-xs md:hidden"
          onClick={onCloseMobile}
        />
      )}

      {/* Executive Sidebar Container */}
      <aside
        className={`fixed top-[3px] bottom-0 left-0 z-40 flex flex-col bg-slate-900 border-r border-slate-800/90 transition-all duration-300 shadow-[4px_0_24px_-16px_rgba(15,23,42,0.1)] ${
          collapsed ? 'w-20' : 'w-64'
        } ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Sidebar Brand Header */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800/80">
          <Link href="/dashboard" className="flex items-center space-x-3 overflow-hidden">
            <div className="w-11 h-11 rounded-xl bg-white border border-slate-800/80 p-0 overflow-hidden flex items-center justify-center shadow-xs shrink-0">
              <img src="/logo.png" alt="DVLA Logo" className="w-full h-full object-contain scale-[1.18]" />
            </div>
            {!collapsed && (
              <div className="flex flex-col">
                <span className="font-extrabold text-sm tracking-[-0.02em] text-white leading-tight">
                  DVLA Assets
                </span>
                <span className="text-[10px] text-amber-400 font-bold uppercase tracking-[0.08em] mt-0.5">
                  Asset Management
                </span>
              </div>
            )}
          </Link>
          <button
            onClick={toggleCollapse}
            className="hidden md:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/60 transition-colors cursor-pointer"
            title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Quick Search Button */}
        {!collapsed && onOpenCommandPalette && (
          <div className="px-3.5 pt-3.5">
            <button
              onClick={onOpenCommandPalette}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800/90 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-slate-700 transition-all cursor-pointer"
            >
              <div className="flex items-center space-x-2">
                <Search className="w-3.5 h-3.5 text-slate-400" />
                <span>Search assets...</span>
              </div>
              <kbd className="text-[10px] font-mono bg-slate-900 border border-slate-800 px-1.5 py-0.5 rounded-md text-slate-400">
                ⌘K
              </kbd>
            </button>
          </div>
        )}

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) => {
              if (item.permission && permissions) {
                return Boolean(permissions[item.permission]);
              }
              return !item.roles || (userRole && item.roles.includes(userRole));
            });
            if (visibleItems.length === 0) return null;

            return (
              <div key={group.group} className="space-y-1">
                {!collapsed && (
                  <p className="px-3 text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400 mb-2">
                    {group.group}
                  </p>
                )}
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = isLinkActive(item.href);

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onCloseMobile}
                      className={`flex items-center rounded-xl transition-all text-[13px] group relative ${
                        collapsed ? 'justify-center p-2.5' : 'px-3 py-2.5 space-x-3'
                      } ${
                        active
                          ? 'bg-amber-500 text-white font-semibold shadow-[0_6px_16px_-6px_rgba(4,120,87,0.5)]'
                          : 'text-slate-500 hover:bg-slate-950 hover:text-slate-100 font-medium'
                      }`}
                      title={collapsed ? item.name : undefined}
                    >
                      <Icon
                        className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                          active ? 'text-white' : 'text-slate-400 group-hover:text-amber-500'
                        }`}
                      />
                      {!collapsed && <span className="truncate flex-1">{item.name}</span>}
                      {!collapsed && item.badge && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/20 text-white font-bold">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-slate-800/80 space-y-2">
          {!collapsed && userName && (
            <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800/80">
              <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/25 flex items-center justify-center text-amber-400 font-extrabold text-xs uppercase shrink-0">
                {userName[0]}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-100 truncate leading-tight">{userName}</p>
                <p className="text-[10px] font-semibold text-amber-400 truncate mt-0.5">{userRole || 'Staff'}</p>
              </div>
            </div>
          )}

          <a
            href={portalUrl}
            className={`w-full flex items-center rounded-xl text-xs font-semibold text-slate-400 hover:text-slate-100 hover:bg-slate-950 border border-transparent hover:border-slate-800 transition-all ${
              collapsed ? 'justify-center p-2.5' : 'px-3 py-2 space-x-2'
            }`}
            title="Switch App / Portal"
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            {!collapsed && <span>All DVLA Apps</span>}
          </a>

          <button
            onClick={handleLogout}
            className={`w-full flex items-center rounded-xl text-xs font-semibold text-red-400 hover:bg-red-500/10 hover:text-red-500 transition-colors cursor-pointer ${
              collapsed ? 'justify-center p-2.5' : 'px-3 py-2 space-x-2'
            }`}
            title="Sign out"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
