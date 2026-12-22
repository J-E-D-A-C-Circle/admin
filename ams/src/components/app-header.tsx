'use client';

import React, { useState, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumbs';
import { Search, Bell, Sun, Moon, QrCode, Menu, Check, ExternalLink } from 'lucide-react';
import { useTheme } from '@/lib/theme-context';
import { api } from '@/lib/api';
import { QrScannerModal } from '@/components/qr-scanner-modal';

const ROUTE_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  assets: 'Asset Registry',
  register: 'Register Asset',
  transfers: 'Asset Transfers',
  import: 'CSV Import',
  'audit-logs': 'Audit Logs',
  verifications: 'Audits & Verifications',
  reports: 'Reports',
  map: 'Regional Map',
  settings: 'System Settings',
  lookups: 'CMS',
};

export function AppHeader({
  onOpenCommandPalette,
  onOpenMobileMenu,
}: {
  onOpenCommandPalette: () => void;
  onOpenMobileMenu?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [user, setUser] = useState<{ name?: string; role?: string; username?: string } | null>(null);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const notifContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const raw = localStorage.getItem('dams_user');
    if (raw) {
      try {
        setUser(JSON.parse(raw));
      } catch {}
    }

    const loadNotifications = async () => {
      try {
        const notifs = await api.getNotifications();
        setNotifications(notifs || []);
      } catch {}
    };
    loadNotifications();
  }, [pathname]);

  // Close notification popover on outside click or Escape key
  useEffect(() => {
    if (!showNotifications) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowNotifications(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showNotifications]);

  const handleMarkItemRead = async (id: number) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    try {
      await api.markNotificationRead(id);
    } catch {}
  };

  const handleNotificationClick = async (n: any) => {
    if (!n.isRead) {
      void handleMarkItemRead(n.id);
    }
    if (n.assetId) {
      setShowNotifications(false);
      router.push(`/assets/${encodeURIComponent(n.assetId)}`);
    }
  };

  const segments = pathname.split('/').filter(Boolean);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <header className="h-16 border-b border-slate-800/80 bg-slate-900/85 backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between shrink-0 sticky top-0 z-30">
      {/* Left: Mobile Trigger & Breadcrumbs */}
      <div className="flex items-center space-x-3">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="md:hidden p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/60 transition-colors"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink href="/dashboard" className="flex items-center space-x-2">
                <img src="/logo.png" alt="DVLA Logo" className="w-5 h-5 object-contain shrink-0" />
                <span className="font-bold tracking-tight">AMS</span>
              </BreadcrumbLink>
            </BreadcrumbItem>
            {segments.map((seg, idx) => {
              const href = '/' + segments.slice(0, idx + 1).join('/');
              const isLast = idx === segments.length - 1;
              const label = ROUTE_LABELS[seg] || decodeURIComponent(seg);

              return (
                <React.Fragment key={href}>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    {isLast ? (
                      <BreadcrumbPage className="font-semibold">{label}</BreadcrumbPage>
                    ) : (
                      <BreadcrumbLink href={href}>{label}</BreadcrumbLink>
                    )}
                  </BreadcrumbItem>
                </React.Fragment>
              );
            })}
          </BreadcrumbList>
        </Breadcrumb>
      </div>

      {/* Right Actions */}
      <div className="flex items-center space-x-2.5">
        {/* Global QR Scanner trigger */}
        <button
          type="button"
          onClick={() => setQrOpen(true)}
          className="flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 hover:bg-amber-500/20 text-xs font-semibold text-amber-400 transition-all cursor-pointer active:scale-[0.98]"
          title="Scan Asset QR Sticker"
        >
          <QrCode className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Scan QR</span>
        </button>

        {/* Quick Search Trigger */}
        <button
          onClick={onOpenCommandPalette}
          className="hidden sm:flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800/90 hover:border-slate-700 text-xs font-medium text-slate-400 hover:text-slate-100 transition-all cursor-pointer"
        >
          <Search className="w-3.5 h-3.5 text-slate-400" />
          <span>Search</span>
          <kbd className="ml-2 font-mono text-[10px] bg-slate-900 border border-slate-800 px-1.5 py-0.5 rounded-md text-slate-400">
            Ctrl+K
          </kbd>
        </button>

        {/* Notifications Popover */}
        <div className="relative" ref={notifContainerRef}>
          <button
            type="button"
            onClick={() => setShowNotifications((v) => !v)}
            className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-100 rounded-xl hover:bg-slate-950 border border-transparent hover:border-slate-800 relative transition-all cursor-pointer"
            title="Notifications"
            aria-expanded={showNotifications}
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center ring-2 ring-slate-900">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="ams-card absolute right-0 mt-2 w-80 sm:w-96 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden z-50 text-xs">
              <div className="p-3.5 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
                <span className="font-bold text-white">System Notifications</span>
                <div className="flex items-center space-x-2">
                  <span className="text-[10px] text-amber-400 font-semibold">{unreadCount} unread</span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await api.markAllNotificationsRead();
                          setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                        } catch {}
                      }}
                      className="text-[10px] text-amber-500 hover:underline font-semibold cursor-pointer"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/60">
                {notifications.length === 0 ? (
                  <div className="p-5 text-center text-slate-400">No recent notifications.</div>
                ) : (
                  notifications.slice(0, 12).map((n) => (
                    <div
                      key={n.id}
                      onClick={() => void handleNotificationClick(n)}
                      className={`p-3.5 hover:bg-slate-950/60 transition-colors flex items-start gap-2.5 ${
                        n.assetId ? 'cursor-pointer' : ''
                      } ${!n.isRead ? 'bg-amber-500/5' : ''}`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                          !n.isRead ? 'bg-amber-500' : 'bg-slate-700'
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <p
                          className={`leading-snug break-words ${
                            !n.isRead ? 'font-semibold text-slate-100' : 'text-slate-400'
                          }`}
                        >
                          {n.title || n.message}
                        </p>
                        <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-400">
                          <span>{n.createdAt ? new Date(n.createdAt).toLocaleDateString() : 'Recent'}</span>
                          {n.assetId && (
                            <span className="inline-flex items-center gap-0.5 font-mono text-amber-400">
                              <span>{n.assetId}</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>
                      </div>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleMarkItemRead(n.id);
                          }}
                          title="Mark as read"
                          className="p-1 rounded-md text-slate-400 hover:text-emerald-400 hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Theme Switcher */}
        <button
          onClick={toggleTheme}
          className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-amber-400 rounded-xl hover:bg-slate-950 border border-transparent hover:border-slate-800 transition-all cursor-pointer"
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        {/* User Profile Pill */}
        {user && (
          <div className="hidden sm:flex items-center space-x-2.5 pl-3 border-l border-slate-800/80">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 font-extrabold text-xs uppercase">
              {user.name ? user.name[0] : 'U'}
            </div>
            <div className="hidden lg:flex flex-col text-left">
              <span className="text-xs font-bold text-slate-100 leading-tight">
                {user.name || user.username}
              </span>
              <span className="text-[10px] text-amber-400 font-semibold">
                {user.role || 'Asset Officer'}
              </span>
            </div>
          </div>
        )}
      </div>

      <QrScannerModal open={qrOpen} onClose={() => setQrOpen(false)} />
    </header>
  );
}
