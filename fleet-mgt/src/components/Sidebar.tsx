'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Car,
  Wrench,
  Fuel,
  FileText,
  User,
  Settings,
  History,
  Navigation,
  X,
  LogOut,
  LayoutGrid,
} from 'lucide-react';
import { useFleet } from '@/context/FleetContext';

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export default function Sidebar({ isOpen = false, onClose }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { currentUser, systemSettings } = useFleet();
  const [portalUrl, setPortalUrl] = useState(
    process.env.NEXT_PUBLIC_PORTAL_URL || 'http://localhost:3000'
  );

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_PORTAL_URL) {
      setPortalUrl(process.env.NEXT_PUBLIC_PORTAL_URL);
    } else if (typeof window !== 'undefined' && window.location.hostname) {
      setPortalUrl(`${window.location.protocol}//${window.location.hostname}:3000`);
    }
  }, []);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // proceed with client cleanup regardless
    }
    localStorage.removeItem('fleet_token');
    localStorage.removeItem('fleet_user');
    router.replace('/login');
  };

  const navLinks = [
    { href: '/', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/vehicles', label: 'Fleet Registry', icon: Car },
    { href: '/drivers', label: 'Driver Management', icon: User },
    { href: '/trips', label: 'Trip Dispatch', icon: Navigation },
    { href: '/maintenance', label: 'Maintenance & Parts', icon: Wrench },
    { href: '/fuel', label: 'Fuel Tracking', icon: Fuel },
    { href: '/reports', label: 'Performance Reports', icon: FileText },
    { href: '/logs', label: 'Activity Logs', icon: History },
    { href: '/settings', label: 'Admin Settings', icon: Settings },
  ];

  const displayName = currentUser?.name || systemSettings.adminName || 'Fleet User';
  const displaySub = currentUser?.role
    ? `${currentUser.role} • ${systemSettings.adminBranch}`
    : systemSettings.adminBranch;

  return (
    <aside className={`sidebar ${isOpen ? 'open' : ''} no-print`}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', overflowY: 'auto' }}>
        {/* Brand Logo Header */}
        <div className="brand-header" style={{ position: 'relative' }}>
          <div className="brand-icon">
            <img
              src="/logo.png"
              alt="DVLA Logo"
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          </div>
          <div className="brand-title">
            <h1>DVLA Fleet</h1>
            <p>Fleet Management</p>
          </div>
          {onClose && (
            <button
              type="button"
              className="mobile-close-btn"
              onClick={onClose}
              style={{
                position: 'absolute',
                right: '0',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                display: 'none',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '4px',
              }}
              title="Close Menu"
            >
              <X style={{ height: '20px', width: '20px' }} />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="nav-links">
          <div className="nav-section-label">Fleet Operations</div>
          {navLinks.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={`nav-button ${active ? 'active' : ''}`}
              >
                <Icon style={{ height: '18px', width: '18px', flexShrink: 0 }} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Sidebar Footer Info */}
      <div className="sidebar-footer">
        <div className="user-profile">
          <div className="user-avatar">
            <User style={{ height: '17px', width: '17px' }} />
          </div>
          <div className="user-info" style={{ minWidth: 0 }}>
            <p style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {displayName}
            </p>
            <span
              style={{
                display: 'block',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={displaySub}
            >
              {displaySub}
            </span>
          </div>
        </div>

        <a href={portalUrl} className="sidebar-portal-link">
          <LayoutGrid style={{ height: '15px', width: '15px' }} />
          <span>All DVLA Apps</span>
        </a>

        <button type="button" onClick={handleLogout} className="sidebar-logout-btn">
          <LogOut style={{ height: '15px', width: '15px' }} />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
}
