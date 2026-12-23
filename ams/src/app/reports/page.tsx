'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { LogoSpinner } from '@/components/ui/logo-spinner';
import { formatDate, sanitizeCsvCell } from '@/lib/utils';
import {
  FileBarChart2,
  FileText,
  Download,
  Loader2,
  AlertCircle,
  BarChart3,
  MapPin,
  AlertTriangle,
  Wrench,
  ClipboardCheck,
  Briefcase,
  Eye,
  X,
  TrendingUp,
  CheckCircle2,
  Users,
  Archive,
  Gavel,
  DollarSign,
  Clock,
  ShieldAlert,
  CalendarClock,
  PenTool,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';

const CHART_COLORS = ['#10b981', '#f59e0b', '#38bdf8', '#a855f7', '#ef4444', '#64748b', '#ec4899'];
const STATUS_COLORS: Record<string, string> = {
  Active: '#10b981',
  'Under Maintenance': '#f59e0b',
  Damaged: '#f97316',
  Missing: '#eab308',
  Obsolete: '#64748b',
  Auctioned: '#8b5cf6',
};
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

type ReportType = {
  key: string;
  label: string;
  description: string;
  icon: React.ReactNode;
  color: string;
};

const reportTypes: ReportType[] = [
  {
    key: 'inventory',
    label: 'Inventory Report',
    description: 'Full inventory list by region, station, department, or category.',
    icon: <BarChart3 className="w-6 h-6" />,
    color: 'text-blue-400',
  },
  {
    key: 'movement',
    label: 'Movement / Transfer Report',
    description: 'All asset transfers within a date range.',
    icon: <MapPin className="w-6 h-6" />,
    color: 'text-amber-400',
  },
  {
    key: 'auctioned',
    label: 'Auctioned Assets Report',
    description: 'All assets disposed via auction with optional realised values.',
    icon: <Gavel className="w-6 h-6" />,
    color: 'text-purple-400',
  },
  {
    key: 'valuation',
    label: 'Valuation & Depreciation',
    description: 'Original cost (optional), accumulated depreciation & net book value.',
    icon: <DollarSign className="w-6 h-6" />,
    color: 'text-emerald-400',
  },
  {
    key: 'overdue',
    label: 'Overdue Verifications',
    description: 'Active assets not verified in the last 90 days or never verified.',
    icon: <Clock className="w-6 h-6" />,
    color: 'text-rose-400',
  },
  {
    key: 'custodian',
    label: 'Custodian Accountability',
    description: 'Assigned employee asset custody and unassigned pool inventory.',
    icon: <Users className="w-6 h-6" />,
    color: 'text-sky-400',
  },
  {
    key: 'damaged',
    label: 'Damaged Assets Report',
    description: 'All assets currently marked as Damaged.',
    icon: <Wrench className="w-6 h-6" />,
    color: 'text-orange-400',
  },
  {
    key: 'obsolete',
    label: 'Obsolete & Disposal Report',
    description: 'All obsolete assets, disposal methods, and realised values.',
    icon: <Archive className="w-6 h-6" />,
    color: 'text-slate-400',
  },
  {
    key: 'verification',
    label: 'Verification Report',
    description: 'Summary of all verification exercises by period.',
    icon: <ClipboardCheck className="w-6 h-6" />,
    color: 'text-emerald-400',
  },
  {
    key: 'executive',
    label: 'Executive Summary',
    description: 'High-level KPIs and summary statistics for management.',
    icon: <Briefcase className="w-6 h-6" />,
    color: 'text-purple-400',
  },
  {
    key: 'compliance',
    label: 'Compliance & Replacement Forecast',
    description: 'Expiring warranty, insurance, roadworthy & calibration dates plus CapEx replacement budget.',
    icon: <CalendarClock className="w-6 h-6" />,
    color: 'text-teal-400',
  },
  {
    key: 'signatories',
    label: 'Asset Signatory Sheet',
    description: 'Printable PDF sheet (Asset ID, Serial Number, Asset Name) with Administration & Room Supervisor sign-off.',
    icon: <PenTool className="w-6 h-6" />,
    color: 'text-amber-400',
  },
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'string' && ISO_DATE_RE.test(val)) {
    return formatDate(val);
  }
  return String(val);
}

export default function ReportsPage() {
  const [selectedReport, setSelectedReport] = useState<string | null>(null);
  const [lookups, setLookups] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<any>(null);

  // Filters
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [regionId, setRegionId] = useState('');
  const [stationId, setStationId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [subLocation, setSubLocation] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [adminSignatoryName, setAdminSignatoryName] = useState('');
  const [supervisorSignatoryName, setSupervisorSignatoryName] = useState('');

  // Drawer states
  const [drawerAssetId, setDrawerAssetId] = useState<string | null>(null);
  const [drawerAsset, setDrawerAsset] = useState<any>(null);
  const [drawerHistory, setDrawerHistory] = useState<any[]>([]);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'info' | 'history'>('info');

  React.useEffect(() => {
    api.getLookups().then(setLookups).catch(console.error);
  }, []);

  const openDrawer = async (assetId: string) => {
    setDrawerAssetId(assetId);
    setDrawerLoading(true);
    setDrawerTab('info');
    try {
      const [asset, history] = await Promise.all([
        api.getAsset(assetId),
        api.getAssetHistory(assetId),
      ]);
      setDrawerAsset(asset);
      setDrawerHistory(history);
    } catch (err) {
      console.error('Error loading asset details:', err);
    } finally {
      setDrawerLoading(false);
    }
  };

  const closeDrawer = () => {
    setDrawerAssetId(null);
    setDrawerAsset(null);
    setDrawerHistory([]);
  };

  const filteredStations = regionId && lookups?.stations
    ? lookups.stations.filter((s: any) => s.regionId === parseInt(regionId))
    : lookups?.stations || [];

  const filteredSubLocations: string[] = Array.from(
    new Set<string>(
      (lookups?.subLocations || [])
        .filter((sl: any) => {
          if (regionId && sl.regionId !== parseInt(regionId, 10)) return false;
          if (stationId && sl.stationId !== parseInt(stationId, 10)) return false;
          if (departmentId && sl.departmentId !== parseInt(departmentId, 10)) return false;
          return true;
        })
        .map((sl: any) => sl.name as string)
    )
  ).sort();

  const handleGenerate = async (
    reportKeyOverride?: string,
    filterOverride?: {
      startDate?: string;
      endDate?: string;
      regionId?: string;
      stationId?: string;
      departmentId?: string;
      subLocation?: string;
      categoryId?: string;
    }
  ) => {
    const targetReport = reportKeyOverride ?? selectedReport;
    if (!targetReport) return;
    setError('');
    setLoading(true);
    setResult(null);

    const effStartDate = filterOverride?.startDate !== undefined ? filterOverride.startDate : startDate;
    const effEndDate = filterOverride?.endDate !== undefined ? filterOverride.endDate : endDate;
    const effRegionId = filterOverride?.regionId !== undefined ? filterOverride.regionId : regionId;
    const effStationId = filterOverride?.stationId !== undefined ? filterOverride.stationId : stationId;
    const effDepartmentId = filterOverride?.departmentId !== undefined ? filterOverride.departmentId : departmentId;
    const effSubLocation = filterOverride?.subLocation !== undefined ? filterOverride.subLocation : subLocation;
    const effCategoryId = filterOverride?.categoryId !== undefined ? filterOverride.categoryId : categoryId;

    try {
      const params: any = {};
      if (effStartDate) params.startDate = effStartDate;
      if (effEndDate) params.endDate = effEndDate;
      if (effRegionId) params.regionId = effRegionId;
      if (effStationId) params.stationId = effStationId;
      if (effDepartmentId) params.departmentId = effDepartmentId;
      if (effSubLocation.trim()) params.subLocation = effSubLocation.trim();
      if (effCategoryId) params.categoryId = effCategoryId;

      const apiReportKey = targetReport === 'signatories' ? 'inventory' : targetReport;
      const data = await api.getReport(apiReportKey, params);
      if (Array.isArray(data)) {
        setResult({ data });
      } else {
        setResult(data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to generate report.');
    } finally {
      setLoading(false);
    }
  };

  const hasActiveReportFilters = Boolean(
    startDate || endDate || regionId || stationId || departmentId || subLocation || categoryId
  );

  const handleResetFilters = () => {
    setStartDate('');
    setEndDate('');
    setRegionId('');
    setStationId('');
    setDepartmentId('');
    setSubLocation('');
    setCategoryId('');
    if (selectedReport) {
      void handleGenerate(selectedReport, {
        startDate: '',
        endDate: '',
        regionId: '',
        stationId: '',
        departmentId: '',
        subLocation: '',
        categoryId: '',
      });
    }
  };

  const getExportRows = (): Record<string, unknown>[] => {
    if (!result) return [];
    if (selectedReport === 'executive') {
      const rows: Record<string, unknown>[] = [
        { section: 'KPI Summary', metric: 'Total Assets', value: result.totalAssets ?? 0 },
        { section: 'KPI Summary', metric: 'Active Pool (Excl. Obsolete/Auctioned)', value: result.activePoolAssets ?? 0 },
        { section: 'KPI Summary', metric: 'Verified Active Assets', value: result.verifiedAssets ?? 0 },
        { section: 'KPI Summary', metric: 'Verification Rate (%)', value: `${result.verificationPercentage ?? 0}%` },
        { section: 'KPI Summary', metric: 'Under Maintenance', value: result.underMaintenanceAssets ?? 0 },
        { section: 'KPI Summary', metric: 'Damaged Assets', value: result.damagedAssets ?? 0 },
        { section: 'KPI Summary', metric: 'Obsolete Assets', value: result.obsoleteAssets ?? 0 },
        { section: 'KPI Summary', metric: 'Auctioned Assets', value: result.auctionedAssets ?? 0 },
      ];
      for (const s of result.assetsByStatus || []) {
        rows.push({ section: 'By Status', metric: s.name, value: s.value });
      }
      for (const r of result.assetsByRegion || []) {
        rows.push({ section: 'By Region', metric: r.name, value: r.value });
      }
      for (const c of result.assetsByCategory || []) {
        rows.push({ section: 'By Category', metric: c.name, value: c.value });
      }
      for (const st of result.topStationsAssets || []) {
        rows.push({ section: 'Top Stations', metric: st.stationName, value: st.count });
      }
      return rows;
    }
    if (selectedReport === 'signatories') {
      return (Array.isArray(result.data) ? result.data : []).map((row: any, idx: number) => ({
        '#': idx + 1,
        'Asset ID': row.assetId || '—',
        'Serial Number': row.serialNumber || '—',
        'Asset Name': row.name || '—',
      }));
    }
    return Array.isArray(result.data) ? result.data : [];
  };

  const handleExportCSV = () => {
    const exportRows = getExportRows();
    if (exportRows.length === 0) return;
    const keys = Object.keys(exportRows[0]);
    const headers = keys.map((k) => sanitizeCsvCell(k)).join(',');
    const rows = exportRows.map((row) =>
      keys.map((k) => sanitizeCsvCell(formatCellValue(row[k]))).join(',')
    );
    const csv = [headers, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedReport}-report-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportExcel = () => {
    const exportRows = getExportRows();
    if (exportRows.length === 0) return;
    const formatted = exportRows.map((row) => {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(row)) {
        out[k] = formatCellValue(v);
      }
      return out;
    });
    const ws = XLSX.utils.json_to_sheet(formatted);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Report Data');
    XLSX.writeFile(wb, `${selectedReport}-report-${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const handleExportSignatoryPDF = () => {
    const items = Array.isArray(result?.data) ? result.data : [];
    if (items.length === 0) return;

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Header Banner
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageWidth, 34, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text('DVLA ASSET MANAGEMENT SYSTEM', 14, 15);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(245, 158, 11);
    doc.text('ASSET SIGNATORY & ROOM CUSTODY SHEET', 14, 24);
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    doc.text(`Generated: ${new Date().toLocaleDateString('en-GB')}`, pageWidth - 14, 15, { align: 'right' });
    doc.text(`Total Assets: ${items.length}`, pageWidth - 14, 24, { align: 'right' });

    // Metadata summary bar
    const selectedRegionName =
      regionId ? lookups?.regions?.find((r: any) => String(r.id) === regionId)?.name || 'All Regions' : 'All Regions';
    const selectedStationName =
      stationId ? lookups?.stations?.find((s: any) => String(s.id) === stationId)?.name || 'All Stations' : 'All Stations';
    const selectedDeptName =
      departmentId ? lookups?.departments?.find((d: any) => String(d.id) === departmentId)?.name || 'All Departments' : 'All Departments';
    const selectedRoomName = subLocation || 'All Sub-Locations / Rooms';

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.rect(14, 40, pageWidth - 28, 18, 'FD');

    doc.setTextColor(51, 65, 85);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.text('Region:', 18, 47);
    doc.text('Station:', 108, 47);
    doc.text('Department:', 18, 54);
    doc.text('Room / Sub-Location:', 108, 54);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(selectedRegionName, 34, 47);
    doc.text(selectedStationName, 124, 47);
    doc.text(selectedDeptName, 40, 54);
    doc.text(selectedRoomName, 144, 54);

    // Table with Asset ID, Serial Number, Asset Name
    autoTable(doc, {
      startY: 64,
      head: [['#', 'Asset ID', 'Serial Number', 'Asset Name']],
      body: items.map((row: any, idx: number) => [
        String(idx + 1),
        row.assetId || '—',
        row.serialNumber || '—',
        row.name || '—',
      ]),
      theme: 'grid',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 9,
      },
      styles: {
        fontSize: 8.5,
        cellPadding: 3,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 52, font: 'courier', fontStyle: 'bold' },
        2: { cellWidth: 46, font: 'courier' },
        3: { cellWidth: 'auto' },
      },
      margin: { left: 14, right: 14, bottom: 20 },
    });

    // Signatory Block below the table
    const lastTableY = (doc as any).lastAutoTable?.finalY ?? 120;
    let sigY = lastTableY + 14;
    if (sigY + 46 > pageHeight - 16) {
      doc.addPage();
      sigY = 24;
    }

    const boxWidth = (pageWidth - 36) / 2;
    const leftX = 14;
    const rightX = 14 + boxWidth + 8;

    const drawSignatureBox = (x: number, title: string, prefillName: string) => {
      doc.setDrawColor(148, 163, 184);
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(x, sigY, boxWidth, 42, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(title, x + 5, sigY + 8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`Name: ${prefillName || '_______________________________'}`, x + 5, sigY + 18);
      doc.text('Signature: ___________________________', x + 5, sigY + 28);
      doc.text('Date: ________________________________', x + 5, sigY + 36);
    };

    drawSignatureBox(leftX, 'ADMINISTRATION SIGN', adminSignatoryName.trim());
    drawSignatureBox(rightX, 'SUPERVISOR IN CHARGE OF THE ROOM', supervisorSignatoryName.trim());

    // Footer Page Numbers
    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(`DVLA Ghana — Asset Signatory Sheet`, 14, pageHeight - 8);
      doc.text(`Page ${i} of ${pageCount}`, pageWidth - 14, pageHeight - 8, { align: 'right' });
    }

    const roomSlug = subLocation ? `-${subLocation.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}` : '';
    doc.save(`asset-signatory-sheet${roomSlug}-${new Date().toISOString().split('T')[0]}.pdf`);
  };

  const handleExportPDF = () => {
    if (selectedReport === 'signatories') {
      handleExportSignatoryPDF();
      return;
    }
    const exportRows = getExportRows();
    if (exportRows.length === 0) return;
    const doc = new jsPDF({ orientation: 'landscape' });

    // Header
    doc.setFillColor(15, 23, 42); // slate-900 bg
    doc.rect(0, 0, 297, 40, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(20);
    doc.setFont('helvetica', 'bold');
    doc.text('DVLA ASSET MANAGEMENT SYSTEM', 14, 18);

    doc.setTextColor(251, 191, 36); // amber-400 accent
    doc.setFontSize(12);
    doc.text((reportTypes.find((r) => r.key === selectedReport)?.label || 'Report').toUpperCase(), 14, 27);

    doc.setTextColor(156, 163, 175); // slate-400
    doc.setFontSize(8);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 34);

    const headers = Object.keys(exportRows[0] || {});
    const body = exportRows.map((row) =>
      headers.map((h) => formatCellValue(row[h]))
    );

    autoTable(doc, {
      head: [headers.map((h) => h.replace(/([A-Z])/g, ' $1').toUpperCase())],
      body,
      startY: 45,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2.5 },
      headStyles: { fillColor: [0, 150, 108], textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });

    doc.save(`${selectedReport}-report-${new Date().toISOString().split('T')[0]}.pdf`);
  };

  const selectClass =
    'w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-lg text-slate-300 text-sm focus:outline-none';
  const inputClass =
    'w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-lg text-slate-300 text-sm focus:outline-none';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-white">Reports</h1>
        <p className="text-sm text-slate-400">Generate and export detailed asset reports</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {reportTypes.map((r) => (
          <button
            key={r.key}
            onClick={() => {
              setSelectedReport(r.key);
              void handleGenerate(r.key);
            }}
            className={`p-5 bg-slate-900 border rounded-xl text-left transition-all hover:border-slate-700 ${
              selectedReport === r.key
                ? 'border-amber-500 ring-1 ring-amber-500/30'
                : 'border-slate-800'
            }`}
          >
            <div className={`mb-3 ${r.color}`}>{r.icon}</div>
            <div className="text-sm font-semibold text-white mb-1">{r.label}</div>
            <div className="text-xs text-slate-500 leading-relaxed">{r.description}</div>
          </button>
        ))}
      </div>

      {selectedReport && (
        <div className="p-5 bg-slate-900 border border-slate-800 rounded-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">
              {reportTypes.find((r) => r.key === selectedReport)?.label} — Filters
            </h2>
            {hasActiveReportFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs font-medium text-amber-400 hover:text-amber-300 hover:underline"
              >
                Reset all filters
              </button>
            )}
          </div>

          {/* Top row: Date Range */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Start Date</label>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">End Date</label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputClass} />
            </div>
          </div>

          {/* Bottom row: Dropdown Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Region</label>
              <Select value={regionId || 'all'} onValueChange={(val) => { setRegionId(val === 'all' ? '' : val); setStationId(''); setSubLocation(''); }}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Regions" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Regions</SelectItem>
                  {lookups?.regions?.map((r: any) => (
                    <SelectItem key={r.id} value={String(r.id)}>{r.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Station</label>
              <Select value={stationId || 'all'} onValueChange={(val) => { setStationId(val === 'all' ? '' : val); setSubLocation(''); }}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Stations" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Stations</SelectItem>
                  {filteredStations.map((s: any) => (
                    <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Department</label>
              <Select value={departmentId || 'all'} onValueChange={(val) => { setDepartmentId(val === 'all' ? '' : val); setSubLocation(''); }}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Departments" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Departments</SelectItem>
                  {lookups?.departments?.map((d: any) => (
                    <SelectItem key={d.id} value={String(d.id)}>{d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Sub-Location / Room</label>
              <Select value={subLocation || 'all'} onValueChange={(val) => setSubLocation(val === 'all' ? '' : val)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Sub-Locations" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Sub-Locations</SelectItem>
                  {filteredSubLocations.map((loc) => (
                    <SelectItem key={loc} value={loc}>{loc}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Category</label>
              <Select value={categoryId || 'all'} onValueChange={(val) => setCategoryId(val === 'all' ? '' : val)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  {lookups?.categories?.map((c: any) => (
                    <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center space-x-3 pt-1">
            <button
              onClick={() => void handleGenerate()}
              disabled={loading}
              className="flex items-center space-x-2 px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-sm disabled:opacity-60"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileBarChart2 className="w-4 h-4" />}
              <span>{loading ? 'Generating...' : 'Generate Report'}</span>
            </button>
            {result && getExportRows().length > 0 && (
              <div className="flex items-center space-x-2">
                <button
                  onClick={handleExportCSV}
                  className="flex items-center space-x-1.5 px-3 py-2 border border-slate-700 text-slate-300 hover:bg-slate-800 rounded-lg text-xs font-semibold transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  onClick={handleExportExcel}
                  className="flex items-center space-x-1.5 px-3 py-2 border border-emerald-800 text-emerald-400 hover:bg-emerald-950/20 rounded-lg text-xs font-semibold transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Excel</span>
                </button>
                <button
                  onClick={handleExportPDF}
                  className="flex items-center space-x-1.5 px-3 py-2 border border-red-800 text-red-400 hover:bg-red-950/20 rounded-lg text-xs font-semibold transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start space-x-2 p-4 bg-red-950/40 border border-red-900/50 text-red-200 rounded-lg text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="space-y-6">
          {selectedReport === 'inventory' && result.summary && result.charts && (
            <div className="space-y-5">
              {/* KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    <span>Total Assets</span>
                    <BarChart3 className="w-4 h-4 text-emerald-400" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-white">{result.summary.totalAssets.toLocaleString()}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Top category: <span className="text-slate-200 font-medium">{result.summary.topCategory}</span>
                  </p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    <span>Total Value</span>
                    <TrendingUp className="w-4 h-4 text-amber-400" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-white">
                    GHS {Number(result.summary.totalValue || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Top station: <span className="text-slate-200 font-medium">{result.summary.topStation}</span>
                  </p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    <span>Operational Readiness</span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-emerald-400">{result.summary.activeRate}%</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {result.summary.activeCount} active • {result.summary.maintenanceCount + result.summary.damagedCount + result.summary.missingCount} need attention
                  </p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    <span>Custodian Assignment</span>
                    <Users className="w-4 h-4 text-sky-400" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-white">{result.summary.assignedCount}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {result.summary.unassignedCount} unassigned • {result.summary.obsoleteCount} obsolete
                  </p>
                </div>
              </div>

              {/* Narrative Evaluation Banner */}
              <div className="bg-emerald-950/25 border border-emerald-800/40 rounded-xl p-4 flex items-start space-x-3">
                <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
                <div className="text-sm text-slate-300 leading-relaxed">
                  <span className="font-semibold text-white">Report Evaluation: </span>
                  This inventory snapshot covers <span className="font-semibold text-white">{result.summary.totalAssets}</span> asset{result.summary.totalAssets === 1 ? '' : 's'} with a combined purchase value of{' '}
                  <span className="font-semibold text-amber-300">
                    GHS {Number(result.summary.totalValue || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  . Operational readiness stands at <span className="font-semibold text-emerald-400">{result.summary.activeRate}%</span> ({result.summary.activeCount} Active).
                  {result.summary.maintenanceCount + result.summary.damagedCount + result.summary.missingCount > 0
                    ? ` ${result.summary.maintenanceCount} under maintenance, ${result.summary.damagedCount} damaged, and ${result.summary.missingCount} missing asset(s) require follow-up.`
                    : ' No assets are currently flagged as damaged, missing, or under maintenance.'}{' '}
                  Highest asset concentration is in <span className="font-semibold text-white">{result.summary.topCategory}</span> at <span className="font-semibold text-white">{result.summary.topStation}</span>.
                </div>
              </div>

              {/* Charts Grid */}
              {result.summary.totalAssets > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <h3 className="text-sm font-semibold text-white">Assets by Category</h3>
                    <p className="text-xs text-slate-400 mb-3">Distribution of asset count across categories</p>
                    <div className="h-80">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={result.charts.byCategory} margin={{ top: 8, right: 12, left: -16, bottom: 20 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                          <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} angle={-20} textAnchor="end" interval={0} height={50} />
                          <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} allowDecimals={false} />
                          <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 8, color: '#f8fafc' }} />
                          <Bar dataKey="count" name="Assets" fill="#10b981" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <h3 className="text-sm font-semibold text-white">Condition &amp; Status Mix</h3>
                    <p className="text-xs text-slate-400 mb-3">Share of Active, Maintenance, Damaged, Missing &amp; Obsolete</p>
                    <div className="h-80">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={result.charts.byStatus}
                            dataKey="count"
                            nameKey="name"
                            cx="50%"
                            cy="45%"
                            innerRadius={55}
                            outerRadius={95}
                            paddingAngle={3}
                          >
                            {result.charts.byStatus.map((entry: any, idx: number) => (
                              <Cell
                                key={entry.name}
                                fill={STATUS_COLORS[entry.name] || CHART_COLORS[idx % CHART_COLORS.length]}
                              />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 8, color: '#f8fafc' }} />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <h3 className="text-sm font-semibold text-white">Top Stations by Volume</h3>
                    <p className="text-xs text-slate-400 mb-3">Stations holding the highest asset counts</p>
                    <div className="h-80">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={result.charts.byStation} layout="vertical" margin={{ top: 8, right: 16, left: 10, bottom: 8 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                          <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 11 }} allowDecimals={false} />
                          <YAxis dataKey="name" type="category" width={95} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                          <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 8, color: '#f8fafc' }} />
                          <Bar dataKey="count" name="Assets" fill="#f59e0b" radius={[0, 4, 4, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Executive Summary Dashboard View */}
          {selectedReport === 'executive' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    <span>Total Registered</span>
                    <BarChart3 className="w-4 h-4 text-emerald-400" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-white">{Number(result.totalAssets || 0).toLocaleString()}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Active pool: <span className="text-slate-200 font-medium">{Number(result.activePoolAssets || 0).toLocaleString()}</span>
                  </p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    <span>Verification Coverage</span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-emerald-400">{result.verificationPercentage ?? 0}%</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {Number(result.verifiedAssets || 0).toLocaleString()} verified of {Number(result.activePoolAssets || 0).toLocaleString()} active
                  </p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    <span>Requires Attention</span>
                    <Wrench className="w-4 h-4 text-amber-400" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-amber-400">
                    {Number((result.underMaintenanceAssets || 0) + (result.damagedAssets || 0)).toLocaleString()}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {result.underMaintenanceAssets || 0} maintenance • {result.damagedAssets || 0} damaged
                  </p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    <span>Retired / Disposed</span>
                    <Archive className="w-4 h-4 text-purple-400" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-white">
                    {Number((result.obsoleteAssets || 0) + (result.auctionedAssets || 0)).toLocaleString()}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {result.obsoleteAssets || 0} obsolete • {result.auctionedAssets || 0} auctioned
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <h3 className="text-sm font-semibold text-white">Assets by Status</h3>
                  <p className="text-xs text-slate-400 mb-3">Current lifecycle distribution</p>
                  <div className="h-80">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={result.assetsByStatus || []}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="45%"
                          innerRadius={55}
                          outerRadius={95}
                          paddingAngle={3}
                        >
                          {(result.assetsByStatus || []).map((entry: any, idx: number) => (
                            <Cell
                              key={entry.name}
                              fill={STATUS_COLORS[entry.name] || CHART_COLORS[idx % CHART_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 8, color: '#f8fafc' }} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <h3 className="text-sm font-semibold text-white">Assets by Region</h3>
                  <p className="text-xs text-slate-400 mb-3">Regional inventory distribution</p>
                  <div className="h-80">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={(result.assetsByRegion || []).slice(0, 8)} margin={{ top: 8, right: 12, left: -16, bottom: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} angle={-20} textAnchor="end" interval={0} height={50} />
                        <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} allowDecimals={false} />
                        <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 8, color: '#f8fafc' }} />
                        <Bar dataKey="value" name="Assets" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <h3 className="text-sm font-semibold text-white">Top Stations</h3>
                  <p className="text-xs text-slate-400 mb-3">Stations by total registered assets</p>
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {(result.topStationsAssets || []).length === 0 ? (
                      <p className="text-xs text-slate-500 py-8 text-center">No station data for selected scope.</p>
                    ) : (
                      (result.topStationsAssets || []).map((st: any, i: number) => (
                        <div key={st.stationName || i} className="flex items-center justify-between px-3 py-2 bg-slate-950/60 border border-slate-800/80 rounded-lg text-xs">
                          <span className="text-slate-200 font-medium truncate pr-2">{st.stationName}</span>
                          <span className="font-mono font-bold text-amber-400">{st.count}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Compliance & Replacement Forecast View */}
          {selectedReport === 'compliance' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    <span>Expired Compliance</span>
                    <ShieldAlert className="w-4 h-4 text-red-400" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-red-400">{result.summary?.expiredCompliance ?? 0}</p>
                  <p className="mt-1 text-xs text-slate-400">Requires immediate renewal</p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    <span>Expiring ≤ 30 Days</span>
                    <CalendarClock className="w-4 h-4 text-amber-400" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-amber-400">{result.summary?.expiringWithin30Days ?? 0}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {result.summary?.trackedComplianceRecords ?? 0} total tracked schedules
                  </p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    <span>Due for Replacement</span>
                    <Clock className="w-4 h-4 text-sky-400" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-white">{result.summary?.assetsDueForReplacement ?? 0}</p>
                  <p className="mt-1 text-xs text-slate-400">≥ 80% depreciated or 5+ yrs old</p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    <span>Estimated CapEx</span>
                    <DollarSign className="w-4 h-4 text-emerald-400" />
                  </div>
                  <p className="mt-2 text-xl font-bold text-emerald-400">
                    {result.summary?.estimatedReplacementCapex || 'GHS 0.00'}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">110% inflation-adjusted budget</p>
                </div>
              </div>

              {/* Compliance Expiry Table */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-800 flex items-center justify-between">
                  <div className="flex items-center space-x-2 text-sm font-semibold text-white">
                    <ShieldAlert className="w-4 h-4 text-teal-400" />
                    <span>Compliance Expiry Schedule (Warranty, Insurance, Roadworthy &amp; Calibration)</span>
                  </div>
                  <span className="text-xs text-slate-400">{(result.complianceItems || []).length} record(s)</span>
                </div>
                {(result.complianceItems || []).length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No compliance expiry dates recorded for assets in the selected scope.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-left text-slate-400 uppercase tracking-wider">
                          <th className="px-3 py-2.5">Asset ID</th>
                          <th className="px-3 py-2.5">Asset Name</th>
                          <th className="px-3 py-2.5">Station</th>
                          <th className="px-3 py-2.5">Compliance Type</th>
                          <th className="px-3 py-2.5">Expiry Date</th>
                          <th className="px-3 py-2.5">Status</th>
                          <th className="px-3 py-2.5 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(result.complianceItems || []).map((c: any, idx: number) => (
                          <tr key={`${c.assetId}-${c.complianceType}-${idx}`} className="border-t border-slate-800/60">
                            <td className="px-3 py-2.5 font-mono text-amber-400 whitespace-nowrap">{c.assetId}</td>
                            <td className="px-3 py-2.5 text-slate-200 font-medium whitespace-nowrap">{c.assetName}</td>
                            <td className="px-3 py-2.5 text-slate-300 whitespace-nowrap">{c.stationName}</td>
                            <td className="px-3 py-2.5 text-slate-200 whitespace-nowrap">{c.complianceType}</td>
                            <td className="px-3 py-2.5 text-slate-300 whitespace-nowrap">{formatDate(c.expiryDate)}</td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                  c.urgency === 'Expired'
                                    ? 'bg-red-500/15 text-red-400 border-red-500/30'
                                    : c.urgency === 'Expiring Soon'
                                      ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                                      : c.urgency === 'Upcoming'
                                        ? 'bg-sky-500/15 text-sky-400 border-sky-500/30'
                                        : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                }`}
                              >
                                {c.urgency} ({c.daysRemaining < 0 ? `${Math.abs(c.daysRemaining)}d overdue` : `${c.daysRemaining}d`})
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <button
                                onClick={() => openDrawer(c.assetId)}
                                title="View Asset Details"
                                className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800 transition-colors"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Replacement Forecast Table */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-800 flex items-center justify-between">
                  <div className="flex items-center space-x-2 text-sm font-semibold text-white">
                    <TrendingUp className="w-4 h-4 text-amber-400" />
                    <span>CapEx Replacement Forecast (≥ 80% Depreciated or 5+ Years in Service)</span>
                  </div>
                  <span className="text-xs text-slate-400">{(result.replacementForecast || []).length} asset(s)</span>
                </div>
                {(result.replacementForecast || []).length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No active assets currently meet the replacement forecast threshold.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-left text-slate-400 uppercase tracking-wider">
                          <th className="px-3 py-2.5">Asset ID</th>
                          <th className="px-3 py-2.5">Asset Name</th>
                          <th className="px-3 py-2.5">Station</th>
                          <th className="px-3 py-2.5">Age (Yrs)</th>
                          <th className="px-3 py-2.5">Depreciated</th>
                          <th className="px-3 py-2.5">NBV (GHS)</th>
                          <th className="px-3 py-2.5">Maint. Spend</th>
                          <th className="px-3 py-2.5">Est. CapEx</th>
                          <th className="px-3 py-2.5">Trigger</th>
                          <th className="px-3 py-2.5 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(result.replacementForecast || []).map((r: any) => (
                          <tr key={r.assetId} className="border-t border-slate-800/60">
                            <td className="px-3 py-2.5 font-mono text-amber-400 whitespace-nowrap">{r.assetId}</td>
                            <td className="px-3 py-2.5 text-slate-200 font-medium whitespace-nowrap">{r.assetName}</td>
                            <td className="px-3 py-2.5 text-slate-300 whitespace-nowrap">{r.stationName}</td>
                            <td className="px-3 py-2.5 text-slate-300 whitespace-nowrap">{r.ageYears}</td>
                            <td className="px-3 py-2.5 text-slate-200 whitespace-nowrap">{r.depreciatedPercent}%</td>
                            <td className="px-3 py-2.5 text-slate-300 whitespace-nowrap">
                              {Number(r.netBookValue || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="px-3 py-2.5 text-slate-300 whitespace-nowrap">
                              GHS {Number(r.cumulativeMaintenance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="px-3 py-2.5 font-semibold text-emerald-400 whitespace-nowrap">
                              {r.estimatedCapexGhs > 0
                                ? `GHS ${Number(r.estimatedCapexGhs).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                : 'Unvalued'}
                            </td>
                            <td className="px-3 py-2.5 text-slate-400 whitespace-nowrap">{r.triggerReason}</td>
                            <td className="px-3 py-2.5 text-center">
                              <button
                                onClick={() => openDrawer(r.assetId)}
                                title="View Asset Details"
                                className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800 transition-colors"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Signatory Sheet Preview */}
          {selectedReport === 'signatories' && (
            <div className="space-y-4">
              {/* Signatory Officer Names (Optional) + Download PDF */}
              <div className="p-5 bg-slate-900 border border-slate-800 rounded-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <PenTool className="w-4 h-4 text-amber-400" />
                      <span>Signatory Details &amp; PDF Export</span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Optionally pre-fill signatory names below, or leave blank to sign by hand on the printed PDF.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportSignatoryPDF}
                    disabled={!Array.isArray(result.data) || result.data.length === 0}
                    className="flex items-center justify-center space-x-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-sm disabled:opacity-50 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Signatory PDF</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                      Administration Officer Name <span className="text-slate-500 font-normal normal-case">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      value={adminSignatoryName}
                      onChange={(e) => setAdminSignatoryName(e.target.value)}
                      placeholder="Leave blank to fill by hand on PDF"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                      Supervisor in Charge of Room <span className="text-slate-500 font-normal normal-case">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      value={supervisorSignatoryName}
                      onChange={(e) => setSupervisorSignatoryName(e.target.value)}
                      placeholder="Leave blank to fill by hand on PDF"
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>

              {/* Printable Sheet Preview */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-950/40">
                  <div>
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">Asset Signatory Sheet Preview</h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {subLocation ? `Room / Sub-Location: ${subLocation}` : 'All Sub-Locations / Rooms'} • {Array.isArray(result.data) ? result.data.length : 0} asset(s)
                    </p>
                  </div>
                </div>

                {Array.isArray(result.data) && result.data.length > 0 ? (
                  <div className="p-5 space-y-6">
                    <div className="overflow-x-auto border border-slate-800 rounded-lg">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 bg-slate-950/70">
                            <th className="px-3 py-2.5 text-center font-semibold text-slate-400 uppercase tracking-wider w-12">#</th>
                            <th className="px-3 py-2.5 text-left font-semibold text-slate-400 uppercase tracking-wider">Asset ID</th>
                            <th className="px-3 py-2.5 text-left font-semibold text-slate-400 uppercase tracking-wider">Serial Number</th>
                            <th className="px-3 py-2.5 text-left font-semibold text-slate-400 uppercase tracking-wider">Asset Name</th>
                          </tr>
                        </thead>
                        <tbody>
                          {result.data.map((row: any, idx: number) => (
                            <tr key={row.assetId ?? idx} className="border-t border-slate-800/60 hover:bg-slate-800/30">
                              <td className="px-3 py-2.5 text-center text-slate-500 font-mono">{idx + 1}</td>
                              <td className="px-3 py-2.5 text-amber-400 font-mono font-semibold whitespace-nowrap">{row.assetId || '—'}</td>
                              <td className="px-3 py-2.5 text-slate-300 font-mono whitespace-nowrap">{row.serialNumber || '—'}</td>
                              <td className="px-3 py-2.5 text-white font-medium">{row.name || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Signature Blocks Preview */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                      <div className="p-4 rounded-lg border border-slate-700 bg-slate-950/60 space-y-3">
                        <p className="text-xs font-bold uppercase tracking-wider text-amber-400">Administration Sign</p>
                        <div className="space-y-2 text-xs text-slate-300">
                          <p>
                            Name:{' '}
                            <span className="font-semibold text-white">
                              {adminSignatoryName.trim() || '_______________________________'}
                            </span>
                          </p>
                          <p>Signature: ___________________________</p>
                          <p>Date: ________________________________</p>
                        </div>
                      </div>

                      <div className="p-4 rounded-lg border border-slate-700 bg-slate-950/60 space-y-3">
                        <p className="text-xs font-bold uppercase tracking-wider text-amber-400">Supervisor in Charge of the Room</p>
                        <div className="space-y-2 text-xs text-slate-300">
                          <p>
                            Name:{' '}
                            <span className="font-semibold text-white">
                              {supervisorSignatoryName.trim() || '_______________________________'}
                            </span>
                          </p>
                          <p>Signature: ___________________________</p>
                          <p>Date: ________________________________</p>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-12 text-center text-slate-500 text-sm">
                    No assets found for the selected filters.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Charts for non-inventory array reports (movement, damaged, obsolete, verification, etc.) */}
          {selectedReport !== 'inventory' &&
            selectedReport !== 'executive' &&
            selectedReport !== 'compliance' &&
            selectedReport !== 'signatories' &&
            Array.isArray(result.data) &&
            result.data.length > 0 && (() => {
            const counts = new Map<string, number>();
            for (const row of result.data) {
              const key =
                row.stationName ||
                row.toLocation ||
                row.toStation ||
                row.location ||
                row.categoryName ||
                row.category ||
                row.disposalMethod ||
                row.status ||
                'Other';
              counts.set(key, (counts.get(key) || 0) + 1);
            }
            const chartRows = Array.from(counts.entries())
              .map(([name, count]) => ({ name, count }))
              .sort((a, b) => b.count - a.count)
              .slice(0, 10);

            if (chartRows.length === 0) return null;
            return (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <h3 className="text-sm font-semibold text-white">Report Distribution Overview</h3>
                <p className="text-xs text-slate-400 mb-3">
                  Record volume grouped by station / category ({result.data.length} total records)
                </p>
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartRows} margin={{ top: 8, right: 16, left: -16, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} angle={-15} textAnchor="end" interval={0} height={46} />
                      <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} allowDecimals={false} />
                      <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 8, color: '#f8fafc' }} />
                      <Bar dataKey="count" name="Records" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            );
          })()}

          {selectedReport !== 'executive' && selectedReport !== 'compliance' && selectedReport !== 'signatories' && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2 text-sm font-semibold text-white">
              <FileText className="w-4 h-4 text-amber-400" />
              <span>Report Results</span>
            </div>
            {result.summary && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                {Object.entries(result.summary).map(([k, v]) => (
                  <span key={k}>
                    <span className="font-semibold text-slate-300">{String(v)}</span>{' '}
                    {k.replace(/([A-Z])/g, ' $1').toLowerCase()}
                  </span>
                ))}
              </div>
            )}
          </div>

          {(() => {
            const hasAssetId = Array.isArray(result.data) && result.data.length > 0 && ('assetId' in result.data[0]);

            return Array.isArray(result.data) && result.data.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-800">
                      {Object.keys(result.data[0]).map((col) => (
                        <th key={col} className="px-3 py-2.5 text-left font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">
                          {col.replace(/([A-Z])/g, ' $1')}
                        </th>
                      ))}
                      {hasAssetId && (
                        <th className="px-3 py-2.5 text-center font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">
                          Actions
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {result.data.map((row: any, i: number) => (
                      <tr key={i} className="border-t border-slate-800/60">
                        {Object.values(row).map((val, j) => (
                          <td key={j} className="px-3 py-2.5 text-slate-300 whitespace-nowrap">
                            {formatCellValue(val)}
                          </td>
                        ))}
                        {hasAssetId && (
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            <button
                              onClick={() => openDrawer(row.assetId)}
                              title="View Asset Details"
                              className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800 transition-colors"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-12 text-center text-slate-500 text-sm">
                No data for the selected filters.
              </div>
            );
          })()}
          </div>
          )}
        </div>
      )}

      {/* Drawer Overlay */}
      {drawerAssetId && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-sm">
          {/* Drawer backdrop close click */}
          <div className="flex-1" onClick={closeDrawer}></div>

          <div className="w-full max-w-2xl h-full bg-slate-900 border-l border-slate-800 shadow-2xl flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between p-6 border-b border-slate-800 bg-slate-950/20">
              <div>
                <h3 className="text-lg font-bold text-white font-mono">
                  {drawerAsset?.assetId || 'Loading...'}
                </h3>
                <p className="text-xs text-slate-400">Asset Detail & Lifecycle Portal</p>
              </div>
              <button
                onClick={closeDrawer}
                className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {drawerLoading ? (
              <div className="flex-1 flex items-center justify-center">
                <LogoSpinner size="md" label="Loading asset details..." />
              </div>
            ) : (
              <>
                {/* Tabs selection */}
                <div className="flex overflow-x-auto whitespace-nowrap border-b border-slate-800 px-6 bg-slate-950/10 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <button
                    onClick={() => setDrawerTab('info')}
                    className={`py-3 px-4 text-xs font-semibold uppercase tracking-wider border-b-2 transition-colors flex-shrink-0 ${
                      drawerTab === 'info'
                        ? 'border-amber-500 text-amber-500'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Specifications
                  </button>
                  <button
                    onClick={() => setDrawerTab('history')}
                    className={`py-3 px-4 text-xs font-semibold uppercase tracking-wider border-b-2 transition-colors flex-shrink-0 ${
                      drawerTab === 'history'
                        ? 'border-amber-500 text-amber-500'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    History Timeline
                  </button>
                </div>

                {/* Tab content area */}
                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                  {/* Info Tab */}
                  {drawerTab === 'info' && drawerAsset && (
                    <div className="space-y-6">
                      <div className="grid grid-cols-2 gap-4">
                        <div className="p-4 bg-slate-950/40 rounded-lg border border-slate-800/80">
                          <p className="text-xs text-slate-500 font-semibold uppercase">Name</p>
                          <p className="text-sm font-medium text-white">{drawerAsset.name}</p>
                        </div>
                        <div className="p-4 bg-slate-950/40 rounded-lg border border-slate-800/80">
                          <p className="text-xs text-slate-500 font-semibold uppercase">Category</p>
                          <p className="text-sm font-medium text-white">{drawerAsset.categoryName}</p>
                        </div>
                        <div className="p-4 bg-slate-950/40 rounded-lg border border-slate-800/80">
                          <p className="text-xs text-slate-500 font-semibold uppercase">Brand</p>
                          <p className="text-sm font-medium text-white">{drawerAsset.brand || 'N/A'}</p>
                        </div>
                        <div className="p-4 bg-slate-950/40 rounded-lg border border-slate-800/80">
                          <p className="text-xs text-slate-500 font-semibold uppercase">Model</p>
                          <p className="text-sm font-medium text-white">{drawerAsset.model || 'N/A'}</p>
                        </div>
                        <div className="p-4 bg-slate-950/40 rounded-lg border border-slate-800/80">
                          <p className="text-xs text-slate-500 font-semibold uppercase">Serial Number</p>
                          <p className="text-sm font-mono text-white">{drawerAsset.serialNumber}</p>
                        </div>
                        <div className="p-4 bg-slate-950/40 rounded-lg border border-slate-800/80">
                          <p className="text-xs text-slate-500 font-semibold uppercase">Current Status</p>
                          <span
                            className={`inline-block mt-1 px-2.5 py-0.5 text-xs font-semibold border rounded-full bg-slate-800 text-slate-300 border-slate-700`}
                          >
                            {drawerAsset.status.replace('_', ' ')}
                          </span>
                        </div>
                      </div>

                      <div className="border-t border-slate-800 pt-4 space-y-4">
                        <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Location & Assignment</h4>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <p className="text-xs text-slate-500 font-semibold uppercase">Region & Station</p>
                            <p className="text-sm text-slate-200">{drawerAsset.stationName}, {drawerAsset.regionName}</p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500 font-semibold uppercase">Department</p>
                            <p className="text-sm text-slate-200">{drawerAsset.departmentName}</p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500 font-semibold uppercase">Assigned Employee</p>
                            <p className="text-sm text-slate-200">{drawerAsset.assignedEmployeeName || 'Unassigned'}</p>
                            {drawerAsset.assignedEmployeeIdCode && (
                              <span className="text-[10px] text-slate-500 font-mono">{drawerAsset.assignedEmployeeIdCode}</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-slate-800 pt-4 space-y-2">
                        <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Acquisition Details</h4>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <p className="text-xs text-slate-500 font-semibold uppercase">Acquisition Date</p>
                            <p className="text-sm text-slate-200">{formatDate(drawerAsset.acquisitionDate)}</p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500 font-semibold uppercase">Last Verified</p>
                            <p className="text-sm text-slate-200">{formatDate(drawerAsset.lastVerificationDate)}</p>
                          </div>
                        </div>
                      </div>

                      {drawerAsset.description && (
                        <div className="border-t border-slate-800 pt-4">
                          <p className="text-xs text-slate-500 font-semibold uppercase">Description</p>
                          <p className="text-sm text-slate-300 mt-1 whitespace-pre-wrap">{drawerAsset.description}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* History Timeline Tab */}
                  {drawerTab === 'history' && (
                    <div className="space-y-4">
                      {drawerHistory.length === 0 ? (
                        <p className="text-sm text-slate-500 text-center py-8">No history events logged</p>
                      ) : (
                        <div className="relative border-l border-slate-800 pl-6 space-y-6">
                          {drawerHistory.map((h: any) => (
                            <div key={h.id} className="relative">
                              <span className="absolute -left-[31px] top-1.5 flex items-center justify-center w-2.5 h-2.5 rounded-full bg-amber-500 ring-4 ring-slate-900"></span>
                              <div className="space-y-1">
                                <span className="text-[10px] text-slate-500 block font-mono">
                                  {new Date(h.createdAt).toLocaleString()}
                                </span>
                                <span className="text-xs font-bold text-white px-2 py-0.5 bg-slate-800 rounded border border-slate-700/60 inline-block mb-1">
                                  {h.actionType}
                                </span>
                                <p className="text-sm text-slate-300">{h.description}</p>
                                <span className="text-xs text-slate-500 block">
                                  Action by: <span className="font-semibold text-slate-400">{h.userName} ({h.userUsername})</span>
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
