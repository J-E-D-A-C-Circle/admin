'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '@/lib/api';

import { formatDate, calcDepreciation, decodeAssetIdParam } from '@/lib/utils';
import {
  ArrowLeft,
  Calendar,
  Shield,
  Tag,
  Cpu,
  Wrench,
  ClipboardCheck,
  Activity,
  Loader2,
  AlertTriangle,
  MapPin,
  QrCode,
  Paperclip,
  Upload,
  Trash2,
  FileText,
  Printer,
  CalendarClock,
  DollarSign,
  X,
  Plus,
  Lock,
} from 'lucide-react';
import Link from 'next/link';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LogoSpinner } from '@/components/ui/logo-spinner';
import { useToast } from '@/components/ui/toast';
import { WaybillModal, type WaybillData } from '@/components/waybill-modal';

function getExpiryBadge(dateStr: string | null | undefined) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  const diffDays = Math.round((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return {
      label: `Expired ${Math.abs(diffDays)}d ago`,
      cls: 'bg-red-500/15 text-red-400 border-red-500/30',
    };
  }
  if (diffDays <= 30) {
    return {
      label: diffDays === 0 ? 'Expires today' : `Due in ${diffDays}d`,
      cls: 'bg-amber-950/50 text-amber-400 border-amber-900/50',
    };
  }
  if (diffDays <= 60) {
    return {
      label: `In ${diffDays}d`,
      cls: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
    };
  }
  return {
    label: 'Valid',
    cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  };
}

export default function AssetDetailPage() {
  const params = useParams();
  const router = useRouter();
  const toast = useToast();
  const id = decodeAssetIdParam(params.id as string);

  const [asset, setAsset] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [maintenanceLogs, setMaintenanceLogs] = useState<any[]>([]);
  const [attachments, setAttachments] = useState<any[]>([]);
  const [docType, setDocType] = useState<'Photo' | 'Invoice' | 'Warranty' | 'Other'>('Photo');
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [attachError, setAttachError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [activeTab, setActiveTab] = useState<'specs' | 'history' | 'attachments' | 'maintenance'>('specs');
  const [userRole, setUserRole] = useState<string>('');
  const [userName, setUserName] = useState<string>('');

  // Printable Handover Waybill modal
  const [waybillData, setWaybillData] = useState<WaybillData | null>(null);

  // Log Maintenance Modal state (works for ALL equipment categories)
  const [showMaintModal, setShowMaintModal] = useState(false);
  const [maintForm, setMaintForm] = useState({
    serviceType: 'Routine' as 'Routine' | 'Major' | 'Emergency',
    serviceDate: new Date().toISOString().split('T')[0],
    nextServiceDueDate: '',
    vendorName: '',
    repairCostGhs: '',
    odometerReading: '',
    serviceNotes: '',
    markCompleted: true,
  });
  const [maintSubmitting, setMaintSubmitting] = useState(false);
  const [maintError, setMaintError] = useState('');

  const canWrite = userRole === 'Super Admin' || userRole === 'Asset Officer';

  const loadAssetDetails = async () => {
    setLoading(true);
    setError('');
    try {
      const [assetData, historyData, attachmentData, maintData] = await Promise.all([
        api.getAsset(id),
        api.getAssetHistory(id),
        api.getAssetAttachments(id).catch(() => []),
        api.getAssetMaintenance(id).catch(() => []),
      ]);
      setAsset(assetData);
      setHistory(historyData || []);
      setAttachments(attachmentData || []);
      setMaintenanceLogs(maintData || []);
    } catch (err: any) {
      console.error('Error loading asset details page:', err);
      setError(err.message || 'Failed to load asset details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!id) return;

    const hasToken = typeof window !== 'undefined' && Boolean(localStorage.getItem('dams_token'));
    setIsAuthenticated(hasToken);

    if (!hasToken) {
      const loadPublic = async () => {
        setLoading(true);
        setError('');
        try {
          const publicData = await api.getPublicAsset(id);
          setAsset(publicData);
        } catch (err: any) {
          console.error('Error loading public asset details:', err);
          setError(err.message || 'Asset not found.');
        } finally {
          setLoading(false);
        }
      };
      void loadPublic();
      return;
    }

    try {
      const u = localStorage.getItem('dams_user');
      if (u) {
        const parsed = JSON.parse(u);
        setUserRole(parsed.role || '');
        setUserName(parsed.name || parsed.username || '');
      }
    } catch {}
    void loadAssetDetails();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleLogMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asset) return;
    setMaintError('');
    setMaintSubmitting(true);
    try {
      await api.createAssetMaintenance(asset.assetId, {
        serviceType: maintForm.serviceType,
        serviceDate: maintForm.serviceDate,
        nextServiceDueDate: maintForm.nextServiceDueDate || null,
        vendorName: maintForm.vendorName.trim() || null,
        repairCostGhs: maintForm.repairCostGhs ? maintForm.repairCostGhs : null,
        odometerReading: maintForm.odometerReading ? parseInt(maintForm.odometerReading, 10) : null,
        serviceNotes: maintForm.serviceNotes.trim() || null,
        markCompleted: maintForm.markCompleted,
      });
      toast.success('Maintenance service record logged.', 'Maintenance Saved');
      setShowMaintModal(false);
      setMaintForm({
        serviceType: 'Routine',
        serviceDate: new Date().toISOString().split('T')[0],
        nextServiceDueDate: '',
        vendorName: '',
        repairCostGhs: '',
        odometerReading: '',
        serviceNotes: '',
        markCompleted: true,
      });
      setActiveTab('maintenance');
      await loadAssetDetails();
    } catch (err: any) {
      const msg = err?.message || 'Failed to log maintenance.';
      setMaintError(msg);
      toast.error(msg, 'Maintenance Error');
    } finally {
      setMaintSubmitting(false);
    }
  };

  const getStatusColor = (s: string) => {
    switch (s) {
      case 'Active':
        return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
      case 'Under_Maintenance':
        return 'bg-blue-500/10 text-blue-400 border-blue-500/20';
      case 'Damaged':
        return 'bg-red-500/10 text-red-400 border-red-500/20';
      case 'Auctioned':
        return 'bg-purple-500/10 text-purple-400 border-purple-500/20';
      default:
        return 'bg-slate-500/10 text-slate-400 border-slate-500/20';
    }
  };

  if (loading) {
    return (
      <div className="flex h-[70vh] items-center justify-center">
        <LogoSpinner size="lg" label="Loading asset lifecycle data..." />
      </div>
    );
  }

  if (error || !asset) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-slate-950 text-white p-4 space-y-4 text-center">
        <AlertTriangle className="w-12 h-12 text-red-400 animate-pulse" />
        <h2 className="text-xl font-bold">Asset Not Found</h2>
        <p className="text-slate-400 max-w-md text-sm">
          {error || `The asset with ID "${id}" could not be found.`}
        </p>
        {isAuthenticated ? (
          <button
            onClick={() => router.push('/assets')}
            className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-white rounded-lg transition-colors font-semibold text-sm shadow-md"
          >
            Back to Asset Registry
          </button>
        ) : (
          <Link
            href="/login"
            className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg transition-colors font-bold text-sm shadow-md"
          >
            Sign In to DVLA AMS
          </Link>
        )}
      </div>
    );
  }

  if (!isAuthenticated) {
    const verifyRedirect = `/verifications?assetId=${encodeURIComponent(asset.assetId)}`;
    const fullRecordRedirect = `/assets/${encodeURIComponent(asset.assetId)}`;
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 md:p-8 max-w-2xl mx-auto space-y-6">
        {/* Public Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center space-x-2.5">
            <img src="/logo.png" alt="DVLA Logo" className="w-8 h-8 rounded" />
            <div>
              <p className="text-xs font-black tracking-wider uppercase text-amber-400">DVLA Ghana</p>
              <p className="text-[11px] text-slate-400">Asset Information</p>
            </div>
          </div>
          <Link
            href={`/login?redirect=${encodeURIComponent(verifyRedirect)}`}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg transition-colors text-xs sm:text-sm flex items-center space-x-1.5 shadow-md"
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>Sign In to Verify</span>
          </Link>
        </div>

        {/* Product Summary Card */}
        <div className="p-5 sm:p-6 bg-slate-900 border border-slate-800 rounded-2xl space-y-4 shadow-xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 bg-slate-950 text-slate-300 font-mono text-xs font-bold rounded border border-slate-800 uppercase">
              {asset.categoryName}
            </span>
            {asset.subcategoryName && (
              <span className="px-2.5 py-0.5 bg-slate-950 text-slate-400 text-xs font-medium rounded border border-slate-800">
                {asset.subcategoryName}
              </span>
            )}
            <span className={`px-2.5 py-0.5 text-xs font-semibold border rounded-full ${getStatusColor(asset.status)}`}>
              {asset.status.replace('_', ' ')}
            </span>
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">{asset.name}</h1>
            <p className="text-base sm:text-lg font-mono text-amber-400 font-bold mt-1 break-all">{asset.assetId}</p>
            {asset.oldAssetId && (
              <p className="text-xs font-mono text-slate-400 mt-1">
                Old Engraved ID: <span className="text-slate-200 font-semibold">{asset.oldAssetId}</span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800 text-sm">
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">Brand / Model</p>
              <p className="text-slate-200 font-medium mt-0.5">
                {[asset.brand, asset.model].filter(Boolean).join(' ') || 'N/A'}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">Serial Number</p>
              <p className="text-slate-200 font-mono font-medium mt-0.5 break-all">{asset.serialNumber || 'N/A'}</p>
            </div>
            {asset.licensePlate && (
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">License Plate</p>
                <p className="text-slate-200 font-mono font-medium mt-0.5">{asset.licensePlate}</p>
              </div>
            )}
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">Station / Region</p>
              <p className="text-slate-200 font-medium mt-0.5">
                {asset.stationName || 'N/A'}{asset.regionName ? `, ${asset.regionName}` : ''}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">Department</p>
              <p className="text-slate-200 font-medium mt-0.5">
                {asset.departmentName || 'N/A'}{asset.subLocation ? ` • ${asset.subLocation}` : ''}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">Acquisition Date</p>
              <p className="text-slate-200 font-medium mt-0.5">{formatDate(asset.acquisitionDate)}</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">Last Verified</p>
              <p className="text-slate-200 font-medium mt-0.5">
                {asset.lastVerificationDate ? formatDate(asset.lastVerificationDate) : 'Not yet verified'}
              </p>
            </div>
          </div>

          {asset.description && (
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 text-sm">
              <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">Description</p>
              <p className="text-slate-300 mt-1 leading-relaxed">{asset.description}</p>
            </div>
          )}
        </div>

        {/* Verification Login CTA */}
        <div className="p-5 bg-slate-900/80 border border-slate-800 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start space-x-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex-shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Staff Verification Required</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Sign in with your DVLA account to verify this asset or view its full audit record.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/login?redirect=${encodeURIComponent(verifyRedirect)}`}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg transition-colors text-xs sm:text-sm flex items-center space-x-1.5"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>Verify Asset</span>
            </Link>
            <Link
              href={`/login?redirect=${encodeURIComponent(fullRecordRedirect)}`}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold rounded-lg transition-colors text-xs sm:text-sm"
            >
              Full Record
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isRetired = asset.status === 'Obsolete' || asset.status === 'Auctioned';
  const depreciation = asset.purchaseValue
    ? calcDepreciation(asset.purchaseValue, asset.acquisitionDate, asset.categoryName)
    : null;

  const cumulativeMaintenanceCost = maintenanceLogs.reduce(
    (sum, log) => sum + (parseFloat(String(log.repairCostGhs || '0')) || 0),
    0
  );
  const purchaseValueNum = parseFloat(String(asset.purchaseValue || '0')) || 0;
  const totalCostOfOwnership = purchaseValueNum + cumulativeMaintenanceCost;

  const complianceDates = [
    { label: 'Warranty Expiry', value: asset.warrantyExpiry },
    { label: 'Insurance Expiry', value: asset.insuranceExpiry },
    { label: 'Roadworthy Expiry', value: asset.roadworthyExpiry },
    { label: 'Calibration Due', value: asset.calibrationDueDate },
  ];

  const openHandoverWaybill = () => {
    setWaybillData({
      referenceNo: `DVLA-HO-${asset.assetId}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
      assetId: asset.assetId,
      assetName: asset.name,
      serialNumber: asset.serialNumber,
      categoryName: asset.categoryName,
      brand: asset.brand,
      model: asset.model,
      toRegion: asset.regionName,
      toStation: asset.stationName,
      toDepartment: asset.departmentName,
      toCustodian: asset.assignedEmployeeName
        ? `${asset.assignedEmployeeName}${asset.assignedEmployeeIdCode ? ` (${asset.assignedEmployeeIdCode})` : ''}`
        : 'Unassigned',
      reason: `Official custody handover confirmation for ${asset.name} stationed at ${asset.stationName || 'DVLA'}.`,
      date: new Date(),
      authorizedBy: userName,
      mode: 'handover',
    });
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8 space-y-6 max-w-5xl mx-auto print:hidden">
      {/* Top Header Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <button
          onClick={() => router.push('/assets')}
          className="flex items-center space-x-2 text-slate-400 hover:text-white transition-colors self-start py-1 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="text-sm font-semibold">Back to Registry</span>
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && !isRetired && (
            <>
              <Link
                href={`/verifications?assetId=${encodeURIComponent(asset.assetId)}`}
                className="px-3.5 py-2 bg-emerald-600/90 hover:bg-emerald-500 text-white font-semibold rounded-lg transition-colors text-sm flex items-center space-x-2"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>Verify Asset</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMaintError('');
                  setShowMaintModal(true);
                }}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-semibold rounded-lg transition-colors text-sm flex items-center space-x-2 cursor-pointer"
              >
                <Wrench className="w-4 h-4 text-amber-400" />
                <span>Log Maintenance</span>
              </button>
              <Link
                href={`/transfers?assetId=${encodeURIComponent(asset.assetId)}`}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-semibold rounded-lg transition-colors text-sm flex items-center space-x-2"
              >
                <span>Transfer Asset</span>
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={openHandoverWaybill}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-semibold rounded-lg transition-colors text-sm flex items-center space-x-2 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-emerald-400" />
            <span>Handover Waybill</span>
          </button>
          <Link
            href={`/assets/${encodeURIComponent(asset.assetId)}/label`}
            target="_blank"
            className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg transition-colors text-sm shadow-md flex items-center space-x-2"
          >
            <QrCode className="w-4 h-4" />
            <span>View &amp; Print Label</span>
          </Link>
        </div>
      </div>

      {/* Asset Identification Card */}
      <div className="p-6 bg-slate-900 border border-slate-800 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 opacity-[0.03] pointer-events-none transform translate-x-1/4 -translate-y-1/4">
          <Cpu className="w-96 h-96 text-white" />
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 bg-slate-950 text-slate-400 font-mono text-xs font-bold rounded border border-slate-800 uppercase">
              {asset.categoryName}
            </span>
            <span
              className={`px-2.5 py-0.5 text-xs font-semibold border rounded-full ${getStatusColor(asset.status)}`}
            >
              {asset.status.replace('_', ' ')}
            </span>
          </div>
          <div>
            <h1 className="text-3xl font-black tracking-tight text-white">{asset.name}</h1>
            <p className="text-lg font-mono text-amber-500 font-bold mt-1 tracking-tight">{asset.assetId}</p>
            {asset.oldAssetId && (
              <p className="text-xs font-mono text-slate-400 mt-1">
                Old Engraved ID: <span className="text-slate-200 font-semibold">{asset.oldAssetId}</span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-4 text-sm text-slate-400 pt-1">
            <div className="flex items-center space-x-1">
              <MapPin className="w-4 h-4 text-slate-500" />
              <span>
                {asset.stationName} station, {asset.regionName}
              </span>
            </div>
          </div>
        </div>

        {/* Small QR Code Preview */}
        <div className="flex-shrink-0 bg-white p-2.5 rounded-xl border border-slate-800 flex flex-col items-center justify-center self-start md:self-center shadow-md">
          <Link href={`/assets/${encodeURIComponent(asset.assetId)}/label`} target="_blank" className="group flex flex-col items-center">
            <QRCodeSVG
              value={
                typeof window !== 'undefined'
                  ? `${window.location.origin}/assets/${encodeURIComponent(asset.assetId)}`
                  : `/assets/${encodeURIComponent(asset.assetId)}`
              }
              size={84}
              level="M"
              bgColor="#ffffff"
              fgColor="#0f172a"
            />
            <span className="mt-1 text-[9px] font-bold uppercase tracking-wider text-emerald-700 group-hover:underline">
              Print Label
            </span>
          </Link>
        </div>
      </div>

      {/* Scan Summary Highlights */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-500 mb-1">
            Description / Specifications
          </p>
          <p className="text-sm text-slate-200 font-medium leading-relaxed line-clamp-3">
            {asset.description ||
              [asset.brand, asset.model, asset.subcategoryName].filter(Boolean).join(' • ') ||
              'No description provided'}
          </p>
          <p className="mt-2 text-xs text-slate-400 font-mono">
            S/N: {asset.serialNumber || 'N/A'}
            {asset.brand || asset.model ? ` • ${[asset.brand, asset.model].filter(Boolean).join(' ')}` : ''}
          </p>
        </div>

        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 mb-1">
            Employee / Department
          </p>
          <p className="text-sm text-white font-bold">
            {asset.assignedEmployeeName
              ? `${asset.assignedEmployeeName}${asset.assignedEmployeeIdCode ? ` (${asset.assignedEmployeeIdCode})` : ''}`
              : 'Unassigned'}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Department: <span className="text-slate-200 font-medium">{asset.departmentName || 'N/A'}</span>
          </p>
        </div>

        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400 mb-1">Station</p>
          <p className="text-sm text-white font-bold">{asset.stationName || 'N/A'}</p>
          <p className="mt-1 text-xs text-slate-400">
            Region: <span className="text-slate-200 font-medium">{asset.regionName || 'N/A'}</span>
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        id="asset-detail-tabs"
        className="flex border-b border-slate-800 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <button
          onClick={() => setActiveTab('specs')}
          className={`py-3 px-6 text-sm font-bold uppercase tracking-wider border-b-2 transition-colors cursor-pointer ${
            activeTab === 'specs'
              ? 'border-amber-500 text-amber-500'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Specifications
        </button>
        <button
          onClick={() => setActiveTab('history')}
          className={`py-3 px-6 text-sm font-bold uppercase tracking-wider border-b-2 transition-colors cursor-pointer ${
            activeTab === 'history'
              ? 'border-amber-500 text-amber-500'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Timeline History
        </button>
        <button
          onClick={() => setActiveTab('attachments')}
          className={`py-3 px-6 text-sm font-bold uppercase tracking-wider border-b-2 transition-colors flex items-center space-x-1.5 cursor-pointer ${
            activeTab === 'attachments'
              ? 'border-amber-500 text-amber-500'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Photos &amp; Docs</span>
          {attachments.length > 0 && (
            <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-amber-500/20 text-amber-400">
              {attachments.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('maintenance')}
          className={`py-3 px-6 text-sm font-bold uppercase tracking-wider border-b-2 transition-colors flex items-center space-x-1.5 cursor-pointer ${
            activeTab === 'maintenance'
              ? 'border-blue-500 text-blue-500'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Maintenance &amp; TCO</span>
          {maintenanceLogs.length > 0 && (
            <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-blue-500/20 text-blue-400">
              {maintenanceLogs.length}
            </span>
          )}
        </button>
      </div>

      {/* Tabs Content */}
      <div className="space-y-6">
        {/* Specifications Tab */}
        {activeTab === 'specs' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-2 space-y-6">
              <div className="p-6 bg-slate-900 border border-slate-800 rounded-xl space-y-4 shadow-sm">
                <h3 className="text-lg font-bold text-white flex items-center space-x-2">
                  <Tag className="w-5 h-5 text-amber-500" />
                  <span>Asset Specifications</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3 bg-slate-950/40 rounded-lg border border-slate-800/70">
                    <p className="text-xs text-slate-500 font-bold uppercase">Brand</p>
                    <p className="text-sm font-medium text-slate-200 mt-0.5">{asset.brand || 'N/A'}</p>
                  </div>
                  <div className="p-3 bg-slate-950/40 rounded-lg border border-slate-800/70">
                    <p className="text-xs text-slate-500 font-bold uppercase">Model</p>
                    <p className="text-sm font-medium text-slate-200 mt-0.5">{asset.model || 'N/A'}</p>
                  </div>
                  <div className="p-3 bg-slate-950/40 rounded-lg border border-slate-800/70">
                    <p className="text-xs text-slate-500 font-bold uppercase">
                      {asset.categoryName === 'Vehicles' ? 'Chassis Number / VIN' : 'Serial Number'}
                    </p>
                    <p className="text-sm font-mono text-slate-200 mt-0.5 font-bold">{asset.serialNumber}</p>
                  </div>
                  <div className="p-3 bg-slate-950/40 rounded-lg border border-slate-800/70">
                    <p className="text-xs text-slate-500 font-bold uppercase">Subcategory</p>
                    <p className="text-sm font-medium text-slate-200 mt-0.5">{asset.subcategoryName || 'N/A'}</p>
                  </div>
                  {asset.categoryName === 'Vehicles' && (
                    <>
                      <div className="p-3 bg-slate-950/40 rounded-lg border border-slate-800/70">
                        <p className="text-xs text-slate-500 font-bold uppercase">License Plate</p>
                        <p className="text-sm font-medium text-slate-200 mt-0.5">{asset.licensePlate || 'N/A'}</p>
                      </div>
                      <div className="p-3 bg-slate-950/40 rounded-lg border border-slate-800/70">
                        <p className="text-xs text-slate-500 font-bold uppercase">Engine Number</p>
                        <p className="text-sm font-medium text-slate-200 mt-0.5">{asset.engineNumber || 'N/A'}</p>
                      </div>
                    </>
                  )}
                </div>
                {asset.description && (
                  <div className="pt-2">
                    <p className="text-xs text-slate-500 font-bold uppercase">Description / Notes</p>
                    <p className="text-sm text-slate-300 mt-1 whitespace-pre-wrap bg-slate-950/20 p-3 rounded-lg border border-slate-800/60">
                      {asset.description}
                    </p>
                  </div>
                )}
              </div>

              {/* Assignment details */}
              <div className="p-6 bg-slate-900 border border-slate-800 rounded-xl space-y-4 shadow-sm">
                <h3 className="text-lg font-bold text-white flex items-center space-x-2">
                  <Shield className="w-5 h-5 text-amber-500" />
                  <span>Location &amp; Employee Assignment</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3 bg-slate-950/40 rounded-lg border border-slate-800/70">
                    <p className="text-xs text-slate-500 font-bold uppercase">Department</p>
                    <p className="text-sm font-semibold text-slate-200 mt-0.5">{asset.departmentName}</p>
                  </div>
                  <div className="p-3 bg-slate-950/40 rounded-lg border border-slate-800/70">
                    <p className="text-xs text-slate-500 font-bold uppercase">Sub-Location / Room</p>
                    <p className="text-sm font-semibold text-slate-200 mt-0.5">
                      {asset.subLocation || 'Not specified'}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-950/40 rounded-lg border border-slate-800/70">
                    <p className="text-xs text-slate-500 font-bold uppercase">Assigned Employee</p>
                    {asset.assignedEmployeeName ? (
                      <div>
                        <p className="text-sm font-bold text-slate-200 mt-0.5">{asset.assignedEmployeeName}</p>
                        <p className="text-[10px] text-slate-500 font-mono mt-0.5">{asset.assignedEmployeeIdCode}</p>
                      </div>
                    ) : (
                      <p className="text-sm text-slate-500 italic mt-0.5">Unassigned</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Compliance & Expiry Dates */}
              <div className="p-6 bg-slate-900 border border-slate-800 rounded-xl space-y-4 shadow-sm">
                <h3 className="text-lg font-bold text-white flex items-center space-x-2">
                  <CalendarClock className="w-5 h-5 text-amber-500" />
                  <span>Compliance, Warranty &amp; Expiry Schedule</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {complianceDates.map((item) => {
                    const badge = getExpiryBadge(item.value);
                    return (
                      <div
                        key={item.label}
                        className="p-3 bg-slate-950/40 rounded-lg border border-slate-800/70 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-[11px] text-slate-500 font-bold uppercase">{item.label}</p>
                          <p className="text-sm font-mono font-medium text-slate-200 mt-0.5">
                            {item.value ? formatDate(item.value) : 'Not tracked'}
                          </p>
                        </div>
                        {badge && (
                          <span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${badge.cls}`}>
                            {badge.label}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Sidebar with Acquisition / Depreciation / TCO */}
            <div className="space-y-6">
              <div className="p-6 bg-slate-900 border border-slate-800 rounded-xl space-y-4 shadow-sm">
                <h3 className="text-lg font-bold text-white flex items-center space-x-2">
                  <Calendar className="w-5 h-5 text-amber-500" />
                  <span>Acquisition Details</span>
                </h3>
                <div className="space-y-3.5">
                  <div>
                    <p className="text-xs text-slate-500 font-bold uppercase">Acquisition Date</p>
                    <p className="text-sm font-medium text-slate-200 mt-0.5">{formatDate(asset.acquisitionDate)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 font-bold uppercase">Last Audit Verification</p>
                    <p className="text-sm font-medium text-slate-200 mt-0.5">{formatDate(asset.lastVerificationDate)}</p>
                  </div>
                </div>
              </div>

              {/* Depreciation & TCO Card */}
              {(depreciation || cumulativeMaintenanceCost > 0) && (
                <div className="p-6 bg-slate-900 border border-slate-800 rounded-xl space-y-4 shadow-sm relative overflow-hidden">
                  <div className="absolute right-0 bottom-0 opacity-[0.03] pointer-events-none transform translate-x-1/6 translate-y-1/6">
                    <Activity className="w-32 h-32 text-emerald-400" />
                  </div>
                  <h3 className="text-lg font-bold text-white flex items-center space-x-2">
                    <DollarSign className="w-5 h-5 text-emerald-400" />
                    <span>Valuation &amp; TCO</span>
                  </h3>
                  <div className="space-y-3">
                    {depreciation && (
                      <>
                        <div>
                          <p className="text-[10px] text-slate-500 font-bold uppercase">Original Cost</p>
                          <p className="text-lg font-black text-white">
                            GHS {depreciation.purchaseValue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </p>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <p className="text-[10px] text-slate-500 font-bold uppercase">Deprec. Rate</p>
                            <p className="text-xs font-bold text-emerald-400">{depreciation.ratePercent}% / yr</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-500 font-bold uppercase">Age in Service</p>
                            <p className="text-xs font-bold text-slate-300">{depreciation.yearsInService} yrs</p>
                          </div>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500 font-bold uppercase">Accumulated Depreciation</p>
                          <p className="text-sm font-bold text-slate-300">
                            GHS {depreciation.depreciationAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })} ({depreciation.depreciatedPercent}%)
                          </p>
                        </div>
                        <div className="border-t border-slate-800 pt-3">
                          <p className="text-[10px] text-slate-500 font-bold uppercase">Current Net Book Value</p>
                          <p className="text-xl font-black text-amber-500">
                            GHS {depreciation.bookValue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </p>
                        </div>
                      </>
                    )}
                    <div className="border-t border-slate-800 pt-3 space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-400">Cumulative Maintenance:</span>
                        <span className="font-mono font-bold text-sky-400">
                          GHS {cumulativeMaintenanceCost.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-400 font-semibold">Total Cost of Ownership:</span>
                        <span className="font-mono font-extrabold text-white">
                          GHS {totalCostOfOwnership.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* History timeline Tab */}
        {activeTab === 'history' && (
          <div className="p-6 bg-slate-900 border border-slate-800 rounded-xl shadow-sm space-y-6">
            <h3 className="text-lg font-bold text-white flex items-center space-x-2">
              <Activity className="w-5 h-5 text-amber-500" />
              <span>Lifecycle History Timeline</span>
            </h3>
            {history.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-12 italic">
                No timeline history events logged for this asset.
              </p>
            ) : (
              <div className="relative border-l border-slate-800 pl-6 ml-3 space-y-8 py-2">
                {history.map((h: any) => {
                  const changes = h.description.split('; ');
                  return (
                    <div key={h.id} className="relative">
                      <span className="absolute -left-[31px] top-1.5 flex items-center justify-center w-2.5 h-2.5 rounded-full bg-amber-500 ring-4 ring-slate-900"></span>
                      <div className="space-y-1.5 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-white px-2 py-0.5 bg-slate-800 rounded border border-slate-700/60 uppercase">
                            {h.actionType.replace(/([A-Z])/g, ' $1').trim()}
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono">
                            {new Date(h.createdAt).toLocaleString('en-GB')}
                          </span>
                        </div>
                        <ul className="space-y-1 pl-1">
                          {changes.map((change: string, idx: number) => (
                            <li key={idx} className="text-sm text-slate-300 flex items-start gap-1.5">
                              <span className="text-amber-500 font-bold">›</span>
                              <span>{change.trim()}</span>
                            </li>
                          ))}
                        </ul>
                        <div className="text-[10px] text-slate-500 border-t border-slate-800/70 pt-1 mt-1">
                          Performed by:{' '}
                          <span className="font-semibold text-slate-400">
                            {h.userName} ({h.userUsername})
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Maintenance & TCO Tab (ALL equipment categories) */}
        {activeTab === 'maintenance' && (
          <div className="p-6 bg-slate-900 border border-slate-800 rounded-xl shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center space-x-2">
                  <Wrench className="w-5 h-5 text-blue-400" />
                  <span>Equipment Maintenance, Repair Cost &amp; TCO</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Service records, vendor repairs, and cumulative ownership expenditure across this asset&apos;s lifecycle.
                </p>
              </div>
              {canWrite && !isRetired && (
                <button
                  type="button"
                  onClick={() => {
                    setMaintError('');
                    setShowMaintModal(true);
                  }}
                  className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-xs inline-flex items-center space-x-1.5 cursor-pointer self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log Maintenance</span>
                </button>
              )}
            </div>

            {/* TCO Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                <p className="text-[10px] uppercase font-bold text-slate-400">Purchase Cost</p>
                <p className="text-lg font-black text-white mt-1 font-mono">
                  {purchaseValueNum > 0
                    ? `GHS ${purchaseValueNum.toLocaleString(undefined, { minimumFractionDigits: 2 })}`
                    : 'Not Recorded'}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                <p className="text-[10px] uppercase font-bold text-slate-400">
                  Cumulative Maintenance ({maintenanceLogs.length} {maintenanceLogs.length === 1 ? 'log' : 'logs'})
                </p>
                <p className="text-lg font-black text-sky-400 mt-1 font-mono">
                  GHS {cumulativeMaintenanceCost.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-900/40">
                <p className="text-[10px] uppercase font-bold text-emerald-400">Total Cost of Ownership (TCO)</p>
                <p className="text-lg font-black text-emerald-400 mt-1 font-mono">
                  GHS {totalCostOfOwnership.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </p>
              </div>
            </div>

            {maintenanceLogs.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-10 italic">
                No maintenance services logged for this asset yet.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-800 rounded-lg">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/40 text-slate-400 font-semibold uppercase">
                      <th className="py-3 px-4">Service Date</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Vendor / Tech</th>
                      <th className="py-3 px-4">Repair Cost</th>
                      {asset.categoryName === 'Vehicles' && <th className="py-3 px-4">Odometer</th>}
                      <th className="py-3 px-4">Service Notes</th>
                      <th className="py-3 px-4">Next Due</th>
                      <th className="py-3 px-4">Recorded By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 text-slate-300">
                    {maintenanceLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-800/10">
                        <td className="py-3 px-4 font-mono font-medium whitespace-nowrap">
                          {formatDate(log.serviceDate)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              log.serviceType === 'Emergency'
                                ? 'bg-red-500/10 text-red-400 border border-red-500/20'
                                : log.serviceType === 'Major'
                                  ? 'bg-orange-500/10 text-orange-400 border border-orange-500/20'
                                  : 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                            }`}
                          >
                            {log.serviceType}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-200">{log.vendorName || '—'}</td>
                        <td className="py-3 px-4 font-mono text-emerald-400 whitespace-nowrap">
                          {log.repairCostGhs
                            ? `GHS ${Number(log.repairCostGhs).toLocaleString(undefined, { minimumFractionDigits: 2 })}`
                            : '—'}
                        </td>
                        {asset.categoryName === 'Vehicles' && (
                          <td className="py-3 px-4 font-mono">
                            {log.odometerReading ? `${log.odometerReading.toLocaleString()} km` : '—'}
                          </td>
                        )}
                        <td className="py-3 px-4 max-w-xs truncate" title={log.serviceNotes || ''}>
                          {log.serviceNotes || '—'}
                        </td>
                        <td className="py-3 px-4 font-mono text-blue-400 font-medium whitespace-nowrap">
                          {log.nextServiceDueDate ? formatDate(log.nextServiceDueDate) : '—'}
                        </td>
                        <td className="py-3 px-4 text-slate-400">{log.recorderName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Photos & Documents Tab */}
        {activeTab === 'attachments' && (
          <div className="p-6 bg-slate-900 border border-slate-800 rounded-xl shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center space-x-2">
                  <Paperclip className="w-5 h-5 text-amber-500" />
                  <span>Asset Photos &amp; Supporting Documents</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Upload photos, purchase invoices (PDF), or warranty certificates for this asset.
                </p>
              </div>
              {canWrite && (
                <div className="flex items-center space-x-2">
                  <Select
                    value={docType}
                    onValueChange={(val) => setDocType(val as 'Photo' | 'Invoice' | 'Warranty' | 'Other')}
                  >
                    <SelectTrigger className="w-[165px] h-9 text-xs">
                      <SelectValue placeholder="Document Type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Photo">Photo</SelectItem>
                      <SelectItem value="Invoice">Invoice / Receipt</SelectItem>
                      <SelectItem value="Warranty">Warranty</SelectItem>
                      <SelectItem value="Other">Other Document</SelectItem>
                    </SelectContent>
                  </Select>
                  <label className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-xs flex items-center space-x-1.5 cursor-pointer transition-colors">
                    {uploadingDoc ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingDoc ? 'Uploading...' : 'Upload File'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      disabled={uploadingDoc}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setAttachError('');
                        setUploadingDoc(true);
                        try {
                          const uploaded = await api.uploadFile(file, 'assets');
                          await api.addAssetAttachment(asset.assetId, {
                            fileName: uploaded.fileName || file.name,
                            docType,
                            fileUrl: uploaded.url,
                            mimeType: uploaded.mimeType || file.type,
                          });
                          const refreshed = await api.getAssetAttachments(asset.assetId);
                          setAttachments(refreshed || []);
                          toast.success(`"${file.name}" attached to asset.`, 'Attachment Uploaded');
                        } catch (err: unknown) {
                          const msg = err instanceof Error ? err.message : 'Upload failed';
                          setAttachError(msg);
                          toast.error(msg, 'Upload Failed');
                        } finally {
                          setUploadingDoc(false);
                          e.target.value = '';
                        }
                      }}
                    />
                  </label>
                </div>
              )}
            </div>

            {attachError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-red-400 text-xs">
                {attachError}
              </div>
            )}

            {attachments.length === 0 ? (
              <div className="p-8 text-center text-slate-500 text-sm">
                No photos or documents attached to this asset yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {attachments.map((att) => {
                  const isPdf = att.mimeType === 'application/pdf' || att.fileUrl?.endsWith('.pdf');
                  return (
                    <div
                      key={att.id}
                      className="bg-slate-950/60 border border-slate-800 rounded-xl overflow-hidden flex flex-col"
                    >
                      {isPdf ? (
                        <a
                          href={att.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="h-40 flex flex-col items-center justify-center bg-slate-950 text-slate-300 hover:text-amber-400 transition-colors p-4"
                        >
                          <FileText className="w-10 h-10 mb-2 text-amber-400" />
                          <span className="text-xs font-semibold">Open PDF Document</span>
                        </a>
                      ) : (
                        <a href={att.fileUrl} target="_blank" rel="noreferrer" className="block h-40 bg-slate-950">
                          <img src={att.fileUrl} alt={att.fileName} className="w-full h-full object-cover" />
                        </a>
                      )}
                      <div className="p-3 flex items-center justify-between gap-2 border-t border-slate-800">
                        <div className="min-w-0">
                          <span className="inline-block px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-slate-800 text-amber-400 mb-1">
                            {att.docType}
                          </span>
                          <p className="text-xs font-medium text-slate-200 truncate" title={att.fileName}>
                            {att.fileName}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {att.uploadedByName || 'User'} • {formatDate(att.createdAt)}
                          </p>
                        </div>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await api.deleteAssetAttachment(asset.assetId, att.id);
                                setAttachments((prev) => prev.filter((item) => item.id !== att.id));
                                toast.success('Attachment removed.', 'Removed');
                              } catch (err: unknown) {
                                setAttachError(err instanceof Error ? err.message : 'Failed to delete attachment');
                              }
                            }}
                            className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
                            title="Remove attachment"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Log Maintenance Modal */}
      {showMaintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-800">
              <div className="flex items-center space-x-2">
                <Wrench className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-base font-bold text-white">Log Equipment Maintenance</h3>
                  <p className="text-xs text-slate-400 font-mono">
                    {asset.assetId} — {asset.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMaintModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleLogMaintenance} className="p-5 space-y-4 text-xs">
              {maintError && (
                <div className="p-3 bg-red-950/40 border border-red-900/50 text-red-200 rounded-lg">
                  {maintError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-400 uppercase mb-1">Service Type *</label>
                  <Select
                    value={maintForm.serviceType}
                    onValueChange={(val) =>
                      setMaintForm((p) => ({ ...p, serviceType: val as 'Routine' | 'Major' | 'Emergency' }))
                    }
                  >
                    <SelectTrigger className="w-full h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Routine">Routine Service</SelectItem>
                      <SelectItem value="Major">Major Repair / Overhaul</SelectItem>
                      <SelectItem value="Emergency">Emergency Breakdown</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-400 uppercase mb-1">Service Date *</label>
                  <input
                    type="date"
                    required
                    value={maintForm.serviceDate}
                    onChange={(e) => setMaintForm((p) => ({ ...p, serviceDate: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-400 uppercase mb-1">Vendor / Technician</label>
                  <input
                    type="text"
                    value={maintForm.vendorName}
                    onChange={(e) => setMaintForm((p) => ({ ...p, vendorName: e.target.value }))}
                    placeholder="e.g. DVLA IT Workshop / Toyota GH"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-400 uppercase mb-1">Repair Cost (GHS)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={maintForm.repairCostGhs}
                    onChange={(e) => setMaintForm((p) => ({ ...p, repairCostGhs: e.target.value }))}
                    placeholder="e.g. 1500.00"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-400 uppercase mb-1">Next Service Due</label>
                  <input
                    type="date"
                    value={maintForm.nextServiceDueDate}
                    onChange={(e) => setMaintForm((p) => ({ ...p, nextServiceDueDate: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200"
                  />
                </div>
                {asset.categoryName === 'Vehicles' && (
                  <div>
                    <label className="block font-semibold text-slate-400 uppercase mb-1">Odometer (km)</label>
                    <input
                      type="number"
                      min="0"
                      value={maintForm.odometerReading}
                      onChange={(e) => setMaintForm((p) => ({ ...p, odometerReading: e.target.value }))}
                      placeholder="e.g. 52400"
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-400 uppercase mb-1">Service Notes *</label>
                <textarea
                  rows={3}
                  required
                  value={maintForm.serviceNotes}
                  onChange={(e) => setMaintForm((p) => ({ ...p, serviceNotes: e.target.value }))}
                  placeholder="Describe work performed, parts replaced, or calibration findings..."
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200"
                />
              </div>

              <label className="flex items-center space-x-2 cursor-pointer text-slate-300">
                <input
                  type="checkbox"
                  checked={maintForm.markCompleted}
                  onChange={(e) => setMaintForm((p) => ({ ...p, markCompleted: e.target.checked }))}
                  className="w-4 h-4 rounded border-slate-700 bg-slate-950 text-amber-500"
                />
                <span>Service completed — keep/return asset status to Active (uncheck to mark Under Maintenance)</span>
              </label>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowMaintModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={maintSubmitting}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold inline-flex items-center space-x-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {maintSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wrench className="w-3.5 h-3.5" />}
                  <span>{maintSubmitting ? 'Saving...' : 'Save Service Log'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Handover Waybill Modal */}
      <WaybillModal open={Boolean(waybillData)} data={waybillData} onClose={() => setWaybillData(null)} />
    </div>
  );
}
