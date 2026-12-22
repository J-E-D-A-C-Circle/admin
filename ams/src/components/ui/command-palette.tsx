'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  LayoutDashboard,
  Package,
  PlusCircle,
  ArrowRightLeft,
  FileSpreadsheet,
  ClipboardCheck,
  FileText,
  MapPin,
  Settings,
  X,
  History,
  Layers,
  Loader2,
  ArrowUpRight,
} from 'lucide-react';
import { api } from '@/lib/api';

interface CommandItem {
  id: string;
  title: string;
  subtitle?: string;
  category: string;
  icon: React.ComponentType<{ className?: string }>;
  href: string;
  keywords?: string[];
  roles?: string[];
  badge?: string;
}

const COMMANDS: CommandItem[] = [
  { id: 'dash', title: 'Dashboard & KPI Overview', category: 'Navigation', icon: LayoutDashboard, href: '/dashboard', keywords: ['home', 'analytics', 'kpi'] },
  { id: 'assets', title: 'Asset Registry & Search', category: 'Assets', icon: Package, href: '/assets', keywords: ['inventory', 'list', 'filter'] },
  { id: 'register', title: 'Register New Asset', category: 'Assets', icon: PlusCircle, href: '/assets/register', keywords: ['add', 'new', 'create'], roles: ['Super Admin', 'Asset Officer'] },
  { id: 'transfers', title: 'Asset Transfers & Relocations', category: 'Operations', icon: ArrowRightLeft, href: '/transfers', keywords: ['move', 'station', 'assign', 'waybill'] },
  { id: 'import', title: 'Batch CSV Asset Import', category: 'Operations', icon: FileSpreadsheet, href: '/import', keywords: ['upload', 'bulk', 'excel'], roles: ['Super Admin', 'Asset Officer'] },
  { id: 'verifications', title: 'Physical Audit Verifications', category: 'Audit', icon: ClipboardCheck, href: '/verifications', keywords: ['scan', 'barcode', 'check', 'campaign'] },
  { id: 'audit-logs', title: 'System Audit Trail', category: 'Audit', icon: History, href: '/audit-logs', keywords: ['logs', 'history', 'security'], roles: ['Super Admin', 'Auditor'] },
  { id: 'reports', title: 'Executive Reports, Compliance & Valuation', category: 'Reports', icon: FileText, href: '/reports', keywords: ['export', 'depreciation', 'pdf', 'compliance', 'capex'] },
  { id: 'map', title: 'Regional Distribution Map', category: 'Navigation', icon: MapPin, href: '/map', keywords: ['stations', 'regions', 'geography', 'gis'] },
  { id: 'settings', title: 'Account & Authority Settings', category: 'Administration', icon: Settings, href: '/settings', keywords: ['config', 'password', 'users', 'profile'] },
  { id: 'cms', title: 'CMS — Categories, Stations & Staff', category: 'Administration', icon: Layers, href: '/settings/lookups', keywords: ['cms', 'categories', 'subcategories', 'stations', 'regions', 'departments', 'employees', 'clearance'], roles: ['Super Admin'] },
];

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState('');
  const [selectedIndex, setSelectedIndex] = React.useState(0);
  const [userRole, setUserRole] = React.useState<string>('');
  const [liveAssets, setLiveAssets] = React.useState<any[]>([]);
  const [searchingAssets, setSearchingAssets] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const u = localStorage.getItem('dams_user');
      if (u) setUserRole(JSON.parse(u).role || '');
    } catch {}
  }, [open]);

  // Reset search when closing
  React.useEffect(() => {
    if (!open) {
      setQuery('');
      setLiveAssets([]);
      setSelectedIndex(0);
    }
  }, [open]);

  // Debounced live global asset search
  React.useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setLiveAssets([]);
      setSearchingAssets(false);
      return;
    }

    let cancelled = false;
    setSearchingAssets(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.getAssets({ search: trimmed, limit: 8 });
        if (!cancelled) {
          setLiveAssets(res.data || []);
        }
      } catch {
        if (!cancelled) setLiveAssets([]);
      } finally {
        if (!cancelled) setSearchingAssets(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  const roleFilteredCommands = React.useMemo(() => {
    return COMMANDS.filter((item) => !item.roles || (userRole && item.roles.includes(userRole)));
  }, [userRole]);

  const filteredNav = React.useMemo(() => {
    if (!query.trim()) return roleFilteredCommands;
    const q = query.toLowerCase();
    return roleFilteredCommands.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.keywords?.some((k) => k.includes(q))
    );
  }, [query, roleFilteredCommands]);

  const assetItems: CommandItem[] = React.useMemo(
    () =>
      liveAssets.map((a) => ({
        id: `asset-${a.assetId}`,
        title: a.name,
        subtitle: `${a.assetId} • ${a.stationName || 'Unassigned Station'}${a.serialNumber ? ` • S/N: ${a.serialNumber}` : ''}`,
        category: 'Live Asset',
        icon: Package,
        href: `/assets/${encodeURIComponent(a.assetId)}`,
        badge: a.status?.replace('_', ' '),
      })),
    [liveAssets]
  );

  const combinedItems = React.useMemo(() => [...assetItems, ...filteredNav], [assetItems, filteredNav]);

  React.useEffect(() => {
    setSelectedIndex(0);
  }, [query, liveAssets.length]);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
      if (!open) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        onOpenChange(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % (combinedItems.length || 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + (combinedItems.length || 1)) % (combinedItems.length || 1));
      } else if (e.key === 'Enter' && combinedItems[selectedIndex]) {
        e.preventDefault();
        router.push(combinedItems[selectedIndex].href);
        onOpenChange(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, combinedItems, selectedIndex, router, onOpenChange]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-150">
      <div className="fixed inset-0" onClick={() => onOpenChange(false)} />
      <div className="relative w-full max-w-xl bg-slate-900 border border-slate-700/80 rounded-xl shadow-2xl overflow-hidden z-10 flex flex-col">
        {/* Search header */}
        <div className="flex items-center px-4 border-b border-slate-800 bg-slate-950/40">
          {searchingAssets ? (
            <Loader2 className="w-4 h-4 text-amber-400 mr-3 animate-spin shrink-0" />
          ) : (
            <Search className="w-4 h-4 text-slate-400 mr-3 shrink-0" />
          )}
          <input
            autoFocus
            type="text"
            placeholder="Search assets (ID, name, serial, station) or jump to any page..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full py-3.5 bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="p-1 rounded text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-96 overflow-y-auto p-2 space-y-2">
          {assetItems.length > 0 && (
            <div>
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                Matching Assets ({assetItems.length})
              </div>
              <div className="space-y-0.5">
                {assetItems.map((item, idx) => {
                  const isSelected = idx === selectedIndex;
                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        router.push(item.href);
                        onOpenChange(false);
                      }}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      className={`flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                        isSelected ? 'bg-amber-500/15 text-amber-300' : 'text-slate-300 hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center space-x-3 min-w-0">
                        <Package className={`w-4 h-4 shrink-0 ${isSelected ? 'text-amber-400' : 'text-slate-400'}`} />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{item.title}</div>
                          <div className="text-[11px] font-mono text-slate-400 truncate">{item.subtitle}</div>
                        </div>
                      </div>
                      <div className="flex items-center space-x-2 shrink-0 ml-2">
                        {item.badge && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                            {item.badge}
                          </span>
                        )}
                        <ArrowUpRight className="w-3.5 h-3.5 text-slate-500" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {filteredNav.length > 0 && (
            <div>
              {assetItems.length > 0 && (
                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-t border-slate-800 pt-2">
                  Navigation &amp; Tools
                </div>
              )}
              <div className="space-y-0.5">
                {filteredNav.map((item, navIdx) => {
                  const combinedIdx = assetItems.length + navIdx;
                  const Icon = item.icon;
                  const isSelected = combinedIdx === selectedIndex;
                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        router.push(item.href);
                        onOpenChange(false);
                      }}
                      onMouseEnter={() => setSelectedIndex(combinedIdx)}
                      className={`flex items-center justify-between px-3 py-2.5 rounded-lg cursor-pointer transition-colors ${
                        isSelected ? 'bg-amber-500/15 text-amber-300' : 'text-slate-300 hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center space-x-3">
                        <Icon className={`w-4 h-4 ${isSelected ? 'text-amber-400' : 'text-slate-400'}`} />
                        <span className="text-sm font-medium">{item.title}</span>
                      </div>
                      <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                        {item.category}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {combinedItems.length === 0 && !searchingAssets && (
            <div className="p-6 text-center text-xs text-slate-500">
              No matching assets or pages found for &ldquo;{query}&rdquo;.
            </div>
          )}
        </div>

        {/* Footer shortcuts */}
        <div className="flex items-center justify-between px-4 py-2 border-t border-slate-800 bg-slate-950/60 text-[11px] text-slate-500">
          <span>
            Navigate with <kbd className="px-1 py-0.5 bg-slate-800 text-slate-300 rounded font-mono text-[10px]">↑</kbd>{' '}
            <kbd className="px-1 py-0.5 bg-slate-800 text-slate-300 rounded font-mono text-[10px]">↓</kbd>
          </span>
          <span>
            Open with <kbd className="px-1.5 py-0.5 bg-slate-800 text-slate-300 rounded font-mono text-[10px]">↵</kbd>
          </span>
        </div>
      </div>
    </div>
  );
}
