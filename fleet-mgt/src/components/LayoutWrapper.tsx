'use client';

import React, { useMemo, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Calendar, AlertTriangle, Sun, Moon, Menu, Search } from 'lucide-react';
import { FleetProvider, useFleet } from '../context/FleetContext';
import Sidebar from './Sidebar';
import GlobalSearchModal from './GlobalSearchModal';
import { ToastProvider } from './ui/toast';
import { LogoSpinner } from './ui/logo-spinner';
import { daysFromToday, formatDisplayDate, todayISO } from '@/lib/dates';
import type { AuthUser } from '@/types/fleet';

function Header({
  onToggleSidebar,
  onOpenSearch,
}: {
  onToggleSidebar: () => void;
  onOpenSearch: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { vehicles, drivers, maintenanceLogs, theme, toggleTheme } = useFleet();
  const [todayLabel, setTodayLabel] = useState('');

  useEffect(() => {
    setTodayLabel(formatDisplayDate(todayISO()));
  }, []);

  // Compute critical alerts globally — aligned with Dashboard Critical Expiries
  const criticalCount = useMemo(() => {
    let count = 0;
    vehicles.forEach((v) => {
      if (daysFromToday(v.roadWorthyExpiry) < 0) count++;
      if (daysFromToday(v.insuranceExpiryDate) < 0) count++;
    });
    drivers.forEach((d) => {
      if (d.licenseExpiry && daysFromToday(d.licenseExpiry) < 0) count++;
      if (d.medicalCertExpiry && daysFromToday(d.medicalCertExpiry) < 0) count++;
    });
    maintenanceLogs.forEach((log) => {
      if (log.status !== 'Completed' && daysFromToday(log.serviceDate) < 0) count++;
    });
    return count;
  }, [vehicles, drivers, maintenanceLogs]);

  const handleJumpToAlerts = () => {
    if (pathname === '/') {
      const el = document.getElementById('alerts-center');
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      router.push('/#alerts-center');
    }
  };

  const getPageTitle = () => {
    switch (pathname) {
      case '/':
        return { title: 'Dashboard Monitor', subtitle: 'System Dashboard & Real-Time Sync' };
      case '/vehicles':
        return { title: 'Fleet Registry', subtitle: 'Search, Filter, and Register Units' };
      case '/drivers':
        return { title: 'Driver Management', subtitle: 'Register, Edit, and Monitor Operators' };
      case '/trips':
        return { title: 'Trip Dispatch Logbook', subtitle: 'Official DVLA Trips, Authorizations & Mileage' };
      case '/maintenance':
        return { title: 'Maintenance & Parts', subtitle: 'Schedule Operations & Parts Tallies' };
      case '/fuel':
        return { title: 'Fuel Tracking', subtitle: 'Consumption Metrics, Reconciliation & Anomaly Alerts' };
      case '/reports':
        return { title: 'Performance Reports', subtitle: 'Unit Certificates & Fleet-Wide TCO Analytics' };
      case '/logs':
        return { title: 'System Activity Logs', subtitle: 'Unit History, Dispatches, Fuel & Audit Trail' };
      case '/settings':
        return { title: 'Admin Settings', subtitle: 'Thresholds, Depots, CMS & User Administration' };
      default:
        return { title: 'Fleet Monitor', subtitle: 'DVLA Accra Central System' };
    }
  };

  const { title, subtitle } = getPageTitle();

  return (
    <header className="top-header no-print">
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <button
          type="button"
          onClick={onToggleSidebar}
          className="mobile-menu-btn"
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--text-title)',
            cursor: 'pointer',
            padding: 0,
            display: 'none',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          aria-label="Toggle navigation menu"
        >
          <Menu style={{ height: '24px', width: '24px' }} />
        </button>
        <div className="header-info">
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
      </div>

      <div className="header-actions">
        <button
          type="button"
          onClick={onOpenSearch}
          className="header-search-btn"
          title="Quick Search (Ctrl+K)"
        >
          <Search style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
          <span>Search...</span>
          <kbd className="kbd-hint">Ctrl+K</kbd>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className="btn btn-secondary"
          style={{
            padding: '7px 13px',
            borderRadius: '999px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            cursor: 'pointer',
          }}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {theme === 'dark' ? (
            <>
              <Sun style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
              <span style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-main)' }}>
                Light
              </span>
            </>
          ) : (
            <>
              <Moon style={{ height: '14px', width: '14px', color: 'var(--accent-blue)' }} />
              <span style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-main)' }}>
                Dark
              </span>
            </>
          )}
        </button>

        <div className="header-date">
          <Calendar style={{ height: '14px', width: '14px' }} />
          <span>{todayLabel || 'Today'}</span>
        </div>

        {criticalCount > 0 && (
          <button
            type="button"
            onClick={handleJumpToAlerts}
            className="header-critical-alerts"
            title="Jump to Dashboard Alerts Center"
          >
            <AlertTriangle style={{ height: '14px', width: '14px' }} />
            <span>{criticalCount} Critical Alerts</span>
          </button>
        )}
      </div>
    </header>
  );
}

function MainLayout({ children }: { children: React.ReactNode }) {
  const { theme } = useFleet();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (theme === 'light') {
        document.documentElement.classList.add('light');
        document.body.classList.add('light');
      } else {
        document.documentElement.classList.remove('light');
        document.body.classList.remove('light');
      }
    }
  }, [theme]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const timer = setTimeout(() => {
        document.body.classList.remove('preload');
      }, 100);
      return () => clearTimeout(timer);
    }
  }, []);

  // Global Ctrl+K / Cmd+K Quick Search shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="app-container">
      <Sidebar isOpen={mobileSidebarOpen} onClose={() => setMobileSidebarOpen(false)} />
      <div
        className={`sidebar-overlay ${mobileSidebarOpen ? 'active' : ''}`}
        onClick={() => setMobileSidebarOpen(false)}
      />
      <div className="main-content">
        <Header
          onToggleSidebar={() => setMobileSidebarOpen((prev) => !prev)}
          onOpenSearch={() => setIsSearchOpen(true)}
        />
        {children}
      </div>
      <GlobalSearchModal isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
    </div>
  );
}

export default function LayoutWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginPage = pathname === '/login';
  const [authState, setAuthState] = useState<{
    checked: boolean;
    user: AuthUser | null;
  }>({ checked: false, user: null });

  useEffect(() => {
    if (isLoginPage) {
      setAuthState({ checked: true, user: null });
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/auth/me', { credentials: 'include' });
        if (!res.ok) {
          localStorage.removeItem('fleet_token');
          localStorage.removeItem('fleet_user');
          if (!cancelled) {
            setAuthState({ checked: true, user: null });
            router.replace('/login');
          }
          return;
        }
        const data = (await res.json()) as { user?: AuthUser };
        if (data.user) {
          localStorage.setItem('fleet_user', JSON.stringify(data.user));
          if (!cancelled) {
            setAuthState({ checked: true, user: data.user });
          }
        } else {
          if (!cancelled) {
            setAuthState({ checked: true, user: null });
            router.replace('/login');
          }
        }
      } catch {
        if (!cancelled) {
          setAuthState({ checked: true, user: null });
          router.replace('/login');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pathname, isLoginPage, router]);

  if (isLoginPage) {
    return <ToastProvider>{children}</ToastProvider>;
  }

  if (!authState.checked || !authState.user) {
    return <LogoSpinner fullScreen size="lg" label="Verifying DVLA Fleet session..." />;
  }

  return (
    <ToastProvider>
      <FleetProvider initialUser={authState.user}>
        <MainLayout>{children}</MainLayout>
      </FleetProvider>
    </ToastProvider>
  );
}
