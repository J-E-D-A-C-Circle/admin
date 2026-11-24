'use client';

import React from 'react';
import { Plus, Menu, Clock, Send, Sun, Moon } from 'lucide-react';
import { useEmsTheme } from '@/lib/theme-context';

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

export default function EmsHeader({
  onToggleSidebar,
  activeView = 'dashboard',
  pendingCount = 0,
  totalLettersMonth = 0,
  onOpenNewDispatch,
}: EmsHeaderProps) {
  const { theme, toggleTheme } = useEmsTheme();
  const meta = VIEW_TITLES[activeView] || VIEW_TITLES.dashboard;

  return (
    <header className="flex items-center justify-between gap-4 px-5 sm:px-8 h-[72px] bg-white/80 dark:bg-[#0b0f17]/85 backdrop-blur-2xl border-b border-zinc-900/[0.06] dark:border-white/[0.07] shrink-0 sticky top-0 z-30 print:hidden">
      <div className="flex items-center gap-3 min-w-0">
        <button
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

      {/* Live Pills, Theme Toggle & Chic Primary CTA */}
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
