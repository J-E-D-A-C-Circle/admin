'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Plus,
  Menu,
  Clock,
  Send,
  Sun,
  Moon,
  Bell,
  CheckCheck,
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Unlock,
  XCircle,
} from 'lucide-react';
import { useEmsTheme } from '@/lib/theme-context';
import { formatDateTime } from '@/lib/ems-constants';

interface EmsNotificationItem {
  id: number;
  type:
    | 'NewEntryToVerify'
    | 'EntryRejected'
    | 'MonthlyReminder'
    | 'OverdueSubmission'
    | 'ReturnSubmitted'
    | 'ReturnUnlocked'
    | 'ReturnApproved';
  message: string;
  dispatchId: number | null;
  returnId: number | null;
  isRead: boolean;
  createdAt: string;
}

interface EmsHeaderProps {
  onToggleSidebar: () => void;
  activeView?: string;
  pendingCount?: number;
  totalLettersMonth?: number;
  totalCostMonth?: number;
  onOpenNewDispatch?: () => void;
}

const VIEW_TITLES: Record<string, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Overview',
    subtitle: 'Postal expenditure, imprest liquidity & compliance telemetry',
  },
  registry: {
    title: 'Dispatch Register',
    subtitle: 'Log outgoing correspondence, receipts & manager verification',
  },
  returns: {
    title: 'Monthly Returns',
    subtitle: 'PFMA reconciliation & HQ directorate sign-off',
  },
  reports: {
    title: 'Reports & Export',
    subtitle: 'Statutory expenditure schedules & printable statements',
  },
  compliance: {
    title: 'CMS',
    subtitle: 'Create & manage offices, regions, departments & document purposes',
  },
  stations: {
    title: 'Stations & Departments',
    subtitle: 'Regional offices and operational department directory',
  },
  users: {
    title: 'User Accounts',
    subtitle: 'Role-based staff access control and assignments',
  },
  audit: {
    title: 'Audit Trail',
    subtitle: 'Immutable ledger of dispatches, verifications & approvals',
  },
};

function notificationMeta(type: EmsNotificationItem['type']) {
  switch (type) {
    case 'OverdueSubmission':
      return { label: 'Overdue', cls: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300', Icon: AlertTriangle };
    case 'EntryRejected':
      return { label: 'Rejected', cls: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300', Icon: XCircle };
    case 'ReturnUnlocked':
      return { label: 'Unlocked', cls: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300', Icon: Unlock };
    case 'MonthlyReminder':
      return { label: 'Reminder', cls: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300', Icon: Clock };
    case 'ReturnApproved':
      return { label: 'Approved', cls: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', Icon: CheckCircle2 };
    case 'ReturnSubmitted':
      return { label: 'Return', cls: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300', Icon: FileCheck2 };
    default:
      return { label: 'Verify', cls: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', Icon: Send };
  }
}

export default function EmsHeader({
  onToggleSidebar,
  activeView = 'dashboard',
  pendingCount = 0,
  totalLettersMonth = 0,
  onOpenNewDispatch,
}: EmsHeaderProps) {
  const { theme, toggleTheme } = useEmsTheme();
  const meta = VIEW_TITLES[activeView] || VIEW_TITLES.dashboard;

  // Notification Bell state
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<EmsNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const notifContainerRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = useCallback(async () => {
    try {
      const token = localStorage.getItem('ems_token') || localStorage.getItem('dams_token');
      if (!token) return;
      setLoadingNotifs(true);
      const res = await fetch('/api/ems/notifications', {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success) {
        setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
        setUnreadCount(Number(data.unreadCount ?? 0));
      }
    } catch {
      // Silently ignore background polling failures
    } finally {
      setLoadingNotifs(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
    const interval = window.setInterval(fetchNotifications, 60_000);
    return () => window.clearInterval(interval);
  }, [fetchNotifications]);

  // Outside-click and Escape close
  useEffect(() => {
    if (!notifOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [notifOpen]);

  const markRead = async (payload: { id?: number; all?: boolean }) => {
    try {
      const token = localStorage.getItem('ems_token') || localStorage.getItem('dams_token');
      if (!token) return;
      const res = await fetch('/api/ems/notifications', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        setUnreadCount(Number(data.unreadCount ?? 0));
        setNotifications((prev) =>
          prev.map((n) => (payload.all || n.id === payload.id ? { ...n, isRead: true } : n))
        );
      }
    } catch {
      // Ignore transient failure
    }
  };

  return (
    <header className="flex items-center justify-between gap-4 px-5 sm:px-8 h-[72px] bg-white/80 dark:bg-[#0b0f17]/85 backdrop-blur-2xl border-b border-zinc-900/[0.06] dark:border-white/[0.07] shrink-0 sticky top-0 z-30 print:hidden">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="md:hidden p-2 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white rounded-xl hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
          aria-label="Toggle navigation"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="font-bold text-[17px] sm:text-[18px] text-zinc-950 dark:text-white tracking-[-0.025em] leading-none truncate">
              {meta.title}
            </h1>
          </div>
          <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400 font-normal mt-1 truncate hidden sm:block">
            {meta.subtitle}
          </p>
        </div>
      </div>

      {/* Live Pills, Notification Bell, Theme Toggle & Primary CTA */}
      <div className="flex items-center gap-2.5 shrink-0">
        {pendingCount > 0 && (
          <div className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50/90 dark:bg-amber-500/15 border border-amber-200/70 dark:border-amber-400/25 text-amber-800 dark:text-amber-300 text-[11.5px] font-semibold tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
            <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>{pendingCount} Pending</span>
          </div>
        )}

        <div className="hidden md:flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-zinc-100/80 dark:bg-white/[0.06] border border-zinc-200/70 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-200 text-[11.5px] font-semibold tabular-nums">
          <Send className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
          <span>{totalLettersMonth} This Month</span>
        </div>

        {/* Notification Bell Dropdown */}
        <div className="relative" ref={notifContainerRef}>
          <button
            type="button"
            onClick={() => {
              const next = !notifOpen;
              setNotifOpen(next);
              if (next) fetchNotifications();
            }}
            aria-label="Notifications"
            aria-expanded={notifOpen}
            className="relative flex items-center justify-center w-9 h-9 rounded-full bg-zinc-100/90 dark:bg-white/[0.07] hover:bg-zinc-200/80 dark:hover:bg-white/[0.13] border border-zinc-200/80 dark:border-white/[0.1] text-zinc-700 dark:text-zinc-200 transition-all cursor-pointer active:scale-[0.97]"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-sm">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-[340px] sm:w-[380px] max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-[#0f1624] border border-zinc-200/80 dark:border-white/10 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.3)] dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.75)] overflow-hidden z-50">
              <div className="px-4 py-3 border-b border-zinc-100 dark:border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-zinc-950 dark:text-white">Compliance &amp; Activity Alerts</span>
                  {unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold tabular-nums">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => markRead({ all: true })}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark all read</span>
                  </button>
                )}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/[0.06]">
                {loadingNotifs && notifications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-zinc-400">Loading alerts...</div>
                ) : notifications.length === 0 ? (
                  <div className="p-8 text-center">
                    <Bell className="w-6 h-6 text-zinc-300 dark:text-zinc-600 mx-auto mb-2" />
                    <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      You&apos;re all caught up. No alerts right now.
                    </p>
                  </div>
                ) : (
                  notifications.map((item) => {
                    const nMeta = notificationMeta(item.type);
                    const Icon = nMeta.Icon;
                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          if (!item.isRead) markRead({ id: item.id });
                        }}
                        className={`p-3.5 flex items-start gap-3 transition-colors ${
                          !item.isRead
                            ? 'bg-emerald-50/40 dark:bg-emerald-500/[0.06] hover:bg-emerald-50/70 dark:hover:bg-emerald-500/[0.1] cursor-pointer'
                            : 'hover:bg-zinc-50/70 dark:hover:bg-white/[0.03]'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${nMeta.cls}`}>
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                              {nMeta.label}
                            </span>
                            {!item.isRead && (
                              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Unread" />
                            )}
                          </div>
                          <p className="text-xs text-zinc-800 dark:text-zinc-200 leading-relaxed mt-0.5 break-words">
                            {item.message}
                          </p>
                          <div className="flex items-center justify-between mt-1.5">
                            <span className="text-[10.5px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                              {formatDateTime(item.createdAt)}
                            </span>
                            {!item.isRead && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  markRead({ id: item.id });
                                }}
                                className="text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Light / Dark Mode Switcher */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-zinc-100/90 dark:bg-white/[0.07] hover:bg-zinc-200/80 dark:hover:bg-white/[0.13] border border-zinc-200/80 dark:border-white/[0.1] text-zinc-700 dark:text-zinc-200 text-[11.5px] font-semibold transition-all cursor-pointer active:scale-[0.97]"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Light</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-zinc-700" />
              <span className="hidden sm:inline">Dark</span>
            </>
          )}
        </button>

        {onOpenNewDispatch && (
          <button
            type="button"
            onClick={onOpenNewDispatch}
            className="ems-header-cta px-4 py-2.5 rounded-full text-xs font-semibold bg-zinc-950 hover:bg-emerald-700 dark:bg-white dark:hover:bg-emerald-400 text-white dark:text-zinc-950 shadow-[0_8px_20px_-8px_rgba(9,9,11,0.45)] transition-all flex items-center gap-1.5 shrink-0 active:scale-[0.98] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Dispatch</span>
          </button>
        )}
      </div>
    </header>
  );
}
