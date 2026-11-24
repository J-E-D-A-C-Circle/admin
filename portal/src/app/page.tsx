'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import Image from 'next/image';
import {
  Package,
  Mail,
  Car,
  ArrowUpRight,
  Clock,
  Search,
  RefreshCw,
  X,
} from 'lucide-react';

interface ServiceDetail {
  online: boolean;
  latency: number;
}

interface ServiceStatus {
  ams: boolean | null;
  ems: boolean | null;
  fleet: boolean | null;
  details?: {
    ams: ServiceDetail;
    ems: ServiceDetail;
    fleet: ServiceDetail;
  };
}

export default function CentralPortal() {
  const [, setStatus] = useState<ServiceStatus>({
    ams: null,
    ems: null,
    fleet: null,
  });
  const [currentTime, setCurrentTime] = useState<string>('');
  const [currentDate, setCurrentDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [host, setHost] = useState('localhost');
  const searchInputRef = useRef<HTMLInputElement>(null);

  const fetchStatus = async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setStatus({
          ams: data.ams,
          ems: data.ems,
          fleet: data.fleet,
          details: data.details,
        });
        setIsRefreshing(false);
        return;
      }
    } catch {
      // Browser direct fallback
    }

    const currentHost = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
    const checkClient = async (url: string) => {
      const start = Date.now();
      try {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 2000);
        await fetch(url, { mode: 'no-cors', signal: ctrl.signal });
        clearTimeout(tid);
        return { online: true, latency: Math.max(2, Date.now() - start) };
      } catch {
        return { online: false, latency: 0 };
      }
    };

    const [amsRes, emsRes, fleetRes] = await Promise.all([
      checkClient(`http://${currentHost}:3001`),
      checkClient(`http://${currentHost}:3002`),
      checkClient(`http://${currentHost}:3003`),
    ]);

    setStatus({
      ams: amsRes.online,
      ems: emsRes.online,
      fleet: fleetRes.online,
      details: {
        ams: amsRes,
        ems: emsRes,
        fleet: fleetRes,
      },
    });
    setIsRefreshing(false);
  };

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hostname) {
      setHost(window.location.hostname);
    }
    fetchStatus();
    const interval = setInterval(fetchStatus, 10000);

    const updateClock = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          timeZone: 'Africa/Accra',
        })
      );
      setCurrentDate(
        now.toLocaleDateString('en-GB', {
          weekday: 'short',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          timeZone: 'Africa/Accra',
        })
      );
    };
    updateClock();
    const clockInterval = setInterval(updateClock, 1000);

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearInterval(interval);
      clearInterval(clockInterval);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const modules = [
    {
      id: 'ams',
      title: 'Asset Management System',
      acronym: 'AMS',
      url: `http://${host}:3001`,
      icon: Package,
      accentBar: 'from-emerald-600 via-emerald-500 to-teal-500',
      borderHover: 'hover:border-emerald-500/40',
      orbBg: 'bg-emerald-500/10',
      ringStroke: 'border-emerald-500/15',
      iconSurface: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/15',
      iconHover: 'group-hover:bg-emerald-600 group-hover:text-white group-hover:ring-emerald-600',
      ctaSurface:
        'bg-zinc-950 text-white group-hover:bg-emerald-700 shadow-[0_8px_20px_-10px_rgba(9,9,11,0.45)] group-hover:shadow-[0_12px_24px_-10px_rgba(4,120,87,0.55)]',
      ctaBadge: 'bg-white/15 text-white',
    },
    {
      id: 'ems',
      title: 'Ghana Post Tracking',
      acronym: 'EMS',
      url: `http://${host}:3002`,
      icon: Mail,
      accentBar: 'from-teal-600 via-cyan-500 to-sky-500',
      borderHover: 'hover:border-teal-500/40',
      orbBg: 'bg-cyan-500/10',
      ringStroke: 'border-cyan-500/15',
      iconSurface: 'bg-teal-50 text-teal-700 ring-1 ring-teal-600/15',
      iconHover: 'group-hover:bg-teal-600 group-hover:text-white group-hover:ring-teal-600',
      ctaSurface:
        'bg-zinc-950 text-white group-hover:bg-teal-700 shadow-[0_8px_20px_-10px_rgba(9,9,11,0.45)] group-hover:shadow-[0_12px_24px_-10px_rgba(15,118,110,0.55)]',
      ctaBadge: 'bg-white/15 text-white',
    },
    {
      id: 'fleet',
      title: 'Fleet Management System',
      acronym: 'FMS',
      url: `http://${host}:3003`,
      icon: Car,
      accentBar: 'from-blue-700 via-indigo-600 to-blue-500',
      borderHover: 'hover:border-blue-500/40',
      orbBg: 'bg-blue-500/10',
      ringStroke: 'border-blue-500/15',
      iconSurface: 'bg-blue-50 text-blue-700 ring-1 ring-blue-600/15',
      iconHover: 'group-hover:bg-blue-700 group-hover:text-white group-hover:ring-blue-700',
      ctaSurface:
        'bg-zinc-950 text-white group-hover:bg-blue-700 shadow-[0_8px_20px_-10px_rgba(9,9,11,0.45)] group-hover:shadow-[0_12px_24px_-10px_rgba(29,78,216,0.55)]',
      ctaBadge: 'bg-white/15 text-white',
    },
  ];

  const filteredModules = useMemo(() => {
    if (!searchQuery.trim()) return modules;
    const q = searchQuery.toLowerCase();
    return modules.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.acronym.toLowerCase().includes(q)
    );
  }, [searchQuery, host]);

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-zinc-950 flex flex-col justify-between relative overflow-x-hidden selection:bg-emerald-100 selection:text-emerald-950">
      {/* Precision Sovereign Top Hairline */}
      <div className="fixed top-0 left-0 right-0 h-[3px] ghana-hairline z-[60]" />

      {/* Architectural Backdrop */}
      <div className="fixed inset-0 bg-architectural-grid pointer-events-none z-0" />
      <div className="fixed inset-0 bg-studio-ambient pointer-events-none z-0" />

      <div className="relative z-10 flex flex-col min-h-screen">
        {/* FLOATING GLASS NAVIGATION BAR */}
        <header className="w-full bg-white/75 backdrop-blur-2xl border-b border-zinc-900/[0.06] sticky top-[3px] z-50">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 h-[72px] flex items-center justify-between gap-4">
            {/* Brand Identity */}
            <div className="flex items-center gap-3.5">
              <div className="relative w-12 h-12 flex items-center justify-center p-0 overflow-hidden rounded-2xl bg-white border border-zinc-200/80 shadow-[0_2px_10px_-3px_rgba(9,9,11,0.08)] shrink-0">
                <Image
                  src="/logo.png"
                  alt="DVLA Official Emblem"
                  width={140}
                  height={140}
                  className="h-full w-full object-contain scale-[1.18]"
                  priority
                />
              </div>
              <div className="flex flex-col">
                <span className="font-extrabold text-[15px] sm:text-base tracking-[-0.02em] text-black leading-tight">
                  DVLA Administration Portal
                </span>
                <span className="text-[11px] font-medium text-zinc-500 tracking-[0.02em] mt-0.5">
                  Driver &amp; Vehicle Licensing Authority &bull; Ghana
                </span>
              </div>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-2.5">
              {currentTime && (
                <div className="hidden md:flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/90 border border-zinc-200/80 text-xs text-zinc-600 shadow-[0_1px_3px_rgba(9,9,11,0.04)] tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-emerald-700" />
                  <span className="font-medium text-zinc-500">{currentDate}</span>
                  <span className="w-1 h-1 rounded-full bg-zinc-300" />
                  <span className="font-bold text-black">{currentTime} GMT</span>
                </div>
              )}

              <button
                onClick={fetchStatus}
                disabled={isRefreshing}
                title="Refresh"
                className="w-9 h-9 rounded-full bg-white/90 border border-zinc-200/80 text-zinc-500 hover:text-black hover:border-zinc-300 hover:bg-white shadow-[0_1px_3px_rgba(9,9,11,0.04)] flex items-center justify-center transition-all cursor-pointer active:scale-95"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-emerald-700' : ''}`}
                />
              </button>
            </div>
          </div>
        </header>

        {/* HERO & SEARCH */}
        <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-16 sm:pt-20 pb-8 w-full flex flex-col items-center text-center animate-fade-up">
          <h1 className="text-4xl sm:text-5xl lg:text-[56px] font-extrabold tracking-[-0.04em] text-black mb-4 max-w-3xl leading-[1.06]">
            DVLA Administration Portal
          </h1>

          <p className="text-zinc-600 text-[15px] sm:text-[17px] max-w-xl leading-relaxed font-normal mb-9">
            Access and manage DVLA assets, Ghana Post tracking, and fleet operations in one place.
          </p>

          {/* Sculpted Pill Search Bar */}
          <div className="w-full max-w-xl relative">
            <div className="portal-search relative flex items-center rounded-2xl bg-white border border-zinc-200/90 focus-within:border-emerald-600/60 transition-all duration-200">
              <Search className="absolute left-4 w-[18px] h-[18px] text-zinc-400 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-12 pr-12 py-4 rounded-2xl bg-transparent text-[15px] text-black placeholder-zinc-400 focus:outline-none"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-3 w-7 h-7 rounded-full bg-zinc-100 hover:bg-zinc-200 text-zinc-500 hover:text-black flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </section>

        {/* WORKSPACE BENTO CARDS */}
        <main className="max-w-6xl mx-auto px-5 sm:px-8 pt-6 pb-16 w-full flex-1 flex flex-col justify-center">
          {filteredModules.length === 0 ? (
            <div className="max-w-md mx-auto w-full p-12 text-center rounded-[28px] bg-white border border-zinc-200/80 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-zinc-100 text-zinc-400 flex items-center justify-center mx-auto mb-4">
                <Search className="w-5 h-5" />
              </div>
              <p className="text-base font-bold text-black">No matching systems found</p>
              <p className="text-xs text-zinc-500 mt-1.5">
                Try searching for &quot;Asset&quot;, &quot;Ghana Post&quot;, or &quot;Fleet&quot;.
              </p>
              <button
                onClick={() => setSearchQuery('')}
                className="mt-5 px-5 py-2.5 rounded-xl bg-black hover:bg-zinc-800 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                Clear Search
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-7">
              {filteredModules.map((mod, idx) => {
                const IconComponent = mod.icon;
                return (
                  <a
                    key={mod.id}
                    href={mod.url}
                    style={{ animationDelay: `${idx * 70}ms` }}
                    className={`portal-card animate-fade-up group relative rounded-[28px] border border-zinc-200/80 ${mod.borderHover} p-7 sm:p-8 flex flex-col justify-between min-h-[236px] overflow-hidden cursor-pointer`}
                  >
                    {/* Precision top accent edge */}
                    <div
                      className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${mod.accentBar} opacity-90 group-hover:h-1.5 transition-all duration-300`}
                    />

                    {/* Subtle Architectural Corner Motif */}
                    <div
                      className={`pointer-events-none absolute -top-12 -right-12 w-36 h-36 rounded-full ${mod.orbBg} blur-2xl opacity-60 group-hover:opacity-100 group-hover:scale-125 transition-all duration-500`}
                    />
                    <div
                      className={`pointer-events-none absolute -top-8 -right-8 w-28 h-28 rounded-full border ${mod.ringStroke} group-hover:scale-110 transition-transform duration-500`}
                    />

                    {/* Header Row: Icon directly next to Title */}
                    <div className="relative z-10 flex items-center gap-4 pt-2">
                      <div
                        className={`w-14 h-14 shrink-0 rounded-2xl ${mod.iconSurface} ${mod.iconHover} flex items-center justify-center transition-all duration-300 shadow-[0_4px_12px_-4px_rgba(9,9,11,0.08)]`}
                      >
                        <IconComponent className="w-6 h-6 transition-transform duration-300 group-hover:scale-110" />
                      </div>
                      <h2 className="text-[21px] sm:text-[22px] font-extrabold tracking-[-0.025em] text-black leading-[1.2]">
                        {mod.title}
                      </h2>
                    </div>

                    {/* Subtle Architectural Divider */}
                    <div className="relative z-10 my-6 h-px w-full bg-gradient-to-r from-zinc-200/80 via-zinc-200/40 to-transparent" />

                    {/* Sleek CTA Button */}
                    <div
                      className={`relative z-10 inline-flex items-center justify-between w-full py-3.5 pl-5 pr-3.5 rounded-2xl font-bold text-sm tracking-[-0.01em] ${mod.ctaSurface} transition-all duration-300`}
                    >
                      <span>Visit {mod.acronym}</span>
                      <span
                        className={`w-8 h-8 rounded-xl ${mod.ctaBadge} flex items-center justify-center transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5`}
                      >
                        <ArrowUpRight className="w-4 h-4" />
                      </span>
                    </div>
                  </a>
                );
              })}
            </div>
          )}
        </main>

        {/* ARCHITECTURAL FOOTER */}
        <footer className="w-full bg-white/80 backdrop-blur-xl border-t border-zinc-900/[0.06] py-7">
          <div className="max-w-6xl mx-auto px-5 sm:px-8">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pb-5 border-b border-zinc-200/60">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 p-0 overflow-hidden rounded-xl bg-white border border-zinc-200/80 flex items-center justify-center shrink-0">
                  <Image
                    src="/logo.png"
                    alt="DVLA Logo"
                    width={120}
                    height={120}
                    className="h-full w-full object-contain scale-[1.18]"
                  />
                </div>
                <div className="text-left">
                  <p className="text-xs font-extrabold text-black tracking-[-0.01em]">
                    Driver and Vehicle Licensing Authority (DVLA)
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Republic of Ghana &bull; National Headquarters, Cantonments, Accra
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 text-xs font-medium text-zinc-600">
                <a
                  href="mailto:itsupport@dvla.gov.gh"
                  className="px-3.5 py-1.5 rounded-full bg-zinc-100/80 hover:bg-zinc-200/70 text-zinc-700 hover:text-black transition-colors"
                >
                  IT Support: itsupport@dvla.gov.gh
                </a>
              </div>
            </div>

            <div className="text-center sm:text-left text-[11px] text-zinc-400 pt-4 font-medium">
              &copy; {new Date().getFullYear()} Driver &amp; Vehicle Licensing Authority. All Rights Reserved.
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
