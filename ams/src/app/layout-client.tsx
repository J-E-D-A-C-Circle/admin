'use client';

import React, { useState, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Sidebar from '@/components/sidebar';
import { AppHeader } from '@/components/app-header';
import { CommandPalette } from '@/components/ui/command-palette';
import { ThemeProvider } from '@/lib/theme-context';
import { ToastProvider } from '@/components/ui/toast';
import { LogoSpinner } from '@/components/ui/logo-spinner';

export default function LayoutClientWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const isLoginPage = pathname === '/login';
  const isPublicAssetDetail =
    pathname.startsWith('/assets/') &&
    pathname !== '/assets/register' &&
    pathname !== '/assets/print-labels' &&
    !pathname.endsWith('/label') &&
    pathname.split('/').filter(Boolean).length === 2;

  useEffect(() => {
    const token = localStorage.getItem('dams_token');
    if (!token && !isLoginPage && !isPublicAssetDetail) {
      setAuthed(false);
      setAuthChecked(true);
      router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
    } else {
      setAuthed(!!token);
      setAuthChecked(true);
    }
  }, [pathname, isLoginPage, isPublicAssetDetail, router]);

  if (isLoginPage) {
    return (
      <ThemeProvider>
        <ToastProvider>
          <div className="h-full flex items-center justify-center bg-slate-950">{children}</div>
        </ToastProvider>
      </ThemeProvider>
    );
  }

  if (!authChecked) {
    return (
      <ThemeProvider>
        <LogoSpinner fullScreen size="lg" label="Verifying DVLA session..." />
      </ThemeProvider>
    );
  }

  if (!authed && isPublicAssetDetail) {
    return (
      <ThemeProvider>
        <ToastProvider>
          <div className="min-h-screen bg-slate-950 text-slate-100">{children}</div>
        </ToastProvider>
      </ThemeProvider>
    );
  }

  if (!authed) {
    return (
      <ThemeProvider>
        <LogoSpinner fullScreen size="lg" label="Verifying DVLA session..." />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <ToastProvider>
        <div className="flex h-screen overflow-hidden print:h-auto print:overflow-visible bg-slate-950 text-slate-100 pt-[3px] print:pt-0 print:bg-white print:text-slate-900">
          <CommandPalette
            open={commandPaletteOpen}
            onOpenChange={setCommandPaletteOpen}
          />

          <div className="print:hidden">
            <Sidebar
              onCollapseChange={setCollapsed}
              mobileOpen={mobileOpen}
              onCloseMobile={() => setMobileOpen(false)}
              onOpenCommandPalette={() => setCommandPaletteOpen(true)}
            />
          </div>

          <div
            className={`flex-1 flex flex-col min-w-0 transition-all duration-300 print:ml-0 print:block ${
              collapsed ? 'md:ml-20' : 'md:ml-64'
            }`}
          >
            <div className="print:hidden">
              <AppHeader
                onOpenCommandPalette={() => setCommandPaletteOpen(true)}
                onOpenMobileMenu={() => setMobileOpen(true)}
              />
            </div>

            <main className="flex-1 overflow-y-auto print:overflow-visible p-4 sm:p-6 lg:p-8 print:p-0">
              <div className="max-w-7xl mx-auto space-y-6 print:max-w-none print:space-y-0">{children}</div>
            </main>
          </div>
        </div>
      </ToastProvider>
    </ThemeProvider>
  );
}
