'use client';

import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import Link from 'next/link';
import { LogoSpinner } from '@/components/ui/logo-spinner';
import {
  Package,
  CheckCircle,
  AlertTriangle,
  FileMinus,
  TrendingUp,
  Loader2,
  Bell,
  Wrench,
  ClipboardCheck,
  QrCode,
  ArrowRightLeft,
  FileSpreadsheet,
  X,
  FileText,
  PlusCircle,
  Clock,
  ArrowUpRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Sector,
  CartesianGrid,
} from 'recharts';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';

export default function DashboardPage() {
  const [data, setData] = useState<any>(null);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [ageCategory, setAgeCategory] = useState('all');
  const [activeCategoryIndex, setActiveCategoryIndex] = useState(-1);
  const [activeTab, setActiveTab] = useState('overview');

  const [showOverdueModal, setShowOverdueModal] = useState(false);
  const [overdueAssets, setOverdueAssets] = useState<any[]>([]);
  const [overdueLoading, setOverdueLoading] = useState(false);

  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [userRole, setUserRole] = useState<string>('');

  const canWrite = userRole === 'Super Admin' || userRole === 'Asset Officer';

  const loadData = async () => {
    try {
      const [dash, notifs] = await Promise.all([
        api.getDashboard(),
        api.getNotifications(),
      ]);
      setData(dash);
      setNotifications(notifs.slice(0, 5));
    } catch (err: any) {
      setError(err.message || 'Error loading dashboard metrics.');
    } finally {
      setLoading(false);
    }
  };

  const loadLeaderboard = async () => {
    setLeaderboardLoading(true);
    try {
      const lb = await api.getActivityLeaderboard();
      setLeaderboard(lb);
    } catch (err) {
      console.error('Error loading leaderboard:', err);
    } finally {
      setLeaderboardLoading(false);
    }
  };

  useEffect(() => {
    try {
      const u = localStorage.getItem('dams_user');
      if (u) setUserRole(JSON.parse(u).role || '');
    } catch {}
    loadData();
    loadLeaderboard();
  }, []);

  const openOverdueModal = async () => {
    setShowOverdueModal(true);
    setOverdueLoading(true);
    try {
      const list = await api.getDueVerifications();
      setOverdueAssets(list);
    } catch (err) {
      console.error('Error fetching overdue verifications:', err);
    } finally {
      setOverdueLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-96 flex-col items-center justify-center">
        <LogoSpinner size="lg" label="Loading executive metrics..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 bg-red-950/40 border border-red-900/50 text-red-200 rounded-2xl text-sm font-medium">
        {error}
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const charts = data?.charts || {};

  const kpiCards = [
    {
      title: 'Total Assets',
      value: kpis.total,
      subtitle: 'Recorded inventory',
      icon: Package,
      badge: 'Registry',
      variant: 'gold' as const,
      accentBar: 'bg-emerald-600',
      iconColor: 'text-emerald-600 bg-emerald-500/10 border-emerald-500/20',
    },
    {
      title: 'Active Assets',
      value: kpis.active,
      subtitle: `${kpis.total ? ((kpis.active / kpis.total) * 100).toFixed(0) : 0}% operational`,
      icon: CheckCircle,
      badge: 'In Service',
      variant: 'success' as const,
      accentBar: 'bg-teal-500',
      iconColor: 'text-teal-600 bg-teal-500/10 border-teal-500/20',
    },
    {
      title: 'Under Maintenance',
      value: kpis.underMaintenance,
      subtitle: 'Repairs & inspection',
      icon: Wrench,
      badge: 'Servicing',
      variant: 'info' as const,
      accentBar: 'bg-blue-600',
      iconColor: 'text-blue-600 bg-blue-500/10 border-blue-500/20',
    },
    {
      title: 'Auctioned Assets',
      value: kpis.auctioned ?? 0,
      subtitle: 'Disposed via auction',
      icon: AlertTriangle,
      badge: 'Auctioned',
      variant: 'warning' as const,
      accentBar: 'bg-amber-500',
      iconColor: 'text-amber-600 bg-amber-500/10 border-amber-500/20',
    },
    {
      title: 'Damaged Assets',
      value: kpis.damaged,
      subtitle: 'Decommission review',
      icon: FileMinus,
      badge: 'Critical',
      variant: 'destructive' as const,
      accentBar: 'bg-rose-600',
      iconColor: 'text-rose-600 bg-rose-500/10 border-rose-500/20',
    },
    {
      title: 'Audit Reminders',
      value: kpis.overdueVerifications,
      subtitle: 'Pending >90 days',
      icon: ClipboardCheck,
      badge: kpis.overdueVerifications > 0 ? 'Overdue' : 'Compliant',
      variant: kpis.overdueVerifications > 0 ? ('destructive' as const) : ('secondary' as const),
      accentBar: kpis.overdueVerifications > 0 ? 'bg-rose-600' : 'bg-slate-400',
      iconColor:
        kpis.overdueVerifications > 0
          ? 'text-rose-600 bg-rose-500/10 border-rose-500/20'
          : 'text-slate-500 bg-slate-500/10 border-slate-500/20',
      onClick: kpis.overdueVerifications > 0 ? openOverdueModal : undefined,
    },
  ];

  const COLORS = [
    '#047857',
    '#0d9488',
    '#2563eb',
    '#d97706',
    '#7c3aed',
    '#0891b2',
    '#ea580c',
    '#4f46e5',
    '#db2777',
    '#e11d48',
  ];

  const renderActiveShape = (props: any) => {
    const { cx, cy, innerRadius, outerRadius, startAngle, endAngle, fill } = props;
    return (
      <g>
        <Sector
          cx={cx}
          cy={cy}
          innerRadius={innerRadius - 3}
          outerRadius={outerRadius + 7}
          startAngle={startAngle}
          endAngle={endAngle}
          fill={fill}
        />
      </g>
    );
  };

  const totalCategoryAssets =
    charts.assetsByCategory?.reduce((acc: number, item: any) => acc + item.value, 0) || 0;

  const CustomPieTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const pData = payload[0].payload;
      const index = charts.assetsByCategory?.findIndex((c: any) => c.name === pData.name) ?? -1;
      const color = payload[0].color || (index >= 0 ? COLORS[index % COLORS.length] : '#047857');
      const pct =
        totalCategoryAssets > 0 ? ((pData.value / totalCategoryAssets) * 100).toFixed(1) : '0';
      return (
        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl shadow-xl text-xs space-y-1.5 min-w-[155px] pointer-events-none">
          <div className="flex items-center space-x-2">
            <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
            <span className="font-bold text-white">{pData.name}</span>
          </div>
          <div className="border-t border-slate-800/80 my-1.5" />
          <div className="flex items-center justify-between space-x-6 text-[11px]">
            <span className="text-slate-400">Count:</span>
            <span className="font-bold text-slate-100 tabular-nums">{pData.value}</span>
          </div>
          <div className="flex items-center justify-between space-x-6 text-[11px]">
            <span className="text-slate-400">Share:</span>
            <span className="font-bold text-emerald-500 tabular-nums">{pct}%</span>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-7">
      {/* Executive Page Header */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.03em] text-white">
              Executive Dashboard
            </h1>
            <Badge variant="gold" className="text-[11px] font-bold px-2.5 py-0.5">
              Live Registry
            </Badge>
          </div>
          <p className="text-sm text-slate-400 mt-1.5">
            National DVLA asset distribution, valuation overview, and audit compliance metrics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canWrite && (
            <Link href="/assets/register">
              <Button variant="gold" size="sm">
                <PlusCircle className="w-4 h-4 mr-1.5" />
                <span>Register Asset</span>
              </Button>
            </Link>
          )}
          <Link href="/verifications">
            <Button variant="outline" size="sm">
              <QrCode className="w-4 h-4 mr-1.5 text-amber-500" />
              <span>Audit Scanner</span>
            </Button>
          </Link>
          <Link href="/reports">
            <Button variant="secondary" size="sm">
              <FileText className="w-4 h-4 mr-1.5 text-slate-400" />
              <span>Export Reports</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Tabs Navigation */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="mb-5">
          <TabsTrigger value="overview">Overview KPIs</TabsTrigger>
          <TabsTrigger value="regional">Regional &amp; Categories</TabsTrigger>
          <TabsTrigger value="age">Age &amp; Depreciation</TabsTrigger>
          <TabsTrigger value="activity">Leaderboard &amp; Alerts</TabsTrigger>
        </TabsList>

        {/* Tab 1: Overview KPIs */}
        <TabsContent value="overview" className="space-y-6 mt-0">
          {/* 6-Column Bento KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            {kpiCards.map((kpi, idx) => {
              const Icon = kpi.icon;
              return (
                <Card
                  key={idx}
                  onClick={kpi.onClick}
                  className={`relative overflow-hidden p-5 flex flex-col justify-between group ${
                    kpi.onClick ? 'cursor-pointer hover:-translate-y-0.5' : 'hover:-translate-y-0.5'
                  }`}
                >
                  <div className={`absolute top-0 left-0 right-0 h-[3px] ${kpi.accentBar} opacity-85`} />
                  <div className="flex items-start justify-between">
                    <div className={`p-2.5 rounded-xl border ${kpi.iconColor}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <Badge variant={kpi.variant} className="text-[10px] px-2 py-0.5">
                      {kpi.badge}
                    </Badge>
                  </div>
                  <div className="mt-5">
                    <p className="text-xs font-semibold text-slate-400">{kpi.title}</p>
                    <h3 className="text-3xl font-extrabold text-white tracking-[-0.03em] tabular-nums mt-1">
                      {kpi.value?.toLocaleString() ?? '—'}
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-1.5 font-medium">{kpi.subtitle}</p>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Quick Action Bento Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Link href="/verifications">
              <Card className="p-5 hover:-translate-y-1 transition-all flex items-center justify-between gap-4 group cursor-pointer">
                <div className="flex items-center space-x-4">
                  <div className="p-3 bg-indigo-500/10 border border-indigo-500/20 text-indigo-500 rounded-2xl group-hover:scale-105 transition-transform">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Scan &amp; Verify</h3>
                    <p className="text-xs text-slate-400 mt-0.5">Physical asset barcode &amp; QR scanner</p>
                  </div>
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-amber-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
              </Card>
            </Link>
            <Link href="/transfers">
              <Card className="p-5 hover:-translate-y-1 transition-all flex items-center justify-between gap-4 group cursor-pointer">
                <div className="flex items-center space-x-4">
                  <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 rounded-2xl group-hover:scale-105 transition-transform">
                    <ArrowRightLeft className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Asset Transfers</h3>
                    <p className="text-xs text-slate-400 mt-0.5">Inter-station &amp; custodian handovers</p>
                  </div>
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-amber-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
              </Card>
            </Link>
            <Link href="/assets">
              <Card className="p-5 hover:-translate-y-1 transition-all flex items-center justify-between gap-4 group cursor-pointer">
                <div className="flex items-center space-x-4">
                  <div className="p-3 bg-blue-500/10 border border-blue-500/20 text-blue-600 rounded-2xl group-hover:scale-105 transition-transform">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Registry &amp; Bulk Actions</h3>
                    <p className="text-xs text-slate-400 mt-0.5">Browse inventory, batch edit &amp; export</p>
                  </div>
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-amber-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
              </Card>
            </Link>
          </div>
        </TabsContent>

        {/* Tab 2: Regional Map & Categories */}
        <TabsContent value="regional" className="space-y-6 mt-0">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="p-6">
              <CardHeader className="p-0 pb-4 border-none">
                <CardTitle>Regional Distribution</CardTitle>
                <CardDescription>
                  Asset distribution across DVLA Regional Operational Directorates
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 pt-2">
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={charts.assetsByRegion}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" vertical={false} />
                      <XAxis dataKey="name" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                      <Tooltip
                        cursor={{ fill: 'rgba(4,120,87,0.08)' }}
                        contentStyle={{
                          backgroundColor: '#0d1322',
                          color: '#f8fafc',
                          borderRadius: '12px',
                          border: '1px solid #1c263b',
                        }}
                        itemStyle={{ color: '#34d399' }}
                        labelStyle={{ color: '#f8fafc', fontWeight: 700 }}
                      />
                      <Bar dataKey="value" fill="#047857" radius={[8, 8, 0, 0]} maxBarSize={38} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card className="p-6">
              <CardHeader className="p-0 pb-4 border-none">
                <CardTitle>Assets by Category</CardTitle>
                <CardDescription>Inventory breakdown by equipment classification</CardDescription>
              </CardHeader>
              <CardContent className="p-0 pt-2">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
                  <div className="sm:col-span-6 relative h-64 flex items-center justify-center">
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-0">
                      <span className="text-3xl font-extrabold text-white tabular-nums leading-none">
                        {totalCategoryAssets}
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-1.5">
                        Total Assets
                      </span>
                    </div>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          activeIndex={activeCategoryIndex}
                          activeShape={renderActiveShape}
                          data={charts.assetsByCategory}
                          cx="50%"
                          cy="50%"
                          innerRadius={64}
                          outerRadius={86}
                          paddingAngle={2}
                          dataKey="value"
                          onMouseEnter={(_, index) => setActiveCategoryIndex(index)}
                          onMouseLeave={() => setActiveCategoryIndex(-1)}
                        >
                          {charts.assetsByCategory?.map((entry: any, index: number) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip content={<CustomPieTooltip />} wrapperStyle={{ zIndex: 50 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="sm:col-span-6 space-y-1.5 max-h-64 overflow-y-auto pr-1">
                    {charts.assetsByCategory?.map((entry: any, index: number) => {
                      const color = COLORS[index % COLORS.length];
                      const pct =
                        totalCategoryAssets > 0
                          ? ((entry.value / totalCategoryAssets) * 100).toFixed(1)
                          : '0.0';
                      const isActive = activeCategoryIndex === index;
                      return (
                        <div
                          key={entry.name}
                          className={`flex items-center justify-between px-3 py-2 rounded-xl border transition-all duration-150 cursor-pointer ${
                            isActive
                              ? 'bg-slate-950 border-slate-700 shadow-xs'
                              : 'bg-transparent border-transparent hover:bg-slate-950/70'
                          }`}
                          onMouseEnter={() => setActiveCategoryIndex(index)}
                          onMouseLeave={() => setActiveCategoryIndex(-1)}
                        >
                          <div className="flex items-center space-x-2.5 min-w-0">
                            <div
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: color }}
                            />
                            <span className="text-xs font-semibold text-slate-200 truncate">
                              {entry.name}
                            </span>
                          </div>
                          <div className="flex items-center space-x-2 text-right shrink-0 tabular-nums">
                            <span className="text-xs font-bold text-slate-100">{entry.value}</span>
                            <span className="text-[10px] text-slate-400 font-medium">{pct}%</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tab 3: Age & Depreciation */}
        <TabsContent value="age" className="space-y-6 mt-0">
          <Card className="p-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-800/70 pb-4">
              <div>
                <CardTitle>Asset Age Distribution &amp; Depreciation</CardTitle>
                <CardDescription>
                  Present active assets grouped into replacement age buckets
                </CardDescription>
              </div>
              <div className="w-full sm:w-52 shrink-0">
                <Select value={ageCategory} onValueChange={setAgeCategory}>
                  <SelectTrigger className="w-full h-9 bg-slate-950 border-slate-800 rounded-xl">
                    <SelectValue placeholder="All Categories" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Categories</SelectItem>
                    {charts.categoriesList?.map((cat: string) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <CardContent className="p-0 pt-5">
              {(() => {
                const ageChartData =
                  charts.assetsByAge?.map((bucket: any) => {
                    let total = 0;
                    charts.categoriesList?.forEach((cat: string) => {
                      total += bucket[cat] || 0;
                    });
                    return { ...bucket, total };
                  }) || [];

                const getAgeBarColor = () => {
                  if (ageCategory === 'all') return '#047857';
                  const index = charts.categoriesList?.indexOf(ageCategory) ?? -1;
                  return index >= 0 ? COLORS[index % COLORS.length] : '#047857';
                };

                return (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={ageChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" vertical={false} />
                        <XAxis dataKey="name" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                        <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                        <Tooltip
                          cursor={{ fill: 'rgba(4,120,87,0.08)' }}
                          contentStyle={{
                            backgroundColor: '#0d1322',
                            color: '#f8fafc',
                            borderRadius: '12px',
                            border: '1px solid #1c263b',
                          }}
                          itemStyle={{ color: '#34d399' }}
                          labelStyle={{ color: '#f8fafc', fontWeight: 700 }}
                        />
                        <Bar
                          dataKey={ageCategory === 'all' ? 'total' : ageCategory}
                          fill={getAgeBarColor()}
                          radius={[8, 8, 0, 0]}
                          maxBarSize={44}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                );
              })()}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: Activity & Alerts */}
        <TabsContent value="activity" className="space-y-6 mt-0">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card className="p-6">
              <CardHeader className="p-0 pb-4 border-none">
                <div className="flex items-center space-x-2">
                  <Bell className="w-4 h-4 text-amber-500" />
                  <CardTitle>System Notifications</CardTitle>
                </div>
                <CardDescription>Recent automated audit alerts and transfer requests</CardDescription>
              </CardHeader>
              <CardContent className="p-0 pt-2 space-y-2.5">
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">No recent alerts logged.</p>
                ) : (
                  notifications.map((notif) => {
                    const inner = (
                      <>
                        <Bell className="w-3.5 h-3.5 text-amber-500 mt-0.5 shrink-0" />
                        <div className="flex-1 overflow-hidden">
                          <p className="break-words leading-relaxed">{notif.message}</p>
                          <span className="text-[10px] text-slate-400 mt-1.5 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {new Date(notif.createdAt).toLocaleDateString()}
                            {notif.assetId && (
                              <span className="ml-2 font-mono text-amber-400">{notif.assetId}</span>
                            )}
                          </span>
                        </div>
                      </>
                    );
                    const cls = `flex items-start space-x-3 p-3.5 rounded-xl border text-xs transition-colors ${
                      notif.isRead
                        ? 'bg-slate-950/60 border-slate-800/60 text-slate-400'
                        : 'bg-slate-950 border-slate-800 text-slate-100 font-semibold'
                    }`;
                    return notif.assetId ? (
                      <Link
                        key={notif.id}
                        href={`/assets/${encodeURIComponent(notif.assetId)}`}
                        className={`${cls} hover:border-amber-500/40`}
                      >
                        {inner}
                      </Link>
                    ) : (
                      <div key={notif.id} className={cls}>
                        {inner}
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card className="p-6">
              <CardHeader className="p-0 pb-4 border-none">
                <div className="flex items-center space-x-2">
                  <TrendingUp className="w-4 h-4 text-emerald-500" />
                  <CardTitle>Top Activity Officers</CardTitle>
                </div>
                <CardDescription>Most active staff members logging verifications and audits</CardDescription>
              </CardHeader>
              <CardContent className="p-0 pt-2">
                {leaderboardLoading ? (
                  <div className="flex h-48 items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
                  </div>
                ) : leaderboard.length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">No activity recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-800/80 text-slate-400 font-bold uppercase text-[10px] tracking-wider">
                          <th className="py-2.5 px-2 text-center w-10">Rank</th>
                          <th className="py-2.5 px-2">Officer</th>
                          <th className="py-2.5 px-2">Role</th>
                          <th className="py-2.5 px-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/50 text-slate-200">
                        {leaderboard.map((user, index) => (
                          <tr key={user.userId} className="transition-colors">
                            <td className="py-3 px-2 text-center font-extrabold text-slate-400">
                              #{index + 1}
                            </td>
                            <td className="py-3 px-2">
                              <div className="font-bold text-slate-100">{user.name}</div>
                              <div className="text-[10px] text-slate-400">
                                {user.stationName || 'National Head Office'}
                              </div>
                            </td>
                            <td className="py-3 px-2">
                              <Badge variant="outline" className="text-[10px] px-2 py-0.5">
                                {user.role}
                              </Badge>
                            </td>
                            <td className="py-3 px-2 text-right font-extrabold text-emerald-500 tabular-nums">
                              {user.actionCount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* Overdue Verifications Modal */}
      {showOverdueModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
          <div className="ams-card bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between p-5 border-b border-slate-800 bg-slate-950/40">
              <div className="flex items-center space-x-2.5 text-rose-500">
                <AlertTriangle className="w-5 h-5" />
                <h2 className="text-base font-bold text-white">Overdue Verification Audits</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowOverdueModal(false)}
                className="text-slate-400 hover:text-white p-1.5 hover:bg-slate-800/60 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              <p className="text-xs text-slate-400 mb-4">
                The following assets have not been verified in the past 90 days. Navigate to Asset Registry to log an audit verification.
              </p>
              {overdueLoading ? (
                <div className="flex h-32 items-center justify-center">
                  <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
                </div>
              ) : overdueAssets.length === 0 ? (
                <p className="text-sm text-slate-400 py-8 text-center">No overdue verifications found.</p>
              ) : (
                <div className="overflow-x-auto border border-slate-800 rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 font-bold uppercase text-[10px]">
                        <th className="py-3 px-4">Asset ID</th>
                        <th className="py-3 px-4">Asset Name</th>
                        <th className="py-3 px-4">Station</th>
                        <th className="py-3 px-4">Last Verified</th>
                        <th className="py-3 px-4 text-right">Days Overdue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-slate-300">
                      {overdueAssets.map((asset) => (
                        <tr key={asset.assetId}>
                          <td className="py-3 px-4 font-mono font-bold text-rose-500">{asset.assetId}</td>
                          <td className="py-3 px-4 font-semibold text-slate-100">{asset.name}</td>
                          <td className="py-3 px-4">{asset.stationName}</td>
                          <td className="py-3 px-4">{formatDate(asset.lastVerificationDate)}</td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-rose-500 tabular-nums">
                            +{asset.daysOverdue} d
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-800 bg-slate-950/40 flex justify-end">
              <Button variant="outline" size="sm" onClick={() => setShowOverdueModal(false)}>
                Close Window
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
