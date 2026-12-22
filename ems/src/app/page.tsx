'use client';

import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import {
  Send,
  Search,
  FileCheck2,
  DollarSign,
  PlusCircle,
  X,
  Loader2,
  RefreshCw,
  TrendingUp,
  Calendar,
  Unlock,
  Building,
  Barcode,
  Clock,
  Printer,
  ArrowRight,
  FileText,
  BadgeCheck,
  MapPin,
  Download,
  ShieldCheck,
  FileSpreadsheet,
  Pencil,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
} from 'lucide-react';
import {
  EMS_PURPOSES,
  MONTH_NAMES,
  emsPerms,
  formatGHS,
  monthLabel,
  previousMonth,
  toDateInputValue,
} from '@/lib/ems-constants';
import EmsSidebar from '@/components/ems/EmsSidebar';
import EmsHeader from '@/components/ems/EmsHeader';
import UsersView from '@/components/ems/UsersView';
import CmsView from '@/components/ems/CmsView';
import Barcode128 from '@/components/ems/Barcode128';
import ConfirmModal from '@/components/ui/confirm-modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LogoSpinner } from '@/components/ui/logo-spinner';
import { useToast } from '@/components/ui/toast';

interface DispatchItem {
  id: number;
  referenceId: string;
  dispatchDate: string;
  regionId: number;
  regionName: string;
  stationId: number;
  stationName: string;
  recipientName: string;
  institution: string;
  destination: string;
  emsTrackingNumber: string;
  purpose: string;
  referenceNo: string;
  cost: string;
  hasReceipt: boolean;
  receiptOriginalName?: string | null;
  receiptMime?: string | null;
  status: 'Pending' | 'Verified' | 'Rejected';
  rejectionReason: string | null;
  createdByName: string;
  createdAt: string;
}

interface MonthlyReturnItem {
  id: number;
  stationId: number;
  stationName: string;
  regionId: number;
  regionName: string;
  year: number;
  month: number;
  totalLetters: number;
  totalCost: string;
  status: 'Submitted' | 'Approved' | 'Unlocked';
  isLate: boolean;
  submittedAt: string | null;
  submittedByName: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
  unlockReason: string | null;
  unlockedAt?: string | null;
  unlockedByName?: string | null;
}

interface EmsStats {
  currentPeriod: string;
  activeStationCount?: number;
  isOfficeScoped?: boolean;
  month: {
    totalLetters: number;
    totalCost: number;
    avgCostPerLetter: string;
    verifiedCount: number;
    pendingCount: number;
    rejectedCount: number;
  };
  year: {
    totalLetters: number;
    totalCost: number;
  };
  purposeBreakdown: { purpose: string; count: number; totalCost: number }[];
  topOffices: { stationId: number; stationName: string; regionName: string; letterCount: number; totalCost: number }[];
  inactiveStations: { stationId: number; stationName: string; regionName: string; lastDispatch: string | null }[];
}

interface OfficeComplianceItem {
  id: number;
  name: string;
  code: string;
  location: string;
  regionId: number;
  regionName: string;
  regionCode: string;
  compliance: 'Green' | 'Yellow' | 'Red';
  statusLabel: string;
  lettersThisMonth: number;
  costThisMonth: number;
  lastDispatchDate: string | null;
  returnStatus: string;
}

interface AuditLogItem {
  id: string;
  timestamp: string;
  eventType: string;
  actor: string;
  role: string;
  station: string;
  details: string;
  severity: 'info' | 'success' | 'warning' | 'alert';
}

interface ReceiptViewerState {
  dispatchId: number;
  trackingNumber: string;
  url: string | null;
  mime: string;
  filename: string;
  loading: boolean;
  error: string | null;
}

function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('ems_token') || localStorage.getItem('dams_token');
}

function authHeaders(json = true): Record<string, string> {
  const token = getAuthToken();
  return {
    ...(json ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

/** Neutralizes CSV spreadsheet formula injection (=, +, -, @, tab, CR) before RFC4180 quoting. */
function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function dispatchStatusBadgeCls(status: string): string {
  if (status === 'Verified') return 'bg-emerald-50 text-emerald-700 border border-emerald-200/70';
  if (status === 'Rejected') return 'bg-rose-50 text-rose-700 border border-rose-200/70';
  return 'bg-amber-50 text-amber-700 border border-amber-200/70';
}

function dispatchStatusDotCls(status: string): string {
  if (status === 'Verified') return 'bg-emerald-500';
  if (status === 'Rejected') return 'bg-rose-500';
  return 'bg-amber-500';
}

function formatRegionHeading(name: string): string {
  const trimmed = (name || '').trim();
  if (!trimmed) return 'Unassigned Region';
  return /region$/i.test(trimmed) ? trimmed : `${trimmed} Region`;
}

const DISPATCH_LIMIT = 20;
const AUDIT_LIMIT = 50;

export default function EmsPage() {
  const toast = useToast();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeView, setActiveView] = useState<
    'dashboard' | 'registry' | 'returns' | 'reports' | 'compliance' | 'stations' | 'users' | 'audit'
  >('dashboard');

  // Dispatches state (server-paginated & filtered)
  const [dispatches, setDispatches] = useState<DispatchItem[]>([]);
  const [dispatchTotal, setDispatchTotal] = useState(0);
  const [dispatchPage, setDispatchPage] = useState(1);
  const [loadingDispatches, setLoadingDispatches] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [purposeFilter, setPurposeFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Returns state
  const [returns, setReturns] = useState<MonthlyReturnItem[]>([]);
  const [loadingReturns, setLoadingReturns] = useState(false);

  // Stats state
  const [stats, setStats] = useState<EmsStats | null>(null);

  // Offices Compliance state (dashboard & overview)
  const [offices, setOffices] = useState<OfficeComplianceItem[]>([]);
  const [compliancePeriodLabel, setCompliancePeriodLabel] = useState('');

  // Audit state (server-side search, filter & pagination)
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(1);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [auditFilter, setAuditFilter] = useState('ALL');
  const [auditSearch, setAuditSearch] = useState('');

  // Reports state (period + station filtered)
  const nowRef = useMemo(() => new Date(), []);
  const yearOptions = useMemo(() => {
    const cur = nowRef.getFullYear();
    return [cur - 2, cur - 1, cur, cur + 1].map(String);
  }, [nowRef]);

  const [reportType, setReportType] = useState<'detailed' | 'monthly_office' | 'national_consolidated' | 'non_compliant'>('detailed');
  const [reportMonth, setReportMonth] = useState(String(nowRef.getMonth() + 1));
  const [reportYear, setReportYear] = useState(String(nowRef.getFullYear()));
  const [reportStationId, setReportStationId] = useState('ALL');
  const [reportDispatches, setReportDispatches] = useState<DispatchItem[]>([]);
  const [reportOffices, setReportOffices] = useState<OfficeComplianceItem[]>([]);
  const [loadingReport, setLoadingReport] = useState(false);

  // Default submit return period: previous month if day <= 10, else current month
  const defaultSubmitPeriod = useMemo(() => {
    const today = new Date();
    if (today.getDate() <= 10) return previousMonth(today);
    return { year: today.getFullYear(), month: today.getMonth() + 1 };
  }, []);

  const [submitReturnYear, setSubmitReturnYear] = useState(String(defaultSubmitPeriod.year));
  const [submitReturnMonth, setSubmitReturnMonth] = useState(String(defaultSubmitPeriod.month));
  const [submitPeriodSummary, setSubmitPeriodSummary] = useState<{
    loading: boolean;
    verifiedCount: number;
    verifiedCost: number;
    pendingCount: number;
    rejectedCount: number;
  }>({ loading: false, verifiedCount: 0, verifiedCost: 0, pendingCount: 0, rejectedCount: 0 });

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingDispatch, setEditingDispatch] = useState<DispatchItem | null>(null);
  const [receiptViewer, setReceiptViewer] = useState<ReceiptViewerState | null>(null);
  const receiptBlobUrlRef = useRef<string | null>(null);

  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [selectedDispatch, setSelectedDispatch] = useState<DispatchItem | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const [submitReturnModalOpen, setSubmitReturnModalOpen] = useState(false);
  const [approveReturnTarget, setApproveReturnTarget] = useState<MonthlyReturnItem | null>(null);
  const [approvingReturn, setApprovingReturn] = useState(false);
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [selectedReturn, setSelectedReturn] = useState<MonthlyReturnItem | null>(null);
  const [unlockReason, setUnlockReason] = useState('');

  // Consignment & PFMA Statement Modals
  const [consignmentModalOpen, setConsignmentModalOpen] = useState(false);
  const [consignmentItem, setConsignmentItem] = useState<DispatchItem | null>(null);

  const [pfmaModalOpen, setPfmaModalOpen] = useState(false);
  const [pfmaYear, setPfmaYear] = useState(nowRef.getFullYear());
  const [pfmaMonth, setPfmaMonth] = useState(nowRef.getMonth() + 1);
  const [pfmaStationId, setPfmaStationId] = useState<number | null>(null);
  const [pfmaStationName, setPfmaStationName] = useState<string>('');
  const [pfmaDispatches, setPfmaDispatches] = useState<DispatchItem[]>([]);
  const [pfmaReturn, setPfmaReturn] = useState<MonthlyReturnItem | null>(null);
  const [loadingPfma, setLoadingPfma] = useState(false);

  const [submitting, setSubmitting] = useState(false);

  // Create Form State
  const [createForm, setCreateForm] = useState({
    dispatchDate: toDateInputValue(new Date()),
    recipientName: '',
    institution: '',
    destination: '',
    emsTrackingNumber: '',
    purpose: EMS_PURPOSES[0] as string,
    referenceNo: '',
    cost: '25.00',
  });
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);

  // Edit Form State
  const [editForm, setEditForm] = useState({
    dispatchDate: '',
    recipientName: '',
    institution: '',
    destination: '',
    emsTrackingNumber: '',
    purpose: EMS_PURPOSES[0] as string,
    referenceNo: '',
    cost: '',
  });
  const [editReceiptFile, setEditReceiptFile] = useState<File | null>(null);
  const [editReceiptPreview, setEditReceiptPreview] = useState<string | null>(null);

  // Dynamic CMS-managed purposes & operational content settings
  const [cmsPurposes, setCmsPurposes] = useState<string[]>([...EMS_PURPOSES]);
  const [cmsSettings, setCmsSettings] = useState({
    monthlyImprest: 500,
    cutoffDay: 5,
    inactivityDays: 7,
    orgName: 'Driver and Vehicle Licensing Authority (DVLA)',
    subVoteLabel: 'Official Postal Logistics & Expedited Mail Service',
  });

  const formatDispatchDate = (val?: string | null) => {
    if (!val) return '—';
    try {
      const d = new Date(val);
      if (isNaN(d.getTime())) return val;
      return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return val;
    }
  };

  // Load current user & listen to /api/auth/me updates from EmsAuthGuard
  useEffect(() => {
    const syncUser = () => {
      const stored = localStorage.getItem('ems_user') || localStorage.getItem('dams_user');
      if (stored) {
        try {
          setCurrentUser(JSON.parse(stored));
        } catch {}
      }
    };
    syncUser();
    const onUserUpdated = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail) setCurrentUser(detail);
      else syncUser();
    };
    window.addEventListener('ems-user-updated', onUserUpdated);
    return () => window.removeEventListener('ems-user-updated', onUserUpdated);
  }, []);

  // Cleanup preview object URLs on unmount
  useEffect(() => {
    return () => {
      if (receiptBlobUrlRef.current) URL.revokeObjectURL(receiptBlobUrlRef.current);
      if (receiptPreview) URL.revokeObjectURL(receiptPreview);
      if (editReceiptPreview) URL.revokeObjectURL(editReceiptPreview);
    };
  }, [receiptPreview, editReceiptPreview]);

  const perms = useMemo(() => emsPerms(currentUser?.role), [currentUser?.role]);

  // Fetch dispatches (with server pagination, status, purpose, date range & search)
  const fetchDispatches = useCallback(async (overridePage?: number) => {
    try {
      setLoadingDispatches(true);
      const targetPage = overridePage ?? dispatchPage;
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (purposeFilter !== 'ALL') params.set('purpose', purposeFilter);
      if (search.trim()) params.set('search', search.trim());
      if (dateFrom) params.set('from', dateFrom);
      if (dateTo) params.set('to', dateTo);
      params.set('page', String(targetPage));
      params.set('limit', String(DISPATCH_LIMIT));

      const res = await fetch(`/api/ems/dispatches?${params.toString()}`, {
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = await res.json();
      const list = data.data || data.dispatches || [];
      if (res.ok && Array.isArray(list)) {
        setDispatches(list);
        setDispatchTotal(Number(data.total ?? list.length));
      }
    } catch (err) {
      console.error('Failed to load dispatches', err);
    } finally {
      setLoadingDispatches(false);
    }
  }, [dispatchPage, statusFilter, purposeFilter, search, dateFrom, dateTo]);

  // Trigger fetchDispatches whenever filters or page change
  useEffect(() => {
    fetchDispatches();
  }, [statusFilter, purposeFilter, dateFrom, dateTo, dispatchPage]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch returns
  const fetchReturns = useCallback(async () => {
    try {
      setLoadingReturns(true);
      const res = await fetch('/api/ems/returns', {
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.returns)) {
        setReturns(data.returns);
      }
    } catch (err) {
      console.error('Failed to load returns', err);
    } finally {
      setLoadingReturns(false);
    }
  }, []);

  // Fetch stats
  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch('/api/ems/stats', {
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok) {
        setStats(data);
      }
    } catch (err) {
      console.error('Failed to load stats', err);
    }
  }, []);

  // Fetch offices compliance
  const fetchOffices = useCallback(async () => {
    try {
      const res = await fetch('/api/ems/offices', {
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.data)) {
        setOffices(data.data);
        if (data.compliancePeriod) setCompliancePeriodLabel(data.compliancePeriod);
      }
    } catch (err) {
      console.error('Failed to load offices', err);
    }
  }, []);

  // Fetch audit logs (server-side search, type & pagination)
  const fetchAudit = useCallback(async (overridePage?: number) => {
    try {
      setLoadingAudit(true);
      const targetPage = overridePage ?? auditPage;
      const params = new URLSearchParams();
      if (auditSearch.trim()) params.set('search', auditSearch.trim());
      if (auditFilter !== 'ALL') params.set('eventType', auditFilter);
      params.set('page', String(targetPage));
      params.set('limit', String(AUDIT_LIMIT));

      const res = await fetch(`/api/ems/audit?${params.toString()}`, {
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.data)) {
        setAuditLogs(data.data);
        setAuditTotal(Number(data.total ?? data.data.length));
      }
    } catch (err) {
      console.error('Failed to load audit logs', err);
    } finally {
      setLoadingAudit(false);
    }
  }, [auditPage, auditFilter, auditSearch]);

  useEffect(() => {
    fetchAudit();
  }, [auditFilter, auditPage]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch dynamic CMS purposes & settings
  const fetchCmsMeta = useCallback(async () => {
    try {
      const res = await fetch('/api/ems/cms', {
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok) {
        if (Array.isArray(data.purposes) && data.purposes.length > 0) {
          setCmsPurposes(data.purposes.map((p: { name: string }) => p.name));
        }
        if (data.settings) {
          setCmsSettings({
            monthlyImprest: Math.max(1, Number(data.settings.monthly_imprest_advance) || 500),
            cutoffDay: Math.max(1, Math.min(28, Number(data.settings.return_cutoff_day) || 5)),
            inactivityDays: Math.max(1, Number(data.settings.inactivity_alert_days) || 7),
            orgName: data.settings.organization_name || 'Driver and Vehicle Licensing Authority (DVLA)',
            subVoteLabel: data.settings.sub_vote_label || 'Official Postal Logistics & Expedited Mail Service',
          });
        }
      }
    } catch (err) {
      console.error('Failed to load CMS metadata', err);
    }
  }, []);

  // Fetch period-filtered Reports data
  const fetchReportData = useCallback(async () => {
    try {
      setLoadingReport(true);
      const dispParams = new URLSearchParams({
        year: reportYear,
        month: reportMonth,
        limit: '500',
      });
      if (!perms.isOfficeScoped && reportStationId !== 'ALL') {
        dispParams.set('stationId', reportStationId);
      }

      const offParams = new URLSearchParams({
        year: reportYear,
        month: reportMonth,
      });

      const [dispRes, offRes] = await Promise.all([
        fetch(`/api/ems/dispatches?${dispParams.toString()}`, { credentials: 'include', headers: authHeaders() }),
        fetch(`/api/ems/offices?${offParams.toString()}`, { credentials: 'include', headers: authHeaders() }),
      ]);
      const [dispData, offData] = await Promise.all([dispRes.json(), offRes.json()]);
      if (dispRes.ok && Array.isArray(dispData.data)) {
        setReportDispatches(dispData.data);
      }
      if (offRes.ok && Array.isArray(offData.data)) {
        const list: OfficeComplianceItem[] = offData.data;
        setReportOffices(
          !perms.isOfficeScoped && reportStationId !== 'ALL'
            ? list.filter((o) => String(o.id) === reportStationId)
            : list
        );
      }
    } catch (err) {
      console.error('Failed to load period report data', err);
    } finally {
      setLoadingReport(false);
    }
  }, [reportYear, reportMonth, reportStationId, perms.isOfficeScoped]);

  useEffect(() => {
    fetchStats();
    fetchReturns();
    fetchOffices();
    fetchCmsMeta();
  }, [fetchStats, fetchReturns, fetchOffices, fetchCmsMeta]);

  useEffect(() => {
    if (activeView === 'reports') {
      fetchReportData();
    }
  }, [activeView, fetchReportData]);

  // Fetch live Verified totals for the selected Submit Monthly Return period
  useEffect(() => {
    if (!submitReturnModalOpen) return;
    let cancelled = false;
    const loadPeriodPreview = async () => {
      setSubmitPeriodSummary((prev) => ({ ...prev, loading: true }));
      try {
        const params = new URLSearchParams({
          year: submitReturnYear,
          month: submitReturnMonth,
          limit: '500',
        });
        const res = await fetch(`/api/ems/dispatches?${params.toString()}`, {
          credentials: 'include',
          headers: authHeaders(),
        });
        const data = await res.json();
        const rows: DispatchItem[] = Array.isArray(data.data) ? data.data : [];
        if (!cancelled) {
          const verified = rows.filter((r) => r.status === 'Verified');
          const pending = rows.filter((r) => r.status === 'Pending');
          const rejected = rows.filter((r) => r.status === 'Rejected');
          setSubmitPeriodSummary({
            loading: false,
            verifiedCount: verified.length,
            verifiedCost: verified.reduce((acc, r) => acc + parseFloat(r.cost || '0'), 0),
            pendingCount: pending.length,
            rejectedCount: rejected.length,
          });
        }
      } catch {
        if (!cancelled) {
          setSubmitPeriodSummary({ loading: false, verifiedCount: 0, verifiedCost: 0, pendingCount: 0, rejectedCount: 0 });
        }
      }
    };
    loadPeriodPreview();
    return () => {
      cancelled = true;
    };
  }, [submitReturnModalOpen, submitReturnYear, submitReturnMonth]);

  // Open PFMA Statement with real live data for a specific period + optional station
  const openPfmaStatement = async (opts?: { year?: number; month?: number; stationId?: number | null; stationName?: string }) => {
    const targetYear = opts?.year ?? Number(reportYear);
    const targetMonth = opts?.month ?? Number(reportMonth);
    const targetStationId =
      opts?.stationId !== undefined
        ? opts.stationId
        : perms.isOfficeScoped
        ? currentUser?.stationId ?? null
        : reportStationId !== 'ALL'
        ? Number(reportStationId)
        : null;

    const resolvedStationName =
      opts?.stationName ||
      (targetStationId
        ? offices.find((o) => o.id === targetStationId)?.name || currentUser?.stationName || `Station #${targetStationId}`
        : perms.isOfficeScoped
        ? currentUser?.stationName || offices[0]?.name || 'Assigned Station'
        : 'All DVLA Stations (National)');

    setPfmaYear(targetYear);
    setPfmaMonth(targetMonth);
    setPfmaStationId(targetStationId);
    setPfmaStationName(resolvedStationName);
    setPfmaModalOpen(true);
    setLoadingPfma(true);

    try {
      const dispParams = new URLSearchParams({
        year: String(targetYear),
        month: String(targetMonth),
        status: 'Verified',
        limit: '500',
      });
      if (targetStationId) dispParams.set('stationId', String(targetStationId));

      const retParams = new URLSearchParams({
        year: String(targetYear),
        month: String(targetMonth),
      });
      if (targetStationId) retParams.set('stationId', String(targetStationId));

      const [dispRes, retRes] = await Promise.all([
        fetch(`/api/ems/dispatches?${dispParams.toString()}`, { credentials: 'include', headers: authHeaders() }),
        fetch(`/api/ems/returns?${retParams.toString()}`, { credentials: 'include', headers: authHeaders() }),
      ]);
      const [dispData, retData] = await Promise.all([dispRes.json(), retRes.json()]);

      setPfmaDispatches(dispRes.ok && Array.isArray(dispData.data) ? dispData.data : []);
      const matchingReturns: MonthlyReturnItem[] = retRes.ok && Array.isArray(retData.returns) ? retData.returns : [];
      if (targetStationId) {
        setPfmaReturn(matchingReturns.find((r) => r.stationId === targetStationId) || null);
      } else {
        setPfmaReturn(matchingReturns[0] || null);
      }
    } catch (err) {
      console.error('Failed to load PFMA statement data', err);
      toast.error('Could not load PFMA statement data for the selected period.', 'PFMA Load Error');
    } finally {
      setLoadingPfma(false);
    }
  };

  // Securely open Receipt Voucher Viewer (image & PDF via authenticated object URL)
  const openReceiptViewer = async (d: DispatchItem) => {
    if (receiptBlobUrlRef.current) {
      URL.revokeObjectURL(receiptBlobUrlRef.current);
      receiptBlobUrlRef.current = null;
    }

    setReceiptViewer({
      dispatchId: d.id,
      trackingNumber: d.emsTrackingNumber,
      url: null,
      mime: d.receiptMime || 'application/octet-stream',
      filename: d.receiptOriginalName || `${d.emsTrackingNumber}_receipt`,
      loading: true,
      error: null,
    });

    try {
      const res = await fetch(`/api/ems/dispatches/${d.id}/receipt`, {
        credentials: 'include',
        headers: authHeaders(false),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'Could not load receipt voucher.');
      }

      const contentType = res.headers.get('Content-Type') || d.receiptMime || 'image/jpeg';
      const headerFilename = res.headers.get('X-Receipt-Filename') || d.receiptOriginalName || `${d.emsTrackingNumber}_receipt`;
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      receiptBlobUrlRef.current = objUrl;

      setReceiptViewer({
        dispatchId: d.id,
        trackingNumber: d.emsTrackingNumber,
        url: objUrl,
        mime: contentType,
        filename: headerFilename,
        loading: false,
        error: null,
      });
    } catch (err: any) {
      setReceiptViewer((prev) =>
        prev
          ? {
              ...prev,
              loading: false,
              error: err?.message || 'Unable to retrieve receipt voucher.',
            }
          : null
      );
    }
  };

  const closeReceiptViewer = () => {
    if (receiptBlobUrlRef.current) {
      URL.revokeObjectURL(receiptBlobUrlRef.current);
      receiptBlobUrlRef.current = null;
    }
    setReceiptViewer(null);
  };

  // Upload helper (attaches Authorization Bearer header, returns nested receipt payload)
  const uploadReceiptVoucher = async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const uploadRes = await fetch('/api/ems/upload', {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders(false),
      body: formData,
    });
    const uploadData = await uploadRes.json().catch(() => ({}));
    if (!uploadRes.ok) {
      throw new Error(uploadData.message || 'Failed to upload receipt voucher.');
    }
    return {
      file: uploadData.file as string,
      originalName: (uploadData.originalName || file.name) as string,
      mime: uploadData.mime as string,
    };
  };

  // Handle Create Dispatch (fixed Auth header, upload field names & nested receipt object)
  const handleCreateDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptFile) {
      toast.warning('Please attach the GhanaPost receipt voucher (JPG, PNG, or PDF).', 'Receipt Required');
      return;
    }

    setSubmitting(true);
    try {
      const uploadedReceipt = await uploadReceiptVoucher(receiptFile);

      const payload = {
        ...createForm,
        cost: Number(createForm.cost),
        receipt: uploadedReceipt,
      };

      const res = await fetch('/api/ems/dispatches', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.message || 'Failed to record postal dispatch.', 'EMS Action Failed');
        return;
      }

      toast.success(
        `Postal Dispatch #${data.emsTrackingNumber || createForm.emsTrackingNumber} (${data.referenceId || ''}) successfully recorded!`,
        'Dispatch Logged'
      );
      setCreateModalOpen(false);
      setCreateForm({
        dispatchDate: toDateInputValue(new Date()),
        recipientName: '',
        institution: '',
        destination: '',
        emsTrackingNumber: '',
        purpose: cmsPurposes[0] || EMS_PURPOSES[0],
        referenceNo: '',
        cost: '25.00',
      });
      if (receiptPreview) URL.revokeObjectURL(receiptPreview);
      setReceiptFile(null);
      setReceiptPreview(null);
      setDispatchPage(1);
      fetchDispatches(1);
      fetchStats();
      fetchOffices();
      fetchAudit(1);
    } catch (err: any) {
      toast.error(err?.message || 'Network error while saving postal dispatch.', 'EMS Action Failed');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Edit / Resubmit Dispatch Modal
  const openEditDispatchModal = (d: DispatchItem) => {
    setEditingDispatch(d);
    setEditForm({
      dispatchDate: toDateInputValue(d.dispatchDate),
      recipientName: d.recipientName,
      institution: d.institution,
      destination: d.destination,
      emsTrackingNumber: d.emsTrackingNumber,
      purpose: d.purpose,
      referenceNo: d.referenceNo,
      cost: parseFloat(d.cost || '0').toFixed(2),
    });
    if (editReceiptPreview) URL.revokeObjectURL(editReceiptPreview);
    setEditReceiptFile(null);
    setEditReceiptPreview(null);
    setEditModalOpen(true);
  };

  // Submit Edit / Resubmit Dispatch (PUT /api/ems/dispatches/[id])
  const handleUpdateDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDispatch) return;

    setSubmitting(true);
    try {
      let receiptPayload: { file: string; originalName: string; mime: string } | undefined = undefined;
      if (editReceiptFile) {
        receiptPayload = await uploadReceiptVoucher(editReceiptFile);
      }

      const payload: Record<string, unknown> = {
        ...editForm,
        cost: Number(editForm.cost),
        ...(receiptPayload ? { receipt: receiptPayload } : {}),
      };

      const res = await fetch(`/api/ems/dispatches/${editingDispatch.id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.message || 'Could not update dispatch record.', 'Update Failed');
        return;
      }

      toast.success(
        editingDispatch.status === 'Rejected'
          ? `Dispatch ${editingDispatch.referenceId} corrected and resubmitted for Manager verification.`
          : `Dispatch ${editingDispatch.referenceId} updated successfully.`,
        editingDispatch.status === 'Rejected' ? 'Resubmitted' : 'Dispatch Updated'
      );
      setEditModalOpen(false);
      setEditingDispatch(null);
      if (editReceiptPreview) URL.revokeObjectURL(editReceiptPreview);
      setEditReceiptFile(null);
      setEditReceiptPreview(null);
      fetchDispatches();
      fetchStats();
      fetchAudit(1);
    } catch (err: any) {
      toast.error(err?.message || 'Network error while updating dispatch.', 'Update Failed');
    } finally {
      setSubmitting(false);
    }
  };

  // Manager Verify / Reject
  const handleVerifyDispatch = async (dispatchId: number, status: 'Verified' | 'Rejected') => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/ems/dispatches/${dispatchId}/verify`, {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(),
        body: JSON.stringify({
          status,
          rejectionReason: status === 'Rejected' ? rejectionReason.trim() : undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.message || 'Verification update failed.', 'Verification Failed');
        return;
      }

      toast.success(`Postal Dispatch #${selectedDispatch?.emsTrackingNumber} marked as ${status}.`, 'Verification Saved');
      setVerifyModalOpen(false);
      setSelectedDispatch(null);
      setRejectionReason('');
      fetchDispatches();
      fetchStats();
      fetchAudit(1);
    } catch {
      toast.error('Network error during verification.', 'Verification Failed');
    } finally {
      setSubmitting(false);
    }
  };

  // Submit Monthly Return (with selected Month & Year)
  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/ems/returns', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(),
        body: JSON.stringify({
          year: Number(submitReturnYear),
          month: Number(submitReturnMonth),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.message || 'Failed to submit monthly return.', 'Submission Failed');
        return;
      }

      toast.success(data.message || 'Monthly return submitted to HQ Directorate successfully!', 'Return Submitted');
      setSubmitReturnModalOpen(false);
      fetchReturns();
      fetchStats();
      fetchOffices();
      fetchAudit(1);
    } catch {
      toast.error('Network error submitting monthly return.', 'Submission Failed');
    } finally {
      setSubmitting(false);
    }
  };

  // Director / Super Admin Approve Return (via ConfirmModal — NO native confirm())
  const handleConfirmApproveReturn = async () => {
    if (!approveReturnTarget) return;
    setApprovingReturn(true);
    try {
      const res = await fetch(`/api/ems/returns/${approveReturnTarget.id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: authHeaders(),
        body: JSON.stringify({ action: 'approve' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(data.message || 'Monthly postal return approved by Directorate.', 'Return Approved');
        setApproveReturnTarget(null);
        fetchReturns();
        fetchOffices();
        fetchAudit(1);
      } else {
        toast.error(data.message || 'Failed to approve return.', 'Approval Failed');
      }
    } catch {
      toast.error('Network error approving return.', 'Approval Failed');
    } finally {
      setApprovingReturn(false);
    }
  };

  // Super Admin Unlock Return
  const handleUnlockReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReturn || unlockReason.trim().length < 5) {
      toast.warning('Please enter a clear justification (at least 5 characters).', 'Justification Required');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/ems/returns/${selectedReturn.id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: authHeaders(),
        body: JSON.stringify({ action: 'unlock', unlockReason: unlockReason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(data.message || 'Monthly return unlocked for correction.', 'Return Unlocked');
        setUnlockModalOpen(false);
        setSelectedReturn(null);
        setUnlockReason('');
        fetchReturns();
        fetchOffices();
        fetchAudit(1);
      } else {
        toast.error(data.message || 'Failed to unlock return.', 'Unlock Failed');
      }
    } catch {
      toast.error('Network error unlocking return.', 'Unlock Failed');
    } finally {
      setSubmitting(false);
    }
  };

  // Formula-Safe CSV Export Helper
  const exportToCSV = (rows: Record<string, unknown>[], filename: string) => {
    if (!rows.length) {
      toast.warning('No data available to export.', 'Export Skipped');
      return;
    }
    const headers = Object.keys(rows[0]).map(escapeCsvCell).join(',');
    const csvContent = [
      headers,
      ...rows.map((r) => Object.values(r).map(escapeCsvCell).join(',')),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${filename}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success(`Exported ${rows.length} record(s) to ${filename}.csv.`, 'Export Complete');
  };

  // Dashboard Imprest computation (National combined allocation for HQ, single-station for office-scoped)
  const activeStationCount = stats?.activeStationCount || Math.max(1, offices.length || 1);
  const imprestAllocation = perms.isOfficeScoped
    ? cmsSettings.monthlyImprest
    : cmsSettings.monthlyImprest * activeStationCount;
  const monthTotalCost = Number(stats?.month.totalCost ?? 0);
  const imprestPct = imprestAllocation > 0 ? Math.round((monthTotalCost / imprestAllocation) * 100) : 0;
  const imprestStatus =
    imprestPct > 100
      ? { label: 'Over Budget', cls: 'bg-rose-50 text-rose-700 border-rose-200/70', dot: 'bg-rose-500' }
      : imprestPct >= 85
      ? { label: 'Near Limit', cls: 'bg-amber-50 text-amber-700 border-amber-200/70', dot: 'bg-amber-500' }
      : { label: 'Within Budget', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/70', dot: 'bg-emerald-500' };

  // Report derived aggregations
  const reportUniqueRegions = useMemo(() => {
    return Array.from(new Set(reportOffices.map((o) => o.regionName))).filter(Boolean);
  }, [reportOffices]);
  const reportPeriodTotalLetters = useMemo(
    () => reportDispatches.length,
    [reportDispatches]
  );
  const reportPeriodTotalCost = useMemo(
    () => reportDispatches.reduce((sum, d) => sum + parseFloat(d.cost || '0'), 0),
    [reportDispatches]
  );

  // PFMA Statement computed values
  const pfmaTotalCost = useMemo(
    () => pfmaDispatches.reduce((sum, d) => sum + parseFloat(d.cost || '0'), 0),
    [pfmaDispatches]
  );
  const pfmaImprestAdvance = pfmaStationId
    ? cmsSettings.monthlyImprest
    : cmsSettings.monthlyImprest * activeStationCount;

  // Pagination math
  const dispatchTotalPages = Math.max(1, Math.ceil(dispatchTotal / DISPATCH_LIMIT));
  const auditTotalPages = Math.max(1, Math.ceil(auditTotal / AUDIT_LIMIT));

  // Hide background shell during print if an official printable modal is open
  const isPrintableModalOpen = consignmentModalOpen || pfmaModalOpen;

  return (
    <div className="flex h-screen bg-[#f7f8fa] text-zinc-900 font-sans overflow-hidden print:h-auto print:overflow-visible print:block">
      {/* ── Dedicated GhanaPost EMS Sidebar ── */}
      <EmsSidebar
        collapsed={collapsed}
        onCollapseChange={setCollapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        activeView={activeView}
        onSelectView={(v) => setActiveView(v)}
      />

      {/* ── Main Canvas ── */}
      <div
        className={`flex-1 flex flex-col h-screen overflow-hidden transition-all duration-300 ml-0 ${
          collapsed ? 'md:ml-20' : 'md:ml-64'
        } print:h-auto print:overflow-visible print:ml-0 ${isPrintableModalOpen ? 'print:hidden' : ''}`}
      >
        {/* Dedicated GhanaPost EMS Top Header */}
        <EmsHeader
          onToggleSidebar={() => setMobileOpen(true)}
          activeView={activeView}
          pendingCount={stats?.month.pendingCount || 0}
          totalLettersMonth={stats?.month.totalLetters || 0}
          totalCostMonth={stats?.month.totalCost || 0}
          onOpenNewDispatch={perms.canCreateDispatch ? () => setCreateModalOpen(true) : undefined}
        />

        {/* Content Container */}
        <main className="flex-1 overflow-y-auto px-5 py-6 sm:px-8 sm:py-7 print:overflow-visible print:p-0">
          <div className="max-w-[1440px] mx-auto space-y-6">
          {/* ══════════════════════════════════════════════════════════
              VIEW 1: EMS DASHBOARD (Editorial Executive Overview)
             ══════════════════════════════════════════════════════════ */}
          {activeView === 'dashboard' && (
            <div className="space-y-6">
              {/* 4 Sculpted KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="fintech-kpi p-6 flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-zinc-400">
                      Monthly Spend
                    </span>
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                      <DollarSign className="w-4 h-4" />
                    </div>
                  </div>
                  <div>
                    <h3 className="text-[28px] font-bold text-zinc-950 tracking-[-0.03em] leading-none tabular-nums">
                      {formatGHS(stats?.month.totalCost ?? 0)}
                    </h3>
                    <p className="text-[11.5px] text-zinc-500 font-medium mt-2">
                      Postage imprest incurred ({stats?.currentPeriod || 'Current Month'})
                    </p>
                  </div>
                </div>

                <div className="fintech-kpi p-6 flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-zinc-400">
                      Letters Dispatched
                    </span>
                    <div className="w-9 h-9 rounded-xl bg-zinc-100 text-zinc-800 flex items-center justify-center shrink-0">
                      <Send className="w-4 h-4" />
                    </div>
                  </div>
                  <div>
                    <h3 className="text-[28px] font-bold text-zinc-950 tracking-[-0.03em] leading-none tabular-nums">
                      {stats?.month.totalLetters ?? 0}
                    </h3>
                    <p className="text-[11.5px] text-emerald-700 font-medium mt-2">
                      {stats?.month.verifiedCount ?? 0} verified &bull; {stats?.month.pendingCount ?? 0} pending
                    </p>
                  </div>
                </div>

                <div className="fintech-kpi p-6 flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-zinc-400">
                      Year-to-Date Spend
                    </span>
                    <div className="w-9 h-9 rounded-xl bg-zinc-100 text-zinc-800 flex items-center justify-center shrink-0">
                      <TrendingUp className="w-4 h-4" />
                    </div>
                  </div>
                  <div>
                    <h3 className="text-[28px] font-bold text-zinc-950 tracking-[-0.03em] leading-none tabular-nums">
                      {formatGHS(stats?.year.totalCost ?? 0)}
                    </h3>
                    <p className="text-[11.5px] text-zinc-500 font-medium mt-2 tabular-nums">
                      {stats?.year.totalLetters ?? 0} dispatches recorded YTD
                    </p>
                  </div>
                </div>

                <div className="fintech-kpi p-6 flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-zinc-400">
                      Avg Cost / Letter
                    </span>
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                      <BadgeCheck className="w-4 h-4" />
                    </div>
                  </div>
                  <div>
                    <h3 className="text-[28px] font-bold text-zinc-950 tracking-[-0.03em] leading-none tabular-nums">
                      GHS {stats?.month.avgCostPerLetter ?? '0.00'}
                    </h3>
                    <p className="text-[11.5px] text-zinc-500 font-medium mt-2">
                      Current tariff efficiency
                    </p>
                  </div>
                </div>
              </div>

              {/* Imprest Liquidity Architectural Card */}
              <div className="p-6 bg-white fintech-card space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-11 h-11 rounded-2xl bg-zinc-950 text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-8px_rgba(9,9,11,0.5)]">
                      <DollarSign className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[15px] font-bold text-zinc-950 tracking-[-0.015em]">
                          {perms.isOfficeScoped
                            ? 'Station Postage Imprest Liquidity'
                            : 'National Postage Imprest Liquidity'}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold border ${imprestStatus.cls}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${imprestStatus.dot}`} />
                          {imprestStatus.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-zinc-100 text-zinc-500">
                          PFMA Act 921
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        {perms.isOfficeScoped
                          ? `Monthly operating advance for ${currentUser?.stationName || 'your assigned station'}`
                          : `Combined monthly allocation across ${activeStationCount} active DVLA stations (${formatGHS(cmsSettings.monthlyImprest)} / station)`}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200/80 bg-zinc-50/90 border border-zinc-200/70 rounded-2xl overflow-hidden shrink-0">
                    <div className="px-4 py-2.5">
                      <span className="text-[10px] text-zinc-400 block uppercase font-semibold tracking-wider">Advance</span>
                      <span className="font-bold text-zinc-950 text-sm tabular-nums">{formatGHS(imprestAllocation)}</span>
                    </div>
                    <div className="px-4 py-2.5">
                      <span className="text-[10px] text-zinc-400 block uppercase font-semibold tracking-wider">Dispatched</span>
                      <span className="font-bold text-emerald-700 text-sm tabular-nums">{formatGHS(monthTotalCost)}</span>
                    </div>
                    <div className="px-4 py-2.5">
                      <span className="text-[10px] text-zinc-400 block uppercase font-semibold tracking-wider">Balance</span>
                      <span className="font-bold text-zinc-950 text-sm tabular-nums">
                        {formatGHS(Math.max(0, imprestAllocation - monthTotalCost))}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Sleek Thin Utilization Bar */}
                <div className="space-y-2">
                  <div className="flex justify-between text-[11.5px] font-medium text-zinc-500 tabular-nums">
                    <span>
                      Utilization <strong className="text-zinc-950 ml-1">{Math.min(999, imprestPct)}%</strong>
                    </span>
                    <span>
                      Reserve <strong className="text-zinc-950 ml-1">{Math.max(0, 100 - imprestPct)}%</strong>
                    </span>
                  </div>
                  <div className="h-2 w-full bg-zinc-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        imprestPct > 100 ? 'bg-rose-600' : imprestPct >= 85 ? 'bg-amber-500' : 'bg-emerald-600'
                      }`}
                      style={{ width: `${Math.min(100, imprestPct)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Matrix & Operational Alerts Split */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* National Office Submission Matrix */}
                <div className="lg:col-span-2 p-6 bg-white fintech-card space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <h3 className="text-[15px] font-bold text-zinc-950 tracking-[-0.015em]">
                        {perms.isOfficeScoped ? 'Office Submission Status' : 'National Office Submission Matrix'}
                      </h3>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        Return compliance for {compliancePeriodLabel || 'previous completed month'} (due 5th)
                      </p>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] font-medium text-zinc-600">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        <span>Submitted</span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        <span>Pending</span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-rose-500" />
                        <span>Missing</span>
                      </span>
                    </div>
                  </div>

                  <div className="overflow-x-auto -mx-2 px-2">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-zinc-100 text-zinc-400 font-semibold uppercase text-[10.5px] tracking-[0.06em]">
                          <th className="py-3 px-3">Office</th>
                          <th className="py-3 px-3">Region</th>
                          <th className="py-3 px-3 text-right">Letters (Mo)</th>
                          <th className="py-3 px-3 text-right">Postage Spend</th>
                          <th className="py-3 px-3 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100/90 text-zinc-800">
                        {offices.slice(0, 6).map((o) => (
                          <tr key={o.id} className="hover:bg-zinc-50/70 transition-colors">
                            <td className="py-3.5 px-3 font-semibold text-zinc-950">{o.name}</td>
                            <td className="py-3.5 px-3 text-zinc-500">{o.regionName}</td>
                            <td className="py-3.5 px-3 text-right font-semibold text-zinc-800 tabular-nums">{o.lettersThisMonth}</td>
                            <td className="py-3.5 px-3 text-right font-semibold text-zinc-950 tabular-nums">{formatGHS(o.costThisMonth)}</td>
                            <td className="py-3.5 px-3 text-center">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-semibold ${
                                  o.compliance === 'Green'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : o.compliance === 'Yellow'
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    o.compliance === 'Green'
                                      ? 'bg-emerald-500'
                                      : o.compliance === 'Yellow'
                                      ? 'bg-amber-500'
                                      : 'bg-rose-500'
                                  }`}
                                />
                                {o.compliance === 'Green' ? 'Submitted' : o.compliance === 'Yellow' ? 'Pending' : 'Not Submitted'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setActiveView('compliance')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-zinc-700 hover:text-zinc-950 bg-zinc-100/80 hover:bg-zinc-200/70 transition cursor-pointer"
                    >
                      <span>Open CMS Directory</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Operational Alerts Rail */}
                <div className="p-6 bg-white fintech-card space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[15px] font-bold text-zinc-950 tracking-[-0.015em]">
                      Operational Alerts
                    </h3>
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  </div>

                  <div className="space-y-3 text-xs">
                    {/* Monthly Return Deadline Notice */}
                    <div className="p-4 rounded-2xl bg-zinc-50/90 border border-zinc-200/70 space-y-1">
                      <div className="flex items-center gap-2 font-semibold text-zinc-950">
                        <Calendar className="w-3.5 h-3.5 text-zinc-600" />
                        <span>Monthly Return Cutoff: {cmsSettings.cutoffDay}th</span>
                      </div>
                      <p className="text-[11.5px] text-zinc-500 leading-relaxed">
                        Verified dispatches auto-compile into the monthly return and lock upon submission (due by the {cmsSettings.cutoffDay}th of the following month).
                      </p>
                    </div>

                    {/* Pending Verification Notice */}
                    {(stats?.month.pendingCount ?? 0) > 0 && (
                      <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/70 space-y-1">
                        <div className="flex items-center justify-between font-semibold text-amber-950">
                          <span className="flex items-center gap-2">
                            <Clock className="w-3.5 h-3.5 text-amber-600" />
                            <span>Pending Verification</span>
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-950 font-bold text-[10px] tabular-nums">
                            {stats?.month.pendingCount}
                          </span>
                        </div>
                        <p className="text-[11.5px] text-amber-800/90 leading-relaxed">
                          {stats?.month.pendingCount} dispatch{stats?.month.pendingCount === 1 ? '' : 'es'} awaiting Station Manager voucher approval.
                        </p>
                      </div>
                    )}

                    {/* Inactive Stations (7-day rule) */}
                    <div className="pt-1">
                      <div className="flex items-center justify-between mb-2.5">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                          {cmsSettings.inactivityDays}-Day Inactivity Watch
                        </span>
                        <span className="text-[11px] font-semibold text-zinc-500 tabular-nums">
                          {stats?.inactiveStations?.length ?? 0} office{(stats?.inactiveStations?.length ?? 0) === 1 ? '' : 's'}
                        </span>
                      </div>
                      {stats?.inactiveStations && stats.inactiveStations.length > 0 ? (
                        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                          {stats.inactiveStations.slice(0, 4).map((st) => (
                            <div
                              key={st.stationId}
                              className="p-3 rounded-xl border border-zinc-200/70 bg-white flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <span className="font-semibold text-zinc-950 block truncate">{st.stationName}</span>
                                <span className="text-[10.5px] text-zinc-400 block truncate">{st.regionName}</span>
                              </div>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 shrink-0">
                                {cmsSettings.inactivityDays}+ Days
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/60 text-xs text-emerald-800 font-medium">
                          All stations in scope active within the last {cmsSettings.inactivityDays} days.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Expenditure Analytics Split */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Cost by Purpose */}
                <div className="p-6 bg-white fintech-card space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-[15px] font-bold text-zinc-950 tracking-[-0.015em]">
                        Expenditure by Purpose
                      </h3>
                      <p className="text-xs text-zinc-500 mt-0.5">Distribution across official correspondence types</p>
                    </div>
                  </div>

                  <div className="space-y-3.5">
                    {(() => {
                      const items = stats?.purposeBreakdown || [];
                      if (items.length === 0) {
                        return (
                          <p className="text-xs text-zinc-400 py-6 text-center">No expenditure recorded yet this year.</p>
                        );
                      }
                      const totalPurposeSpend = items.reduce((sum, i) => sum + Number(i.totalCost || 0), 0) || 1;
                      return items.map((item) => {
                        const pct = Math.min(100, Math.round((Number(item.totalCost || 0) / totalPurposeSpend) * 100));
                        return (
                          <div key={item.purpose} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs gap-2">
                              <div className="min-w-0">
                                <span className="font-semibold text-zinc-950 truncate block">{item.purpose}</span>
                                <span className="text-[11px] text-zinc-400">{item.count} dispatches &bull; {pct}%</span>
                              </div>
                              <span className="font-semibold text-zinc-950 text-sm tabular-nums shrink-0">
                                {formatGHS(item.totalCost)}
                              </span>
                            </div>
                            <div className="h-1.5 w-full bg-zinc-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-emerald-600 rounded-full transition-all duration-500"
                                style={{ width: `${Math.max(4, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>

                {/* Top Spending Offices Leaderboard */}
                <div className="p-6 bg-white fintech-card space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-[15px] font-bold text-zinc-950 tracking-[-0.015em]">
                        {perms.isOfficeScoped ? 'Station Expenditure Summary' : 'Top Spending Offices'}
                      </h3>
                      <p className="text-xs text-zinc-500 mt-0.5">Highest postal outlay by DVLA station (YTD)</p>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {(stats?.topOffices || []).length === 0 ? (
                      <p className="text-xs text-zinc-400 py-6 text-center">No station expenditure recorded yet this year.</p>
                    ) : (
                      stats?.topOffices?.map((office, idx) => (
                        <div
                          key={office.stationId}
                          className="px-3.5 py-3 rounded-2xl border border-zinc-100 hover:border-zinc-200/90 bg-zinc-50/50 hover:bg-white flex items-center justify-between text-xs transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-full font-bold text-[11px] flex items-center justify-center shrink-0 tabular-nums ${
                                idx === 0
                                  ? 'bg-zinc-950 text-white'
                                  : 'bg-zinc-200/70 text-zinc-700'
                              }`}
                            >
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <div className="min-w-0">
                              <span className="font-semibold text-zinc-950 block truncate">{office.stationName}</span>
                              <span className="text-[11px] text-zinc-400 block truncate">{office.regionName}</span>
                            </div>
                          </div>
                          <div className="text-right shrink-0 ml-3">
                            <span className="font-semibold text-zinc-950 block tabular-nums">{formatGHS(office.totalCost)}</span>
                            <span className="text-[10.5px] text-zinc-400 tabular-nums">{office.letterCount} letters</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              VIEW 2: DISPATCH REGISTER (Filters, Date Range, Pagination, Edit/Resubmit)
             ══════════════════════════════════════════════════════════ */}
          {activeView === 'registry' && (
            <div className="space-y-5">
              {/* Sleek Filter Bar */}
              <div className="p-4 bg-white fintech-card space-y-3">
                <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setDispatchPage(1);
                      fetchDispatches(1);
                    }}
                    className="flex items-center gap-2 flex-1 lg:max-w-md"
                  >
                    <div className="relative flex-1">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search recipient, tracking, or ref..."
                        className="w-full bg-zinc-50/90 border border-zinc-200/80 rounded-full pl-10 pr-8 py-2 text-xs font-medium text-zinc-950 focus:bg-white focus:border-zinc-900 outline-none transition"
                      />
                      {search && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearch('');
                            setDispatchPage(1);
                            window.setTimeout(() => fetchDispatches(1), 0);
                          }}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                          aria-label="Clear search"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="submit"
                      className="px-3.5 py-2 rounded-full bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold transition cursor-pointer shrink-0"
                    >
                      Search
                    </button>
                  </form>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <Select
                      value={statusFilter}
                      onValueChange={(v) => {
                        setStatusFilter(v);
                        setDispatchPage(1);
                      }}
                    >
                      <SelectTrigger className="w-full sm:w-[165px] h-9 text-xs font-medium rounded-full">
                        <SelectValue placeholder="All Statuses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Statuses</SelectItem>
                        <SelectItem value="Pending">Pending Verification</SelectItem>
                        <SelectItem value="Verified">Verified</SelectItem>
                        <SelectItem value="Rejected">Rejected</SelectItem>
                      </SelectContent>
                    </Select>

                    <Select
                      value={purposeFilter}
                      onValueChange={(v) => {
                        setPurposeFilter(v);
                        setDispatchPage(1);
                      }}
                    >
                      <SelectTrigger className="w-full sm:w-[185px] h-9 text-xs font-medium rounded-full">
                        <SelectValue placeholder="All Purposes" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Purposes</SelectItem>
                        {cmsPurposes.map((p) => (
                          <SelectItem key={p} value={p}>
                            {p}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <button
                      type="button"
                      onClick={() => fetchDispatches()}
                      className="w-9 h-9 rounded-full border border-zinc-200/80 bg-white hover:bg-zinc-50 text-zinc-500 hover:text-zinc-950 flex items-center justify-center transition cursor-pointer"
                      title="Refresh Logbook"
                    >
                      <RefreshCw className={`w-4 h-4 ${loadingDispatches ? 'animate-spin' : ''}`} />
                    </button>

                    {perms.canCreateDispatch && (
                      <button
                        type="button"
                        onClick={() => setCreateModalOpen(true)}
                        className="px-4 py-2 rounded-full bg-zinc-950 hover:bg-emerald-700 text-white font-semibold text-xs shadow-[0_8px_20px_-8px_rgba(9,9,11,0.45)] flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <PlusCircle className="w-4 h-4 text-white" />
                        <span>Log Dispatch</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Date-Range Filter Row */}
                <div className="flex flex-wrap items-center gap-2.5 pt-2.5 border-t border-zinc-100">
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-zinc-500">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Date Range:</span>
                  </div>
                  <input
                    type="date"
                    aria-label="From date"
                    value={dateFrom}
                    onChange={(e) => {
                      setDateFrom(e.target.value);
                      setDispatchPage(1);
                    }}
                    className="h-8 px-3 rounded-full bg-zinc-50/90 border border-zinc-200/80 text-xs font-medium text-zinc-800 outline-none focus:border-emerald-600"
                  />
                  <span className="text-xs text-zinc-400">to</span>
                  <input
                    type="date"
                    aria-label="To date"
                    value={dateTo}
                    onChange={(e) => {
                      setDateTo(e.target.value);
                      setDispatchPage(1);
                    }}
                    className="h-8 px-3 rounded-full bg-zinc-50/90 border border-zinc-200/80 text-xs font-medium text-zinc-800 outline-none focus:border-emerald-600"
                  />
                  {(statusFilter !== 'ALL' || purposeFilter !== 'ALL' || dateFrom || dateTo || search) && (
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter('ALL');
                        setPurposeFilter('ALL');
                        setDateFrom('');
                        setDateTo('');
                        setSearch('');
                        setDispatchPage(1);
                      }}
                      className="px-3 py-1 rounded-full text-[11px] font-semibold text-zinc-600 hover:text-zinc-950 bg-zinc-100 hover:bg-zinc-200 transition cursor-pointer"
                    >
                      Clear Filters
                    </button>
                  )}
                  <span className="ml-auto text-[11px] font-medium text-zinc-400 tabular-nums">
                    {dispatchTotal} record{dispatchTotal === 1 ? '' : 's'}
                  </span>
                </div>
              </div>

              {/* Official Dispatch Register Table */}
              <div className="bg-white fintech-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-100 bg-zinc-50/70 text-zinc-400 font-semibold uppercase text-[10.5px] tracking-[0.06em]">
                        <th className="py-3.5 px-4">Date</th>
                        <th className="py-3.5 px-4">Tracking &amp; Ref</th>
                        <th className="py-3.5 px-4">Recipient &amp; Destination</th>
                        <th className="py-3.5 px-4">Purpose</th>
                        <th className="py-3.5 px-4 text-right">Cost</th>
                        <th className="py-3.5 px-4 text-center">Voucher</th>
                        <th className="py-3.5 px-4">Station</th>
                        <th className="py-3.5 px-4 text-center">Status</th>
                        <th className="py-3.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100/90 text-zinc-800">
                      {loadingDispatches ? (
                        <tr>
                          <td colSpan={9} className="py-14 text-center">
                            <LogoSpinner size="sm" label="Loading dispatch register..." />
                          </td>
                        </tr>
                      ) : dispatches.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-14 text-center text-zinc-400 font-medium">
                            No dispatch records found matching your filters.
                          </td>
                        </tr>
                      ) : (
                        dispatches.map((d) => (
                          <tr key={d.id} className="hover:bg-zinc-50/70 transition-colors">
                            <td className="py-3.5 px-4 text-zinc-500 whitespace-nowrap tabular-nums">{formatDispatchDate(d.dispatchDate)}</td>
                            <td className="py-3.5 px-4">
                              <span className="font-mono font-semibold text-zinc-950 block">{d.emsTrackingNumber}</span>
                              <span className="text-[10.5px] text-zinc-400 font-mono">{d.referenceId || d.referenceNo}</span>
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="font-semibold text-zinc-950 block">{d.recipientName}</span>
                              <span className="text-[11px] text-zinc-500">
                                {d.institution ? `${d.institution} · ` : ''}
                                {d.destination}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-zinc-600 text-[11.5px] font-medium">{d.purpose}</td>
                            <td className="py-3.5 px-4 text-right font-semibold text-zinc-950 tabular-nums whitespace-nowrap">
                              {formatGHS(d.cost)}
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              {d.hasReceipt ? (
                                <button
                                  type="button"
                                  onClick={() => openReceiptViewer(d)}
                                  className="px-2.5 py-1 rounded-full bg-zinc-100 text-zinc-800 hover:bg-zinc-950 hover:text-white transition inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                                >
                                  <FileText className="w-3 h-3" />
                                  <span>View</span>
                                </button>
                              ) : (
                                <span className="text-zinc-400 text-[11px]">—</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="font-semibold text-zinc-950 block">{d.stationName}</span>
                              <span className="text-[10.5px] text-zinc-400">{d.createdByName || 'Officer'}</span>
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              <div className="inline-flex flex-col items-center gap-1">
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-semibold ${dispatchStatusBadgeCls(d.status)}`}
                                >
                                  <span className={`w-1.5 h-1.5 rounded-full ${dispatchStatusDotCls(d.status)}`} />
                                  {d.status}
                                </span>
                                {d.status === 'Rejected' && d.rejectionReason && (
                                  <span
                                    title={d.rejectionReason}
                                    className="max-w-[180px] text-[10px] text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md truncate"
                                  >
                                    Reason: {d.rejectionReason}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setConsignmentItem(d);
                                  setConsignmentModalOpen(true);
                                }}
                                className="px-3 py-1 rounded-full text-[11px] font-semibold bg-white hover:bg-zinc-100 text-zinc-700 border border-zinc-200/90 transition cursor-pointer"
                                title="Print Official Consignment Note"
                              >
                                Slip
                              </button>
                              {perms.canEditDispatch && (d.status === 'Pending' || d.status === 'Rejected') && (
                                <button
                                  type="button"
                                  onClick={() => openEditDispatchModal(d)}
                                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer inline-flex items-center gap-1 ${
                                    d.status === 'Rejected'
                                      ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                      : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-800'
                                  }`}
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>{d.status === 'Rejected' ? 'Resubmit' : 'Edit'}</span>
                                </button>
                              )}
                              {perms.canVerify && d.status === 'Pending' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedDispatch(d);
                                    setRejectionReason('');
                                    setVerifyModalOpen(true);
                                  }}
                                  className="px-3 py-1 rounded-full text-[11px] font-semibold bg-zinc-950 hover:bg-emerald-700 text-white transition cursor-pointer"
                                >
                                  Verify
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Bar */}
                {dispatchTotal > 0 && (
                  <div className="px-4 py-3 border-t border-zinc-100 bg-zinc-50/50 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
                    <span className="text-zinc-500 tabular-nums">
                      Showing {(dispatchPage - 1) * DISPATCH_LIMIT + 1}–{Math.min(dispatchPage * DISPATCH_LIMIT, dispatchTotal)} of {dispatchTotal} dispatches
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={dispatchPage <= 1 || loadingDispatches}
                        onClick={() => setDispatchPage((p) => Math.max(1, p - 1))}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-zinc-200/80 bg-white hover:bg-zinc-100 text-zinc-700 font-semibold disabled:opacity-40 cursor-pointer transition"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Previous</span>
                      </button>
                      <span className="text-zinc-600 font-semibold tabular-nums px-1">
                        Page {dispatchPage} of {dispatchTotalPages}
                      </span>
                      <button
                        type="button"
                        disabled={dispatchPage >= dispatchTotalPages || loadingDispatches}
                        onClick={() => setDispatchPage((p) => Math.min(dispatchTotalPages, p + 1))}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-zinc-200/80 bg-white hover:bg-zinc-100 text-zinc-700 font-semibold disabled:opacity-40 cursor-pointer transition"
                      >
                        <span>Next</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              VIEW 3: MONTHLY RETURNS
             ══════════════════════════════════════════════════════════ */}
          {activeView === 'returns' && (
            <div className="space-y-6">
              <div className="p-6 bg-white fintech-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-zinc-100 text-zinc-900 flex items-center justify-center shrink-0">
                    <FileCheck2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-[15px] font-bold text-zinc-950 tracking-[-0.015em]">
                      Monthly Postal Expenditure Reconciliation
                    </h2>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      Monthly statutory sign-off required prior to central accounting reimbursement
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => openPfmaStatement()}
                    className="px-4 py-2.5 rounded-full font-semibold text-xs bg-white hover:bg-zinc-50 text-zinc-800 border border-zinc-200/90 flex items-center gap-2 transition cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>PFMA Statement</span>
                  </button>
                  {perms.canSubmitReturn && (
                    <button
                      type="button"
                      onClick={() => setSubmitReturnModalOpen(true)}
                      className="px-4 py-2.5 rounded-full font-semibold text-xs bg-zinc-950 hover:bg-emerald-700 text-white shadow-[0_8px_20px_-8px_rgba(9,9,11,0.45)] flex items-center gap-2 transition cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5 text-white" />
                      <span>Submit Monthly Return</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Returns Log Table */}
              <div className="bg-white fintech-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-100 bg-zinc-50/70 text-zinc-400 font-semibold uppercase text-[10.5px] tracking-[0.06em]">
                        <th className="py-3.5 px-4">Period</th>
                        <th className="py-3.5 px-4">Station / Office</th>
                        <th className="py-3.5 px-4 text-right">Verified Letters</th>
                        <th className="py-3.5 px-4 text-right">Postage Spend</th>
                        <th className="py-3.5 px-4">Submitted By</th>
                        <th className="py-3.5 px-4 text-center">Status</th>
                        <th className="py-3.5 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100/90 text-zinc-800">
                      {loadingReturns ? (
                        <tr>
                          <td colSpan={7} className="py-14 text-center">
                            <LogoSpinner size="sm" label="Loading monthly returns..." />
                          </td>
                        </tr>
                      ) : returns.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-14 text-center text-zinc-400 font-medium">
                            No monthly returns submitted yet.
                          </td>
                        </tr>
                      ) : (
                        returns.map((ret) => (
                          <tr key={ret.id} className="hover:bg-zinc-50/70 transition-colors">
                            <td className="py-3.5 px-4 font-semibold text-zinc-950 whitespace-nowrap tabular-nums">
                              {monthLabel(ret.year, ret.month)}
                              {ret.isLate && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 text-[9.5px] font-bold uppercase">
                                  Late
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 font-semibold text-zinc-950">{ret.stationName}</td>
                            <td className="py-3.5 px-4 text-right font-semibold text-zinc-800 tabular-nums">{ret.totalLetters}</td>
                            <td className="py-3.5 px-4 text-right font-semibold text-zinc-950 tabular-nums">{formatGHS(ret.totalCost)}</td>
                            <td className="py-3.5 px-4 text-zinc-500 text-[11.5px]">
                              <span className="block">{ret.submittedByName || 'Admin Officer'}</span>
                              {ret.submittedAt && (
                                <span className="text-[10px] text-zinc-400">{formatDispatchDate(ret.submittedAt)}</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              <div className="inline-flex flex-col items-center gap-1">
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-semibold ${
                                    ret.status === 'Approved'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : ret.status === 'Unlocked'
                                      ? 'bg-amber-50 text-amber-700'
                                      : 'bg-blue-50 text-blue-700'
                                  }`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      ret.status === 'Approved'
                                        ? 'bg-emerald-500'
                                        : ret.status === 'Unlocked'
                                        ? 'bg-amber-500'
                                        : 'bg-blue-500'
                                    }`}
                                  />
                                  {ret.status}
                                </span>
                                {ret.status === 'Unlocked' && ret.unlockReason && (
                                  <span
                                    title={ret.unlockReason}
                                    className="max-w-[180px] text-[10px] text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md truncate"
                                  >
                                    {ret.unlockReason}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  openPfmaStatement({
                                    year: ret.year,
                                    month: ret.month,
                                    stationId: ret.stationId,
                                    stationName: ret.stationName,
                                  })
                                }
                                className="px-3 py-1 rounded-full text-[11px] font-semibold bg-white hover:bg-zinc-100 text-zinc-700 border border-zinc-200/90 transition cursor-pointer"
                              >
                                PFMA
                              </button>
                              {perms.canApproveReturn && ret.status === 'Submitted' && (
                                <button
                                  type="button"
                                  onClick={() => setApproveReturnTarget(ret)}
                                  className="px-3 py-1 rounded-full text-[11px] font-semibold bg-zinc-950 hover:bg-emerald-700 text-white transition cursor-pointer"
                                >
                                  Approve HQ
                                </button>
                              )}
                              {perms.canUnlockReturn && (ret.status === 'Submitted' || ret.status === 'Approved') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedReturn(ret);
                                    setUnlockReason('');
                                    setUnlockModalOpen(true);
                                  }}
                                  className="px-3 py-1 rounded-full text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 inline-flex items-center gap-1 transition cursor-pointer"
                                >
                                  <Unlock className="w-3 h-3" />
                                  <span>Unlock</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              VIEW 4: REPORTS & EXPORT (Period & Station Selectors + Live PFMA)
             ══════════════════════════════════════════════════════════ */}
          {activeView === 'reports' && (
            <div className="space-y-6">
              {/* Report Selection Bar */}
              <div className="p-6 bg-white fintech-card space-y-5 print:hidden">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-2xl bg-zinc-100 text-zinc-900 flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-[15px] font-bold text-zinc-950 tracking-[-0.015em]">
                        Statutory Reports &amp; Exports
                      </h2>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        Generate period-filtered DVLA postal expenditure schedules for audit and compliance
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => openPfmaStatement()}
                      className="px-4 py-2 rounded-full font-semibold text-xs bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80 flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      <span>PFMA Statement</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const filename = `DVLA_EMS_${reportType}_${reportYear}_${reportMonth.padStart(2, '0')}`;
                        if (reportType === 'detailed') {
                          exportToCSV(
                            reportDispatches.map((d) => ({
                              ReferenceID: d.referenceId,
                              TrackingNumber: d.emsTrackingNumber,
                              Date: formatDispatchDate(d.dispatchDate),
                              Office: d.stationName,
                              Recipient: d.recipientName,
                              Institution: d.institution,
                              Destination: d.destination,
                              Purpose: d.purpose,
                              Cost_GHS: d.cost,
                              Status: d.status,
                            })),
                            filename
                          );
                        } else if (reportType === 'non_compliant') {
                          exportToCSV(
                            reportOffices
                              .filter((o) => o.compliance === 'Red')
                              .map((o) => ({
                                Office: o.name,
                                Region: o.regionName,
                                Status: o.statusLabel,
                                LastDispatch: formatDispatchDate(o.lastDispatchDate),
                              })),
                            filename
                          );
                        } else {
                          exportToCSV(
                            reportOffices.map((o) => ({
                              Office: o.name,
                              Region: o.regionName,
                              LettersInPeriod: o.lettersThisMonth,
                              PostageSpend_GHS: o.costThisMonth.toFixed(2),
                              ComplianceStatus: o.statusLabel,
                            })),
                            filename
                          );
                        }
                      }}
                      className="px-4 py-2 rounded-full font-semibold text-xs bg-white hover:bg-zinc-50 text-zinc-800 border border-zinc-200/90 flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export CSV</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-4 py-2 rounded-full font-semibold text-xs bg-zinc-950 hover:bg-emerald-700 text-white shadow-[0_8px_20px_-8px_rgba(9,9,11,0.45)] flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-white" />
                      <span>Print PDF</span>
                    </button>
                  </div>
                </div>

                {/* Period & Station Filters */}
                <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-zinc-100">
                  <Select value={reportMonth} onValueChange={setReportMonth}>
                    <SelectTrigger className="w-full sm:w-[165px] h-9 text-xs font-medium rounded-full">
                      <SelectValue placeholder="Select Month" />
                    </SelectTrigger>
                    <SelectContent>
                      {MONTH_NAMES.map((mName, idx) => (
                        <SelectItem key={mName} value={String(idx + 1)}>
                          {mName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select value={reportYear} onValueChange={setReportYear}>
                    <SelectTrigger className="w-full sm:w-[120px] h-9 text-xs font-medium rounded-full">
                      <SelectValue placeholder="Year" />
                    </SelectTrigger>
                    <SelectContent>
                      {yearOptions.map((y) => (
                        <SelectItem key={y} value={y}>
                          {y}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {!perms.isOfficeScoped && (
                    <Select value={reportStationId} onValueChange={setReportStationId}>
                      <SelectTrigger className="w-full sm:w-[230px] h-9 text-xs font-medium rounded-full">
                        <SelectValue placeholder="All Stations (National)" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Stations (National)</SelectItem>
                        {offices.map((o) => (
                          <SelectItem key={o.id} value={String(o.id)}>
                            {o.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}

                  <button
                    type="button"
                    onClick={fetchReportData}
                    className="w-9 h-9 rounded-full border border-zinc-200/80 bg-white hover:bg-zinc-50 text-zinc-500 hover:text-zinc-950 flex items-center justify-center transition cursor-pointer"
                    title="Refresh Report"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingReport ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {/* 4 Official Report Tabs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    { id: 'detailed', title: 'Detailed Dispatch Register', desc: 'Itemized letter particulars & costs' },
                    { id: 'monthly_office', title: 'Monthly Office Summary', desc: 'Aggregated letters & spend by station' },
                    { id: 'national_consolidated', title: 'National Consolidated', desc: 'HQ total expenditure across all regions' },
                    { id: 'non_compliant', title: 'Non-Compliant Offices', desc: 'Missing returns or 7+ days inactive' },
                  ].map((rep) => {
                    const selected = reportType === rep.id;
                    return (
                      <button
                        key={rep.id}
                        type="button"
                        onClick={() => setReportType(rep.id as any)}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                          selected
                            ? 'border-zinc-950 bg-zinc-950 text-white shadow-[0_12px_28px_-14px_rgba(9,9,11,0.65)]'
                            : 'border-zinc-200/80 bg-zinc-50/70 hover:bg-white hover:border-zinc-300 text-zinc-800'
                        }`}
                      >
                        <span className="text-xs font-semibold block tracking-[-0.01em]">{rep.title}</span>
                        <span className={`text-[11px] font-normal mt-1 block ${selected ? 'text-zinc-300' : 'text-zinc-500'}`}>
                          {rep.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Report Preview Display */}
              <div className="bg-white fintech-card overflow-hidden">
                <div className="px-6 py-4 bg-zinc-50/70 border-b border-zinc-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-zinc-700" />
                    <span className="text-xs font-bold text-zinc-950 uppercase tracking-[0.06em]">
                      {reportType.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-white border border-zinc-200/80 text-[11px] font-semibold text-zinc-600 tabular-nums">
                      {monthLabel(Number(reportYear), Number(reportMonth))}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 text-[11px] font-semibold text-emerald-700 tabular-nums">
                      {reportPeriodTotalLetters} letters &bull; {formatGHS(reportPeriodTotalCost)}
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  {loadingReport ? (
                    <div className="py-14 text-center">
                      <LogoSpinner size="sm" label="Generating statutory schedule..." />
                    </div>
                  ) : reportType === 'detailed' ? (
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-zinc-200/80 text-zinc-500 font-bold uppercase text-[10px]">
                          <th className="py-2.5 px-3">Date</th>
                          <th className="py-2.5 px-3">Tracking / Ref</th>
                          <th className="py-2.5 px-3">Office</th>
                          <th className="py-2.5 px-3">Recipient &amp; Destination</th>
                          <th className="py-2.5 px-3">Purpose</th>
                          <th className="py-2.5 px-3 text-right">Cost</th>
                          <th className="py-2.5 px-3 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 text-zinc-800">
                        {reportDispatches.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-zinc-400 font-medium">
                              No dispatches recorded for {monthLabel(Number(reportYear), Number(reportMonth))}.
                            </td>
                          </tr>
                        ) : (
                          reportDispatches.map((d) => (
                            <tr key={d.id} className="hover:bg-zinc-50/80">
                              <td className="py-2.5 px-3 text-zinc-500 whitespace-nowrap">{formatDispatchDate(d.dispatchDate)}</td>
                              <td className="py-2.5 px-3 font-mono font-bold text-emerald-700">{d.emsTrackingNumber}</td>
                              <td className="py-2.5 px-3 font-semibold text-zinc-950">{d.stationName}</td>
                              <td className="py-2.5 px-3">
                                <span className="font-bold text-zinc-950 block">{d.recipientName}</span>
                                <span className="text-[10px] text-zinc-400">{d.destination}</span>
                              </td>
                              <td className="py-2.5 px-3 text-zinc-600">{d.purpose}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-zinc-950">{formatGHS(d.cost)}</td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${dispatchStatusBadgeCls(d.status)}`}
                                >
                                  {d.status}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  ) : reportType === 'monthly_office' ? (
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-zinc-200/80 text-zinc-500 font-bold uppercase text-[10px]">
                          <th className="py-2.5 px-3">Office Name</th>
                          <th className="py-2.5 px-3">Region</th>
                          <th className="py-2.5 px-3 text-right">Letters Dispatched</th>
                          <th className="py-2.5 px-3 text-right">Total Postage Spend</th>
                          <th className="py-2.5 px-3 text-center">Reconciliation Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 text-zinc-800">
                        {reportOffices.map((o) => (
                          <tr key={o.id} className="hover:bg-zinc-50/80">
                            <td className="py-2.5 px-3 font-bold text-zinc-950">{o.name}</td>
                            <td className="py-2.5 px-3 text-zinc-500">{o.regionName}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-zinc-800">{o.lettersThisMonth}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">{formatGHS(o.costThisMonth)}</td>
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  o.compliance === 'Green'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : o.compliance === 'Yellow'
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                {o.statusLabel}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : reportType === 'national_consolidated' ? (
                    <div className="p-6 space-y-6">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="p-4 rounded-xl bg-zinc-50/70 border border-zinc-200/80">
                          <span className="text-[10px] uppercase font-bold text-zinc-500 block">Offices in Scope</span>
                          <span className="text-2xl font-black text-zinc-950">{reportOffices.length}</span>
                        </div>
                        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                          <span className="text-[10px] uppercase font-bold text-emerald-800 block">
                            Letters ({monthLabel(Number(reportYear), Number(reportMonth))})
                          </span>
                          <span className="text-2xl font-black text-emerald-800">{reportPeriodTotalLetters}</span>
                        </div>
                        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                          <span className="text-[10px] uppercase font-bold text-emerald-800 block">
                            Expenditure ({monthLabel(Number(reportYear), Number(reportMonth))})
                          </span>
                          <span className="text-2xl font-black text-emerald-800">{formatGHS(reportPeriodTotalCost)}</span>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                          Regional Expenditure Consolidation
                        </h4>
                        {reportUniqueRegions.map((reg) => {
                          const regOffices = reportOffices.filter((o) => o.regionName === reg);
                          const totalSpend = regOffices.reduce((acc, o) => acc + o.costThisMonth, 0);
                          const totalLetters = regOffices.reduce((acc, o) => acc + o.lettersThisMonth, 0);
                          return (
                            <div key={reg} className="p-3.5 rounded-xl border border-zinc-200/80 bg-zinc-50/50 flex items-center justify-between text-xs">
                              <div>
                                <span className="font-bold text-zinc-950 text-sm block">{formatRegionHeading(reg)}</span>
                                <span className="text-[11px] text-zinc-500">{regOffices.length} Offices &bull; {totalLetters} Letters</span>
                              </div>
                              <span className="font-mono font-bold text-emerald-700 text-base">{formatGHS(totalSpend)}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-zinc-200/80 text-zinc-500 font-bold uppercase text-[10px]">
                          <th className="py-2.5 px-3">Office Name</th>
                          <th className="py-2.5 px-3">Region</th>
                          <th className="py-2.5 px-3">Non-Compliance Issue</th>
                          <th className="py-2.5 px-3">Last Active Dispatch</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 text-zinc-800">
                        {reportOffices.filter((o) => o.compliance === 'Red').length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-8 text-center text-emerald-700 font-bold">
                              ✓ All offices are compliant for {monthLabel(Number(reportYear), Number(reportMonth))}.
                            </td>
                          </tr>
                        ) : (
                          reportOffices
                            .filter((o) => o.compliance === 'Red')
                            .map((o) => (
                              <tr key={o.id} className="hover:bg-rose-50/50">
                                <td className="py-2.5 px-3 font-bold text-zinc-950">{o.name}</td>
                                <td className="py-2.5 px-3 text-zinc-500">{o.regionName}</td>
                                <td className="py-2.5 px-3">
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                                    {o.statusLabel}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-zinc-500">{formatDispatchDate(o.lastDispatchDate)}</td>
                              </tr>
                            ))
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              VIEW 5: CMS (Create & Manage Offices, Regions, Departments, Purposes)
             ══════════════════════════════════════════════════════════ */}
          {(activeView === 'compliance' || activeView === 'stations') && (
            <CmsView
              onDataChanged={() => {
                fetchOffices();
                fetchStats();
                fetchCmsMeta();
              }}
            />
          )}

          {/* ══════════════════════════════════════════════════════════
              VIEW 6: USER ACCOUNTS & SERVER-SIDE AUDIT TRAIL
             ══════════════════════════════════════════════════════════ */}
          {activeView === 'users' && <UsersView />}

          {activeView === 'audit' && (
            <div className="space-y-5">
              <div className="p-5 bg-white fintech-card flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-zinc-100 text-zinc-900 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-[15px] font-bold text-zinc-950 tracking-[-0.015em]">Tamper-Proof Audit Trail</h3>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      Immutable system ledger for dispatches, edits, logins, user changes, CMS &amp; returns
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setAuditPage(1);
                      fetchAudit(1);
                    }}
                    className="flex items-center gap-2 flex-1 sm:flex-initial"
                  >
                    <div className="relative flex-1 sm:w-64">
                      <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                      <input
                        type="text"
                        value={auditSearch}
                        onChange={(e) => setAuditSearch(e.target.value)}
                        placeholder="Search actor, station, details..."
                        className="w-full bg-zinc-50/90 border border-zinc-200/80 rounded-full pl-10 pr-8 py-2 text-xs font-medium text-zinc-950 focus:bg-white focus:border-zinc-900 outline-none transition"
                      />
                      {auditSearch && (
                        <button
                          type="button"
                          onClick={() => {
                            setAuditSearch('');
                            setAuditPage(1);
                            window.setTimeout(() => fetchAudit(1), 0);
                          }}
                          aria-label="Clear audit search"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 p-0.5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0 shadow-[0_6px_16px_-6px_rgba(4,120,87,0.5)]"
                    >
                      <Search className="w-3.5 h-3.5 text-white" />
                      <span>Search</span>
                    </button>
                  </form>

                  <Select
                    value={auditFilter}
                    onValueChange={(v) => {
                      setAuditFilter(v);
                      setAuditPage(1);
                    }}
                  >
                    <SelectTrigger className="w-full sm:w-[195px] h-9 text-xs font-medium rounded-full">
                      <SelectValue placeholder="All Event Types" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Event Types</SelectItem>
                      <SelectItem value="DISPATCH_LOGGED">Dispatch Logged</SelectItem>
                      <SelectItem value="DISPATCH_EDITED">Dispatch Edited</SelectItem>
                      <SelectItem value="DISPATCH_VERIFIED">Dispatch Verified</SelectItem>
                      <SelectItem value="DISPATCH_REJECTED">Dispatch Rejected</SelectItem>
                      <SelectItem value="RETURN_SUBMITTED">Return Submitted</SelectItem>
                      <SelectItem value="RETURN_APPROVED">Return Approved</SelectItem>
                      <SelectItem value="RETURN_UNLOCKED">Return Unlocked</SelectItem>
                      <SelectItem value="USER_LOGIN">User Login / Logout</SelectItem>
                      <SelectItem value="USER_ADMIN">User Administration</SelectItem>
                      <SelectItem value="PASSWORD_CHANGED">Password Changes</SelectItem>
                      <SelectItem value="CMS_CHANGE">CMS Changes</SelectItem>
                    </SelectContent>
                  </Select>

                  <button
                    type="button"
                    onClick={() =>
                      exportToCSV(
                        auditLogs.map((log) => ({
                          Timestamp: new Date(log.timestamp).toISOString(),
                          EventType: log.eventType,
                          Actor: log.actor,
                          Role: log.role,
                          Station: log.station,
                          Details: log.details,
                        })),
                        `DVLA_EMS_Audit_Trail_${toDateInputValue(new Date())}`
                      )
                    }
                    className="px-3.5 py-2 rounded-full border border-zinc-200/80 bg-white hover:bg-zinc-50 text-zinc-700 hover:text-zinc-950 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fetchAudit()}
                    className="w-9 h-9 rounded-full border border-zinc-200/80 bg-white hover:bg-zinc-50 text-zinc-500 hover:text-zinc-950 flex items-center justify-center transition cursor-pointer"
                    title="Refresh Audit Logs"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingAudit ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Audit Table */}
              <div className="bg-white fintech-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-100 bg-zinc-50/70 text-zinc-400 font-semibold uppercase text-[10.5px] tracking-[0.06em]">
                        <th className="py-3.5 px-4">Timestamp</th>
                        <th className="py-3.5 px-4">Event Type</th>
                        <th className="py-3.5 px-4">Actor</th>
                        <th className="py-3.5 px-4">Station</th>
                        <th className="py-3.5 px-4">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100/90 text-zinc-800">
                      {loadingAudit ? (
                        <tr>
                          <td colSpan={5} className="py-14 text-center">
                            <LogoSpinner size="sm" label="Loading tamper-proof audit trail..." />
                          </td>
                        </tr>
                      ) : auditLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-14 text-center text-zinc-400 font-medium">
                            No audit trail logs match your filter.
                          </td>
                        </tr>
                      ) : (
                        auditLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-zinc-50/70 transition-colors">
                            <td className="py-3.5 px-4 text-zinc-500 font-mono whitespace-nowrap text-[11px]">
                              {new Date(log.timestamp).toLocaleString('en-GB', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                              })}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wide ${
                                  log.severity === 'success'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : log.severity === 'warning'
                                    ? 'bg-amber-50 text-amber-700'
                                    : log.severity === 'alert'
                                    ? 'bg-rose-50 text-rose-700'
                                    : 'bg-blue-50 text-blue-700'
                                }`}
                              >
                                {log.eventType.replace(/_/g, ' ')}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="font-semibold text-zinc-950 block">{log.actor}</span>
                              <span className="text-[10.5px] text-zinc-400">{log.role}</span>
                            </td>
                            <td className="py-3.5 px-4 font-semibold text-zinc-800 whitespace-nowrap">{log.station}</td>
                            <td className="py-3.5 px-4 text-zinc-600 leading-relaxed">{log.details}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Audit Pagination Bar */}
                {auditTotal > 0 && (
                  <div className="px-4 py-3 border-t border-zinc-100 bg-zinc-50/50 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
                    <span className="text-zinc-500 tabular-nums">
                      Showing {(auditPage - 1) * AUDIT_LIMIT + 1}–{Math.min(auditPage * AUDIT_LIMIT, auditTotal)} of {auditTotal} audit events
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={auditPage <= 1 || loadingAudit}
                        onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-zinc-200/80 bg-white hover:bg-zinc-100 text-zinc-700 font-semibold disabled:opacity-40 cursor-pointer transition"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Previous</span>
                      </button>
                      <span className="text-zinc-600 font-semibold tabular-nums px-1">
                        Page {auditPage} of {auditTotalPages}
                      </span>
                      <button
                        type="button"
                        disabled={auditPage >= auditTotalPages || loadingAudit}
                        onClick={() => setAuditPage((p) => Math.min(auditTotalPages, p + 1))}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-zinc-200/80 bg-white hover:bg-zinc-100 text-zinc-700 font-semibold disabled:opacity-40 cursor-pointer transition"
                      >
                        <span>Next</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
          </div>
        </main>
      </div>

      {/* ── Modal: New Postal Dispatch Entry ── */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 backdrop-blur-md p-4 print:hidden">
          <div className="ems-modal-shell bg-white border border-zinc-200/80 rounded-[28px] w-full max-w-xl shadow-[0_28px_70px_-20px_rgba(9,9,11,0.38)] overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-6 py-5 border-b border-zinc-100 bg-white">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-zinc-950 text-white flex items-center justify-center">
                  <Send className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-[15px] text-zinc-950 tracking-[-0.015em]">New Ghana Post EMS Dispatch</h3>
                  <p className="text-[11.5px] text-zinc-500">Record outgoing correspondence &amp; courier fee</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="p-2 text-zinc-400 hover:text-zinc-950 rounded-full hover:bg-zinc-100 transition cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateDispatch} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Dispatch Date <span className="text-emerald-600">*</span>
                  </label>
                  <input
                    type="date"
                    max={toDateInputValue(new Date())}
                    value={createForm.dispatchDate}
                    onChange={(e) => setCreateForm({ ...createForm, dispatchDate: e.target.value })}
                    className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-950"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    GhanaPost Tracking Number <span className="text-emerald-600">*</span>
                  </label>
                  <input
                    type="text"
                    minLength={5}
                    value={createForm.emsTrackingNumber}
                    onChange={(e) => setCreateForm({ ...createForm, emsTrackingNumber: e.target.value.toUpperCase() })}
                    placeholder="e.g. EMS-GH-99824"
                    className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-mono font-bold text-zinc-950 uppercase"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  Recipient Name / Addressee <span className="text-emerald-600">*</span>
                </label>
                <input
                  type="text"
                  minLength={2}
                  value={createForm.recipientName}
                  onChange={(e) => setCreateForm({ ...createForm, recipientName: e.target.value })}
                  placeholder="e.g. Samuel K. Asante"
                  className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-950"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Institution / Ministry <span className="text-emerald-600">*</span>
                  </label>
                  <input
                    type="text"
                    minLength={2}
                    value={createForm.institution}
                    onChange={(e) => setCreateForm({ ...createForm, institution: e.target.value })}
                    placeholder="e.g. Ministry of Transport"
                    className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-950"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Destination City / Region <span className="text-emerald-600">*</span>
                  </label>
                  <input
                    type="text"
                    minLength={2}
                    value={createForm.destination}
                    onChange={(e) => setCreateForm({ ...createForm, destination: e.target.value })}
                    placeholder="e.g. Kumasi Central Post"
                    className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-950"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Document Purpose</label>
                  <Select
                    value={createForm.purpose}
                    onValueChange={(val) => setCreateForm({ ...createForm, purpose: val })}
                  >
                    <SelectTrigger className="h-9 text-xs font-semibold">
                      <SelectValue placeholder="Select purpose" />
                    </SelectTrigger>
                    <SelectContent>
                      {cmsPurposes.map((p) => (
                        <SelectItem key={p} value={p}>
                          {p}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Postage Cost (GHS) <span className="text-emerald-600">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={createForm.cost}
                    onChange={(e) => setCreateForm({ ...createForm, cost: e.target.value })}
                    placeholder="25.00"
                    className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-mono font-bold text-zinc-950"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  Reference Number <span className="text-emerald-600">*</span>
                </label>
                <input
                  type="text"
                  value={createForm.referenceNo}
                  onChange={(e) => setCreateForm({ ...createForm, referenceNo: e.target.value })}
                  placeholder="e.g. DVLA/HQ/EMS-01/26"
                  className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-950"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  GhanaPost Official Receipt Voucher (JPG, PNG, or PDF, max 5MB) <span className="text-emerald-600">*</span>
                </label>
                <div className="p-3 border-2 border-dashed border-zinc-200/80 rounded-2xl bg-zinc-50/70 text-center">
                  <input
                    type="file"
                    required
                    accept="image/jpeg,image/png,application/pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      if (receiptPreview) URL.revokeObjectURL(receiptPreview);
                      setReceiptFile(file);
                      if (file && file.type.startsWith('image/')) {
                        setReceiptPreview(URL.createObjectURL(file));
                      } else {
                        setReceiptPreview(null);
                      }
                    }}
                    className="text-xs text-zinc-600 max-w-full"
                  />
                  {receiptFile && !receiptPreview && (
                    <p className="mt-2 text-[11px] font-semibold text-emerald-700">
                      Attached PDF: {receiptFile.name}
                    </p>
                  )}
                  {receiptPreview && (
                    <div className="mt-2 h-24 flex items-center justify-center overflow-hidden rounded-xl border border-zinc-200/80">
                      <img src={receiptPreview} alt="Receipt preview" className="h-full object-contain" />
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2.5 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2.5 text-xs font-semibold text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 rounded-full transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-full font-semibold text-xs bg-zinc-950 hover:bg-emerald-700 text-white shadow-[0_8px_20px_-8px_rgba(9,9,11,0.45)] transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Saving Dispatch...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5 text-white" />
                      <span>Submit Dispatch</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal: Edit / Resubmit Dispatch ── */}
      {editModalOpen && editingDispatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 backdrop-blur-md p-4 print:hidden">
          <div className="ems-modal-shell bg-white border border-zinc-200/80 rounded-[28px] w-full max-w-xl shadow-[0_28px_70px_-20px_rgba(9,9,11,0.38)] overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-6 py-5 border-b border-zinc-100 bg-white">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                  <Pencil className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-[15px] text-zinc-950 tracking-[-0.015em]">
                    {editingDispatch.status === 'Rejected' ? 'Correct & Resubmit Dispatch' : 'Edit Pending Dispatch'}
                  </h3>
                  <p className="text-[11.5px] text-zinc-500 font-mono">{editingDispatch.referenceId}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="p-2 text-zinc-400 hover:text-zinc-950 rounded-full hover:bg-zinc-100 transition cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateDispatch} className="p-6 overflow-y-auto space-y-4">
              {editingDispatch.status === 'Rejected' && editingDispatch.rejectionReason && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Manager Rejection Reason:</span>
                  </div>
                  <p>{editingDispatch.rejectionReason}</p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Dispatch Date *</label>
                  <input
                    type="date"
                    max={toDateInputValue(new Date())}
                    value={editForm.dispatchDate}
                    onChange={(e) => setEditForm({ ...editForm, dispatchDate: e.target.value })}
                    className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-950"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">GhanaPost Tracking Number *</label>
                  <input
                    type="text"
                    minLength={5}
                    value={editForm.emsTrackingNumber}
                    onChange={(e) => setEditForm({ ...editForm, emsTrackingNumber: e.target.value.toUpperCase() })}
                    className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-mono font-bold text-zinc-950 uppercase"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">Recipient Name *</label>
                <input
                  type="text"
                  minLength={2}
                  value={editForm.recipientName}
                  onChange={(e) => setEditForm({ ...editForm, recipientName: e.target.value })}
                  className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-950"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Institution / Ministry *</label>
                  <input
                    type="text"
                    minLength={2}
                    value={editForm.institution}
                    onChange={(e) => setEditForm({ ...editForm, institution: e.target.value })}
                    className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-950"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Destination City / Region *</label>
                  <input
                    type="text"
                    minLength={2}
                    value={editForm.destination}
                    onChange={(e) => setEditForm({ ...editForm, destination: e.target.value })}
                    className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-950"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Document Purpose</label>
                  <Select
                    value={editForm.purpose}
                    onValueChange={(val) => setEditForm({ ...editForm, purpose: val })}
                  >
                    <SelectTrigger className="h-9 text-xs font-semibold">
                      <SelectValue placeholder="Select purpose" />
                    </SelectTrigger>
                    <SelectContent>
                      {cmsPurposes.map((p) => (
                        <SelectItem key={p} value={p}>
                          {p}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Postage Cost (GHS) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={editForm.cost}
                    onChange={(e) => setEditForm({ ...editForm, cost: e.target.value })}
                    className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-mono font-bold text-zinc-950"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">Reference Number *</label>
                <input
                  type="text"
                  value={editForm.referenceNo}
                  onChange={(e) => setEditForm({ ...editForm, referenceNo: e.target.value })}
                  className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-950"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  Replace Receipt Voucher (optional — leave empty to keep current voucher)
                </label>
                <div className="p-3 border-2 border-dashed border-zinc-200/80 rounded-2xl bg-zinc-50/70 text-center">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,application/pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      if (editReceiptPreview) URL.revokeObjectURL(editReceiptPreview);
                      setEditReceiptFile(file);
                      if (file && file.type.startsWith('image/')) {
                        setEditReceiptPreview(URL.createObjectURL(file));
                      } else {
                        setEditReceiptPreview(null);
                      }
                    }}
                    className="text-xs text-zinc-600 max-w-full"
                  />
                  {editReceiptFile && !editReceiptPreview && (
                    <p className="mt-2 text-[11px] font-semibold text-emerald-700">New PDF: {editReceiptFile.name}</p>
                  )}
                  {editReceiptPreview && (
                    <div className="mt-2 h-24 flex items-center justify-center overflow-hidden rounded-xl border border-zinc-200/80">
                      <img src={editReceiptPreview} alt="New receipt preview" className="h-full object-contain" />
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2.5 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="px-4 py-2.5 text-xs font-semibold text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 rounded-full transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-full font-semibold text-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin text-white" />}
                  <span>{editingDispatch.status === 'Rejected' ? 'Save & Resubmit' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal: Authenticated Receipt Voucher Viewer (Images & PDFs) ── */}
      {receiptViewer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 backdrop-blur-md p-4 print:hidden"
          onClick={closeReceiptViewer}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ems-modal-shell bg-white border border-zinc-200/80 rounded-[28px] w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="flex items-center justify-between p-4 sm:px-6 border-b border-zinc-200/80 bg-zinc-50/70">
              <div>
                <h3 className="font-bold text-sm text-zinc-950">GhanaPost Official Receipt Voucher</h3>
                <p className="text-[11px] text-zinc-500 font-mono">
                  {receiptViewer.trackingNumber} &bull; {receiptViewer.filename}
                </p>
              </div>
              <button
                type="button"
                onClick={closeReceiptViewer}
                className="p-1.5 hover:bg-zinc-200/70 rounded-lg cursor-pointer"
                aria-label="Close receipt viewer"
              >
                <X className="w-5 h-5 text-zinc-500" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1 flex items-center justify-center bg-zinc-100 min-h-[320px]">
              {receiptViewer.loading ? (
                <LogoSpinner size="sm" label="Retrieving encrypted receipt voucher..." />
              ) : receiptViewer.error ? (
                <div className="p-6 text-center space-y-2">
                  <AlertTriangle className="w-7 h-7 text-rose-500 mx-auto" />
                  <p className="text-xs font-semibold text-rose-700">{receiptViewer.error}</p>
                </div>
              ) : receiptViewer.url && receiptViewer.mime.includes('pdf') ? (
                <iframe
                  src={receiptViewer.url}
                  title={`Receipt ${receiptViewer.trackingNumber}`}
                  className="w-full h-[65vh] rounded-xl border border-zinc-200 bg-white"
                />
              ) : receiptViewer.url ? (
                <img
                  src={receiptViewer.url}
                  alt={`GhanaPost Receipt ${receiptViewer.trackingNumber}`}
                  className="max-h-[65vh] object-contain rounded-lg border border-zinc-200/80 bg-white"
                />
              ) : null}
            </div>
            <div className="p-3 sm:px-6 border-t border-zinc-200/80 flex items-center justify-between bg-zinc-50/70">
              {receiptViewer.url ? (
                <a
                  href={receiptViewer.url}
                  download={receiptViewer.filename}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Receipt</span>
                </a>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={closeReceiptViewer}
                className="px-4 py-2 text-xs font-bold bg-zinc-950 hover:bg-zinc-800 text-white rounded-xl cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Manager Verify / Reject ── */}
      {verifyModalOpen && selectedDispatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 backdrop-blur-md p-4 print:hidden">
          <div className="ems-modal-shell bg-white border border-zinc-200/80 rounded-[28px] w-full max-w-md shadow-2xl overflow-hidden p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm text-zinc-950">Station Manager Verification Audit</h3>
              <button
                type="button"
                onClick={() => setVerifyModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 rounded-lg cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-600">
              Audit dispatch <span className="font-mono font-bold text-emerald-700">{selectedDispatch.emsTrackingNumber}</span> for recipient{' '}
              <span className="font-semibold text-zinc-800">{selectedDispatch.recipientName}</span> (Cost: {formatGHS(selectedDispatch.cost)}).
            </p>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">Rejection Reason (mandatory if rejecting)</label>
              <textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Missing receipt image, incorrect cost, or unreadable tracking number..."
                className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl p-2.5 text-xs text-zinc-950 outline-none"
                rows={3}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVerifyModalOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleVerifyDispatch(selectedDispatch.id, 'Rejected')}
                disabled={submitting || !rejectionReason.trim()}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-xs disabled:opacity-50 cursor-pointer"
              >
                Reject Dispatch
              </button>
              <button
                type="button"
                onClick={() => handleVerifyDispatch(selectedDispatch.id, 'Verified')}
                disabled={submitting}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs disabled:opacity-50 cursor-pointer"
              >
                Verify &amp; Sign Off
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Submit Monthly Return (with Month & Year Selector + Live Verified Totals) ── */}
      {submitReturnModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 backdrop-blur-md p-4 print:hidden">
          <form
            onSubmit={handleSubmitReturn}
            className="ems-modal-shell bg-white border border-zinc-200/80 rounded-[28px] w-full max-w-md shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm text-zinc-950">Submit Monthly Postal Return to HQ</h3>
              <button
                type="button"
                onClick={() => setSubmitReturnModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 rounded-lg cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Select the accounting period to compile all <strong>Verified</strong> correspondence dispatches and lock the return for HQ Directorate sign-off.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">Reporting Month</label>
                <Select value={submitReturnMonth} onValueChange={setSubmitReturnMonth}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select Month" />
                  </SelectTrigger>
                  <SelectContent>
                    {MONTH_NAMES.map((mName, idx) => (
                      <SelectItem key={mName} value={String(idx + 1)}>
                        {mName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">Reporting Year</label>
                <Select value={submitReturnYear} onValueChange={setSubmitReturnYear}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Year" />
                  </SelectTrigger>
                  <SelectContent>
                    {yearOptions.map((y) => (
                      <SelectItem key={y} value={y}>
                        {y}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-semibold space-y-1">
              <div className="text-[10.5px] uppercase tracking-wider text-emerald-700">
                Period: {monthLabel(Number(submitReturnYear), Number(submitReturnMonth))}
              </div>
              {submitPeriodSummary.loading ? (
                <div className="text-zinc-500 font-medium">Calculating verified totals...</div>
              ) : (
                <>
                  <div>Verified Dispatches: {submitPeriodSummary.verifiedCount}</div>
                  <div>Total Verified Expenditure: {formatGHS(submitPeriodSummary.verifiedCost)}</div>
                </>
              )}
            </div>

            {!submitPeriodSummary.loading && submitPeriodSummary.pendingCount > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11.5px] text-amber-900 font-medium flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  {submitPeriodSummary.pendingCount} dispatch{submitPeriodSummary.pendingCount === 1 ? '' : 'es'} in this period {submitPeriodSummary.pendingCount === 1 ? 'is' : 'are'} still Pending verification and will not be included in this return.
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSubmitReturnModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || submitPeriodSummary.loading}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs disabled:opacity-60 cursor-pointer"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm &amp; Transmit Return</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Modal: Super Admin Unlock Return ── */}
      {unlockModalOpen && selectedReturn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 backdrop-blur-md p-4 print:hidden">
          <form
            onSubmit={handleUnlockReturn}
            className="ems-modal-shell bg-white border border-zinc-200/80 rounded-[28px] w-full max-w-md shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-amber-50 text-amber-700">
                  <Unlock className="w-4 h-4" />
                </div>
                <h3 className="font-black text-sm text-zinc-950">Unlock Monthly Return</h3>
              </div>
              <button
                type="button"
                onClick={() => setUnlockModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 rounded-lg cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Unlocking <strong>{selectedReturn.stationName}</strong>&apos;s{' '}
              <strong>{monthLabel(selectedReturn.year, selectedReturn.month)}</strong> return ({selectedReturn.status}) will re-open dispatches for correction and require re-submission. This action is recorded in the audit ledger.
            </p>
            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Mandatory Audit Justification *
              </label>
              <textarea
                required
                minLength={5}
                value={unlockReason}
                onChange={(e) => setUnlockReason(e.target.value)}
                placeholder="Explain why this finalized period is being unlocked for correction..."
                className="w-full bg-zinc-50/70 border border-zinc-200 rounded-xl p-2.5 text-xs text-zinc-950 outline-none"
                rows={3}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUnlockModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || unlockReason.trim().length < 5}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-xs disabled:opacity-50 cursor-pointer"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Unlock Period</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── ConfirmModal: Approve Monthly Return (replaces native confirm()) ── */}
      <ConfirmModal
        isOpen={!!approveReturnTarget}
        title="Approve Monthly Postal Return"
        message={
          approveReturnTarget
            ? `Approve ${approveReturnTarget.stationName}'s return for ${monthLabel(approveReturnTarget.year, approveReturnTarget.month)} (${approveReturnTarget.totalLetters} verified letters, ${formatGHS(approveReturnTarget.totalCost)}) for central accounting liquidation?`
            : ''
        }
        confirmLabel="Approve Return"
        isDestructive={false}
        loading={approvingReturn}
        onConfirm={handleConfirmApproveReturn}
        onCancel={() => setApproveReturnTarget(null)}
      />

      {/* ── Modal: Official GhanaPost EMS Courier Consignment Note (Form EMS-01) ── */}
      {consignmentModalOpen && consignmentItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 backdrop-blur-md p-4 overflow-y-auto print:static print:inset-auto print:bg-white print:p-0 print:block print:backdrop-blur-none">
          <div className="ems-modal-shell bg-white border border-zinc-200/80 rounded-[28px] w-full max-w-2xl shadow-2xl overflow-hidden my-auto print:shadow-none print:border-0 print:rounded-none print:max-w-none print:w-full">
            {/* Modal Header */}
            <div className="p-4 sm:px-6 bg-zinc-50/70 border-b border-zinc-200/80 flex items-center justify-between print:hidden">
              <div className="flex items-center gap-2">
                <Barcode className="w-5 h-5 text-emerald-600" />
                <h3 className="font-extrabold text-sm sm:text-base tracking-tight text-zinc-950">
                  GhanaPost EMS Courier Consignment Note (Form EMS-01)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-white" />
                  <span>Print Slip</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConsignmentModalOpen(false)}
                  className="p-1.5 text-zinc-400 hover:text-zinc-700 rounded-lg transition cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Consignment Body */}
            <div className="ems-print-sheet p-6 sm:p-8 space-y-5 bg-white text-zinc-950 font-sans print:p-0">
              <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4 gap-3">
                <div className="flex items-center gap-3.5">
                  <div className="w-14 h-14 rounded-2xl bg-white border border-zinc-200/80 p-0 overflow-hidden flex items-center justify-center shrink-0">
                    <img src="/logo.png" alt="DVLA Logo" className="w-full h-full object-contain scale-[1.18]" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[11px] uppercase tracking-widest text-zinc-600">
                        REPUBLIC OF GHANA
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-zinc-950 text-white text-[9px] font-bold uppercase tracking-wider">
                        OFFICIAL COURIER
                      </span>
                    </div>
                    <h2 className="text-base font-extrabold tracking-tight text-zinc-950 leading-none">
                      DRIVER AND VEHICLE LICENSING AUTHORITY
                    </h2>
                    <p className="text-xs font-medium text-zinc-500">
                      Transport &amp; Postal Logistics Division &bull; Head Office &amp; Station Network
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="inline-block p-2 bg-emerald-50 border border-emerald-300 rounded-lg text-emerald-900 font-mono text-right">
                    <span className="block text-[9px] uppercase font-bold text-zinc-500">GhanaPost EMS Code</span>
                    <span className="text-base font-black tracking-wider text-emerald-800">{consignmentItem.emsTrackingNumber}</span>
                  </div>
                </div>
              </div>

              {/* Scannable Code-128B Barcode Strip */}
              <div className="p-4 bg-white border border-zinc-200/80 rounded-xl text-center">
                <Barcode128 value={consignmentItem.emsTrackingNumber} />
              </div>

              {/* Sender & Consignee 2-Column Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-zinc-200 bg-zinc-50/70 space-y-2 text-xs">
                  <div className="flex items-center justify-between border-b border-zinc-200/80 pb-1.5">
                    <span className="font-black text-[10px] uppercase tracking-wider text-zinc-500">
                      1. ORIGINATING STATION (SENDER)
                    </span>
                    <Building className="w-3.5 h-3.5 text-zinc-400" />
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[10px]">Station:</span>
                    <span className="font-bold text-zinc-950 text-sm">DVLA — {consignmentItem.stationName}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[10px]">Dispatching Officer:</span>
                    <span className="font-semibold text-zinc-800">{consignmentItem.createdByName || 'EMS Station Officer'}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[10px]">Dispatch Reference:</span>
                    <span className="font-mono font-bold text-zinc-800">{consignmentItem.referenceId || consignmentItem.referenceNo}</span>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-zinc-200 bg-zinc-50/70 space-y-2 text-xs">
                  <div className="flex items-center justify-between border-b border-zinc-200/80 pb-1.5">
                    <span className="font-black text-[10px] uppercase tracking-wider text-zinc-500">
                      2. CONSIGNMENT DESTINATION (RECIPIENT)
                    </span>
                    <MapPin className="w-3.5 h-3.5 text-zinc-400" />
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[10px]">Recipient Consignee:</span>
                    <span className="font-bold text-zinc-950 text-sm">{consignmentItem.recipientName}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[10px]">Institution / Department:</span>
                    <span className="font-semibold text-zinc-800">{consignmentItem.institution || 'Official Consignee'}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[10px]">Destination Office / Town:</span>
                    <span className="font-bold text-emerald-800">{consignmentItem.destination}</span>
                  </div>
                </div>
              </div>

              {/* Consignment Particulars Table */}
              <div className="border border-zinc-200/80 rounded-xl overflow-hidden text-xs">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-zinc-100 text-zinc-600 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="py-2 px-3 border-b border-zinc-200/80">Document Classification</th>
                      <th className="py-2 px-3 border-b border-zinc-200/80">Date Logged</th>
                      <th className="py-2 px-3 border-b border-zinc-200/80">Postage Imprest Fee</th>
                      <th className="py-2 px-3 border-b border-zinc-200/80 text-center">Audit Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    <tr>
                      <td className="py-2.5 px-3 font-semibold text-zinc-950">{consignmentItem.purpose}</td>
                      <td className="py-2.5 px-3 text-zinc-600">{formatDispatchDate(consignmentItem.dispatchDate)}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-emerald-800 text-sm">
                        {formatGHS(consignmentItem.cost)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${dispatchStatusBadgeCls(consignmentItem.status)}`}>
                          {consignmentItem.status}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-zinc-50/70 border-t border-zinc-200/80 flex items-center justify-between print:hidden">
              <span className="text-xs text-zinc-500 font-medium">
                Official DVLA Form EMS-01 &bull; Scannable Code-128B Courier Slip
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConsignmentModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-200 rounded-xl transition cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-white" />
                  <span>Print Slip</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Statutory PFMA Monthly Postal Statement (100% Live Data) ── */}
      {pfmaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 backdrop-blur-md p-4 overflow-y-auto print:static print:inset-auto print:bg-white print:p-0 print:block print:backdrop-blur-none">
          <div className="ems-modal-shell bg-white border border-zinc-200/80 rounded-[28px] w-full max-w-3xl shadow-2xl overflow-hidden my-auto print:shadow-none print:border-0 print:rounded-none print:max-w-none print:w-full">
            {/* Header */}
            <div className="p-4 sm:px-6 bg-zinc-50/70 border-b border-zinc-200/80 flex items-center justify-between print:hidden">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-5 h-5 text-emerald-600" />
                <h3 className="font-extrabold text-sm sm:text-base tracking-tight text-zinc-950">
                  Statutory PFMA Monthly Postal Return (Act 921 &bull; Form EMS-PFMA-01)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-white" />
                  <span>Print PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPfmaModalOpen(false)}
                  className="p-1.5 text-zinc-400 hover:text-zinc-700 rounded-lg transition cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Statement Content */}
            <div className="ems-print-sheet p-6 sm:p-8 space-y-6 bg-white text-zinc-950 print:p-0">
              <div className="text-center space-y-1.5 border-b-2 border-slate-900 pb-4">
                <div className="w-14 h-14 mx-auto mb-2 rounded-2xl bg-white border border-zinc-200/80 p-0 overflow-hidden flex items-center justify-center">
                  <img src="/logo.png" alt="DVLA Logo" className="w-full h-full object-contain scale-[1.18]" />
                </div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 block">
                  REPUBLIC OF GHANA &bull; PUBLIC FINANCIAL MANAGEMENT ACT (ACT 921)
                </span>
                <h2 className="text-lg font-extrabold tracking-tight text-zinc-950 uppercase">
                  {cmsSettings.orgName}
                </h2>
                <h3 className="text-sm font-bold text-emerald-800">
                  MONTHLY POSTAGE IMPREST LIQUIDATION &amp; CORRESPONDENCE DISPATCH STATEMENT
                </h3>
                <p className="text-xs text-zinc-600">
                  Accounting Period: <strong>{monthLabel(pfmaYear, pfmaMonth)}</strong> &bull; Sub-Vote: {cmsSettings.subVoteLabel}
                </p>
              </div>

              {loadingPfma ? (
                <div className="py-12 text-center">
                  <LogoSpinner size="sm" label="Compiling statutory PFMA statement..." />
                </div>
              ) : (
                <>
                  {/* Ledger Summary Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 bg-zinc-50/70 border border-zinc-200/80 rounded-xl space-y-1">
                      <span className="text-[10px] font-bold uppercase text-zinc-400">Reporting Scope</span>
                      <span className="font-bold text-zinc-950 block text-sm">{pfmaStationName}</span>
                    </div>
                    <div className="p-3 bg-zinc-50/70 border border-zinc-200/80 rounded-xl space-y-1">
                      <span className="text-[10px] font-bold uppercase text-zinc-400">Monthly Imprest Advance</span>
                      <span className="font-mono font-bold text-zinc-950 block text-sm">{formatGHS(pfmaImprestAdvance)}</span>
                    </div>
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1">
                      <span className="text-[10px] font-bold uppercase text-emerald-700">Verified Tariffs Dispatched</span>
                      <span className="font-mono font-bold text-emerald-800 block text-sm">
                        {formatGHS(pfmaTotalCost)}
                      </span>
                    </div>
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-1">
                      <span className="text-[10px] font-bold uppercase text-amber-700">Liquid Imprest Balance</span>
                      <span className="font-mono font-bold text-amber-800 block text-sm">
                        {formatGHS(Math.max(0, pfmaImprestAdvance - pfmaTotalCost))}
                      </span>
                    </div>
                  </div>

                  {/* Itemized Verified Dispatches */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-zinc-700">
                      Itemized Schedule of Verified Official Dispatches ({pfmaDispatches.length})
                    </h4>
                    <div className="border border-zinc-200/80 rounded-xl overflow-hidden text-xs">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-zinc-100 text-zinc-600 font-bold uppercase text-[10px]">
                          <tr>
                            <th className="py-2 px-3">Date</th>
                            <th className="py-2 px-3">Tracking / Waybill</th>
                            <th className="py-2 px-3">Recipient &amp; Destination</th>
                            <th className="py-2 px-3">Classification</th>
                            <th className="py-2 px-3 text-right">Tariff (GHS)</th>
                            <th className="py-2 px-3 text-center">Audit Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100">
                          {pfmaDispatches.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-8 text-center text-zinc-400 font-medium">
                                No verified dispatches recorded for {monthLabel(pfmaYear, pfmaMonth)}.
                              </td>
                            </tr>
                          ) : (
                            pfmaDispatches.map((d) => (
                              <tr key={d.id}>
                                <td className="py-2 px-3 text-zinc-600 whitespace-nowrap">{formatDispatchDate(d.dispatchDate)}</td>
                                <td className="py-2 px-3 font-mono font-bold text-emerald-800">{d.emsTrackingNumber}</td>
                                <td className="py-2 px-3">
                                  <span className="font-bold text-zinc-950 block">{d.recipientName}</span>
                                  <span className="text-[10px] text-zinc-500">{d.destination}</span>
                                </td>
                                <td className="py-2 px-3 text-zinc-700">{d.purpose}</td>
                                <td className="py-2 px-3 text-right font-mono font-bold text-zinc-950">{formatGHS(d.cost)}</td>
                                <td className="py-2 px-3 text-center">
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${dispatchStatusBadgeCls(d.status)}`}>
                                    {d.status}
                                  </span>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        <tfoot className="bg-zinc-50/70 font-bold text-zinc-950 border-t border-zinc-200/80">
                          <tr>
                            <td colSpan={4} className="py-2.5 px-3 text-right uppercase text-[10px]">
                              Total Statutory Outlay Reconciled ({pfmaDispatches.length} Verified):
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-emerald-800 text-sm">
                              {formatGHS(pfmaTotalCost)}
                            </td>
                            <td className="py-2.5 px-3 text-center text-[10px] text-emerald-700">
                              {pfmaReturn ? pfmaReturn.status : 'Draft / Open'}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  {/* Dual Sign-off Blocks (Live Return Metadata) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
                    <div className="border-t-2 border-slate-400 pt-2 text-xs space-y-1">
                      <span className="font-bold text-zinc-950 block">Station Submission &amp; Verification</span>
                      <span className="text-zinc-600 block">
                        {pfmaReturn?.submittedByName || pfmaStationName}
                      </span>
                      <span className="text-[10px] text-zinc-500 block font-mono">
                        {pfmaReturn?.submittedAt
                          ? `Date Submitted: ${formatDispatchDate(pfmaReturn.submittedAt)}`
                          : 'Status: Pending Station Return Submission'}
                      </span>
                    </div>

                    <div className="border-t-2 border-slate-400 pt-2 text-xs space-y-1">
                      <span className="font-bold text-zinc-950 block">HQ Directorate Approval</span>
                      <span className="text-zinc-600 block">
                        {pfmaReturn?.approvedByName || 'Director of Administration • DVLA Head Office'}
                      </span>
                      <span
                        className={`text-[10px] block font-mono font-bold ${
                          pfmaReturn?.status === 'Approved'
                            ? 'text-emerald-700'
                            : pfmaReturn?.status === 'Unlocked'
                            ? 'text-amber-700'
                            : 'text-zinc-500'
                        }`}
                      >
                        {pfmaReturn?.status === 'Approved'
                          ? `Approved (${formatDispatchDate(pfmaReturn.approvedAt)})`
                          : pfmaReturn?.status === 'Submitted'
                          ? 'Awaiting HQ Directorate Approval'
                          : pfmaReturn?.status === 'Unlocked'
                          ? 'Unlocked for Correction'
                          : 'Not Yet Submitted'}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-zinc-50/70 border-t border-zinc-200/80 flex items-center justify-between print:hidden">
              <span className="text-xs text-zinc-500 font-medium">
                PFMA Statutory Return Document &bull; Print for Central Audit &amp; Station Records
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPfmaModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-200 rounded-xl transition cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-white" />
                  <span>Print Official PFMA Return</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
