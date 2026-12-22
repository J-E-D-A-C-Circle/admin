'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import {
  Search,
  Filter,
  ArrowLeftRight,
  ChevronDown,
  Loader2,
  AlertCircle,
  CheckCircle2,
  X,
  ChevronRight,
  Plus,
  Printer,
} from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TablePagination } from '@/components/ui/table-pagination';
import { LogoSpinner } from '@/components/ui/logo-spinner';
import { WaybillModal, type WaybillData } from '@/components/waybill-modal';

type Transfer = {
  id: number;
  assetId: string;
  assetName: string;
  serialNumber?: string | null;
  fromStation: string;
  toStation: string;
  fromRegion: string;
  toRegion: string;
  fromDepartment: string;
  toDepartment: string;
  previousEmployee?: string | null;
  newEmployee?: string | null;
  transferredByUsername?: string | null;
  reason: string;
  transferDate: string;
  transferredBy: string;
  status: string;
  approvedByUserId?: number;
  approvalDate?: string;
  signatureUrl?: string;
  trail?: Transfer[];
};

export default function TransfersPage() {
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [lookups, setLookups] = useState<any>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [userRole, setUserRole] = useState<string>('');

  const [limit, setLimit] = useState(20);

  const [form, setForm] = useState({
    assetId: '',
    toRegionId: '',
    toStationId: '',
    toDepartmentId: '',
    newEmployeeId: '',
    reason: '',
  });

  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkAssetIds, setBulkAssetIds] = useState('');
  const [expandedTransferId, setExpandedTransferId] = useState<number | null>(null);
  const [waybillData, setWaybillData] = useState<WaybillData | null>(null);

  const [assetSuggestions, setAssetSuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const filteredStations = useMemo(() => {
    if (!form.toRegionId || !lookups.stations) return [];
    return lookups.stations.filter((s: any) => s.regionId === parseInt(form.toRegionId));
  }, [form.toRegionId, lookups.stations]);

  const filteredEmployees = useMemo(() => {
    if (!form.toStationId || !lookups.employees) return [];
    return lookups.employees.filter((e: any) => e.stationId === parseInt(form.toStationId));
  }, [form.toStationId, lookups.employees]);

  const openTransferWaybill = (entry: Transfer) => {
    setWaybillData({
      referenceNo: `DVLA-WB-${String(entry.id).padStart(5, '0')}`,
      assetId: entry.assetId,
      assetName: entry.assetName,
      serialNumber: entry.serialNumber || null,
      fromRegion: entry.fromRegion,
      fromStation: entry.fromStation,
      fromDepartment: entry.fromDepartment,
      fromCustodian: entry.previousEmployee || 'Unassigned',
      toRegion: entry.toRegion,
      toStation: entry.toStation,
      toDepartment: entry.toDepartment,
      toCustodian: entry.newEmployee || 'Unassigned',
      reason: entry.reason,
      date: entry.transferDate,
      authorizedBy: entry.transferredBy || 'DVLA Officer',
      mode: 'transfer',
    });
  };

  // Quick Add Employee modal state
  const [showEmployeeModal, setShowEmployeeModal] = useState(false);
  const [empForm, setEmpForm] = useState({
    employeeId: '',
    name: '',
    position: '',
    regionId: '',
    stationId: '',
    departmentId: '',
  });
  const [empStations, setEmpStations] = useState<any[]>([]);
  const [empCustomPosition, setEmpCustomPosition] = useState('');
  const [empSubmitting, setEmpSubmitting] = useState(false);
  const [empError, setEmpError] = useState('');

  const positionOptions = Array.from(
    new Set([
      'Licensing Officer',
      'Vehicle Examiner',
      'IT Officer',
      'Transport Officer',
      'Asset Officer',
      'Accountant',
      'Administrative Officer',
      'Internal Auditor',
      'Station Manager',
      'Regional Manager',
      'Stores Officer',
      'Security Officer',
      'Driver',
      ...((lookups.employees || []).map((e: any) => e.position).filter(Boolean) as string[]),
    ])
  ).sort();

  const openAddEmployeeModal = () => {
    const regId = form.toRegionId || '';
    setEmpForm({
      employeeId: '',
      name: '',
      position: '',
      regionId: regId,
      stationId: form.toStationId || '',
      departmentId: form.toDepartmentId || '',
    });
    setEmpCustomPosition('');
    if (regId && lookups.stations) {
      setEmpStations(lookups.stations.filter((s: any) => s.regionId === parseInt(regId)));
    } else {
      setEmpStations(lookups.stations || []);
    }
    setEmpError('');
    setShowEmployeeModal(true);
  };

  const handleCreateEmployeeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmpError('');
    const finalPosition = empForm.position === '__other__' ? empCustomPosition.trim() : empForm.position.trim();
    if (!finalPosition) {
      setEmpError('Please select or enter a position / role.');
      return;
    }
    if (!empForm.stationId || !empForm.departmentId) {
      setEmpError('Please select region, station, and department.');
      return;
    }
    setEmpSubmitting(true);
    try {
      await api.createEmployee({
        employeeId: empForm.employeeId.trim(),
        name: empForm.name.trim(),
        position: finalPosition,
        departmentId: parseInt(empForm.departmentId),
        stationId: parseInt(empForm.stationId),
      });
      const updatedLookups = await api.getLookups();
      setLookups(updatedLookups);
      const newEmp = updatedLookups?.employees?.find(
        (emp: any) => emp.employeeId === empForm.employeeId.trim()
      );
      if (newEmp) {
        setForm((prev) => ({
          ...prev,
          toRegionId: empForm.regionId || prev.toRegionId,
          toStationId: String(newEmp.stationId),
          newEmployeeId: String(newEmp.id),
        }));
      }
      setShowEmployeeModal(false);
    } catch (err: any) {
      setEmpError(err.message || 'Failed to create employee.');
    } finally {
      setEmpSubmitting(false);
    }
  };

  useEffect(() => {
    fetchTransfers();
  }, [page, limit, search]);

  useEffect(() => {
    api.getLookups().then(setLookups).catch(console.error);
    const u = localStorage.getItem('dams_user');
    if (u) {
      setUserRole(JSON.parse(u).role);
    }
    if (typeof window !== 'undefined') {
      const prefillId = new URLSearchParams(window.location.search).get('assetId');
      if (prefillId) {
        openTransferModal(prefillId);
      }
    }
  }, []);

  const openTransferModal = async (assetId: string) => {
    setForm({
      assetId,
      toRegionId: '',
      toStationId: '',
      toDepartmentId: '',
      newEmployeeId: '',
      reason: '',
    });
    setError('');
    setShowSuggestions(false);
    setShowModal(true);
    if (assetId.trim()) {
      try {
        const a = await api.getAsset(assetId.trim());
        setForm((prev) => ({
          ...prev,
          toRegionId: a.regionId ? String(a.regionId) : '',
          toStationId: a.stationId ? String(a.stationId) : '',
          toDepartmentId: a.departmentId ? String(a.departmentId) : '',
        }));
      } catch {
        // Ignore if asset not found yet
      }
    }
  };

  const fetchTransfers = async () => {
    setLoading(true);
    try {
      const data = await api.getTransfers({ page, limit, search });
      setTransfers(data.data || []);
      setTotalCount(data.total || 0);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const updateForm = (k: string, v: string) => setForm((prev) => ({ ...prev, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.transferAsset({
        assetId: form.assetId,
        toRegionId: parseInt(form.toRegionId),
        toStationId: parseInt(form.toStationId),
        toDepartmentId: parseInt(form.toDepartmentId),
        newEmployeeId: form.newEmployeeId ? parseInt(form.newEmployeeId) : null,
        reason: form.reason,
      });
      setSuccessMsg('Transfer completed and asset location updated.');
      setShowModal(false);
      setForm({ assetId: '', toRegionId: '', toStationId: '', toDepartmentId: '', newEmployeeId: '', reason: '' });
      fetchTransfers();
    } catch (err: any) {
      setError(err.message || 'Failed to record transfer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const ids = bulkAssetIds.split(',').map(id => id.trim()).filter(Boolean);
      if (ids.length === 0) throw new Error('Please enter at least one Asset ID');

      await api.bulkTransferAssets({
        assetIds: ids,
        toRegionId: parseInt(form.toRegionId),
        toStationId: parseInt(form.toStationId),
        toDepartmentId: parseInt(form.toDepartmentId),
        newEmployeeId: form.newEmployeeId ? parseInt(form.newEmployeeId) : null,
        reason: form.reason,
      });
      setSuccessMsg(`Bulk transfer completed for ${ids.length} asset(s) and locations updated.`);
      setShowBulkModal(false);
      setForm({ assetId: '', toRegionId: '', toStationId: '', toDepartmentId: '', newEmployeeId: '', reason: '' });
      setBulkAssetIds('');
      fetchTransfers();
    } catch (err: any) {
      setError(err.message || 'Failed to initiate bulk transfer.');
    } finally {
      setSubmitting(false);
    }
  };

  const totalPages = Math.ceil(totalCount / limit);

  const inputClass =
    'w-full px-3 py-2.5 bg-slate-950 border border-slate-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-lg text-slate-200 text-sm placeholder-slate-600 focus:outline-none';
  const selectClass =
    'w-full px-3 py-2.5 bg-slate-950 border border-slate-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-lg text-slate-300 text-sm focus:outline-none';
  const labelClass = 'block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5';

  const canTransfer = userRole === 'Super Admin' || userRole === 'Asset Officer';

  return (
    <div className={`space-y-5 ${waybillData ? 'print:hidden' : ''}`}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-white">Transfers</h1>
          <p className="text-sm text-slate-400">Record and view all asset transfers between stations</p>
        </div>
        {canTransfer && (
          <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
            <button
              onClick={() => setShowBulkModal(true)}
              className="flex items-center justify-center px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-sm w-full sm:w-auto"
            >
              <ArrowLeftRight className="w-4 h-4 mr-2" />
              <span className="whitespace-nowrap">Bulk Transfer</span>
            </button>
            <button
              onClick={() => setShowModal(true)}
              className="flex items-center justify-center px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-sm w-full sm:w-auto"
            >
              <ArrowLeftRight className="w-4 h-4 mr-2" />
              <span className="whitespace-nowrap">New Transfer</span>
            </button>
          </div>
        )}
      </div>

      {successMsg && (
        <div className="flex items-center space-x-2 p-3 bg-emerald-950/40 border border-emerald-900/50 text-emerald-200 rounded-lg text-sm">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>{successMsg}</span>
          <button onClick={() => setSuccessMsg('')} className="ml-auto text-emerald-400 hover:text-emerald-200">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search */}
      <div className="relative max-w-xs">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search asset ID or station..."
          className="w-full pl-9 pr-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-300 placeholder-slate-600 focus:outline-none focus:border-amber-500"
        />
      </div>

      {/* Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <>
          {/* Mobile Card View */}
          <div className="md:hidden space-y-3 px-2 py-3">
            {transfers.map((t) => {
              const isExpanded = expandedTransferId === t.id;
              const trail = Array.isArray(t.trail) && t.trail.length > 0 ? t.trail : [t];
              return (
                <div key={`mobile-t-${t.id}`} className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm flex flex-col">
                  <div className="p-3">
                    <div className="flex justify-between items-start mb-2.5 gap-2">
                      <div className="flex space-x-3 items-center flex-1 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-slate-800/50 border border-slate-700/50 flex items-center justify-center flex-shrink-0 shadow-sm">
                          <ArrowLeftRight className="w-5 h-5 text-slate-400" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h3 className="font-semibold text-slate-200 text-sm leading-tight truncate">{t.assetName}</h3>
                          <p className="text-[10px] text-slate-400 font-mono mt-0.5 truncate">{t.assetId}</p>
                        </div>
                      </div>
                      <span className={`inline-block px-2 py-0.5 text-[10px] font-semibold border rounded flex-shrink-0 ${t.status === 'Pending' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                        }`}>
                        {t.status === 'Approved' ? 'Completed' : (t.status || 'Completed')}
                      </span>
                    </div>

                    <div className="bg-slate-950/30 rounded-lg p-2.5 grid grid-cols-2 gap-y-2 gap-x-2 text-xs mb-1">
                      <div>
                        <span className="text-slate-500 block mb-0.5">From</span>
                        <span className="font-medium text-slate-300 block truncate">{t.fromStation}</span>
                        <span className="text-[10px] text-slate-400 block truncate">{t.fromDepartment} • {t.previousEmployee || 'Unassigned'}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block mb-0.5">To</span>
                        <span className="font-medium text-slate-300 block truncate">{t.toStation}</span>
                        <span className="text-[10px] text-emerald-400/90 block truncate">{t.toDepartment} • {t.newEmployee || 'Unassigned'}</span>
                      </div>
                      <div className="col-span-2">
                        <span className="text-slate-500 block mb-0.5">Reason</span>
                        <span className="font-medium text-slate-300 break-words block">{t.reason}</span>
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-800 bg-slate-950/60 px-3 py-3 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold uppercase tracking-wider text-amber-400">Transfer Trail</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
                          {trail.length} {trail.length === 1 ? 'transfer' : 'transfers'}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {trail.map((entry: Transfer, idx: number) => {
                          const isLatest = idx === 0;
                          return (
                            <div
                              key={entry.id ?? idx}
                              className={`rounded-md border p-2.5 space-y-1.5 text-xs ${isLatest
                                ? 'bg-slate-900/90 border-emerald-900/50'
                                : 'bg-slate-900/60 border-slate-800/80'
                                }`}
                            >
                              <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-800/70">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[11px] font-bold text-amber-400">#{trail.length - idx}</span>
                                  {isLatest && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[9px] font-semibold uppercase">
                                      Latest
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  {new Date(entry.transferDate).toLocaleDateString()}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-300">
                                <span className="text-slate-500">From:</span> {entry.fromStation || 'N/A'} ({entry.fromDepartment || 'N/A'})
                              </div>
                              <div className="text-[11px] text-white">
                                <span className="text-emerald-400">To:</span> {entry.toStation || 'N/A'} ({entry.toDepartment || 'N/A'})
                              </div>
                              <div className="text-[11px] text-slate-300 break-words">
                                <span className="text-slate-500">Reason:</span> {entry.reason || '—'}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                By: {entry.transferredBy || 'System'}{entry.transferredByUsername ? ` (@${entry.transferredByUsername})` : ''}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="border-t border-slate-800 px-3 py-2.5 flex items-center justify-between gap-2 bg-slate-900 mt-auto">
                    <div className="text-[10px] text-slate-400 truncate">
                      {t.transferredBy || 'System'}{t.transferredByUsername ? ` (@${t.transferredByUsername})` : ''} • {new Date(t.transferDate).toLocaleString()}
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandedTransferId(isExpanded ? null : t.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-400 hover:text-amber-300 flex-shrink-0"
                    >
                      {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      <span>Trail ({trail.length})</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => openTransferWaybill(t)}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-amber-400 inline-flex items-center space-x-1 cursor-pointer"
                  >
                    <Printer className="w-3 h-3" />
                    <span>Waybill</span>
                  </button>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-800">
                  <th className="w-10 px-3 py-3 text-center text-xs font-semibold text-slate-400 uppercase tracking-wider"></th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Asset</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">From</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">To</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Reason</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Date</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">By</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-slate-400 uppercase tracking-wider">Waybill</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-14 text-center">
                      <LogoSpinner size="sm" label="Loading asset transfers..." />
                    </td>
                  </tr>
                ) : transfers.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-16 text-center text-slate-500">
                      No transfers found.
                    </td>
                  </tr>
                ) : (
                  transfers.map((t) => {
                    const isExpanded = expandedTransferId === t.id;
                    return (
                      <React.Fragment key={t.id}>
                        <tr
                          onClick={() => setExpandedTransferId(isExpanded ? null : t.id)}
                          className="border-t border-slate-800/60 hover:bg-slate-800/30 cursor-pointer transition-colors"
                        >
                          <td className="px-3 py-3 text-center">
                            <button
                              type="button"
                              aria-label={isExpanded ? 'Collapse transfer trail' : 'Expand transfer trail'}
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedTransferId(isExpanded ? null : t.id);
                              }}
                              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-amber-400 transition-colors"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-amber-400" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </button>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-mono text-xs text-amber-400 mb-0.5">{t.assetId}</div>
                            <div className="text-slate-200 text-sm font-medium truncate max-w-[200px]">{t.assetName}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-slate-200">{t.fromStation}</div>
                            <div className="text-xs text-slate-500">{t.fromRegion}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-slate-200">{t.toStation}</div>
                            <div className="text-xs text-slate-500">{t.toRegion}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-400 max-w-[200px] truncate">{t.reason}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${t.status === 'Pending' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              }`}>
                              {t.status === 'Approved' ? 'Completed' : (t.status || 'Completed')}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-400 whitespace-nowrap text-xs">
                            {new Date(t.transferDate).toLocaleDateString()}
                          </td>
                          <td className="px-4 py-3 text-slate-400 text-xs">{t.transferredBy || 'System'}</td>
                          <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => openTransferWaybill(t)}
                              title="Print Asset Handover Waybill"
                              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-md bg-amber-500/10 hover:bg-amber-500 text-amber-400 hover:text-slate-950 border border-amber-500/30 text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              <Printer className="w-3 h-3" />
                              <span>Waybill</span>
                            </button>
                          </td>
                        </tr>

                        {isExpanded && (() => {
                          const trail = Array.isArray(t.trail) && t.trail.length > 0 ? t.trail : [t];
                          return (
                            <tr className="bg-slate-950/60 border-t border-slate-800/40">
                              <td colSpan={9} className="px-6 py-4">
                                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4 space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800 text-xs">
                                    <div className="flex items-center space-x-2">
                                      <span className="font-semibold uppercase tracking-wider text-amber-400">Transfer Trail</span>
                                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
                                        {trail.length} {trail.length === 1 ? 'transfer' : 'transfers'}
                                      </span>
                                      <span className="text-slate-600">•</span>
                                      <span className="text-slate-300">
                                        Latest by:{' '}
                                        <span className="font-semibold text-white">{t.transferredBy || 'System'}</span>
                                        {t.transferredByUsername && (
                                          <span className="ml-1 font-mono text-slate-400">(@{t.transferredByUsername})</span>
                                        )}
                                      </span>
                                    </div>
                                    <div className="text-slate-400 font-mono">
                                      Latest: {new Date(t.transferDate).toLocaleString()}
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                                    {trail.map((entry: Transfer, idx: number) => {
                                      const isLatest = idx === 0;
                                      return (
                                        <div
                                          key={entry.id ?? idx}
                                          className={`rounded-md border p-3 flex flex-col justify-between space-y-2 ${isLatest
                                            ? 'bg-slate-950/70 border-emerald-900/50'
                                            : 'bg-slate-950/60 border-slate-800/80'
                                            }`}
                                        >
                                          <div className="space-y-2">
                                            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800/70">
                                              <div className="flex items-center gap-1.5">
                                                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                                                  #{trail.length - idx}
                                                </span>
                                                {isLatest && (
                                                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[9px] font-semibold uppercase">
                                                    Latest
                                                  </span>
                                                )}
                                              </div>
                                              <span className="text-[10px] text-slate-400 font-mono">
                                                {new Date(entry.transferDate).toLocaleDateString()}
                                              </span>
                                            </div>

                                            <div className="space-y-1">
                                              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">From</p>
                                              <p className="text-slate-200 font-semibold truncate" title={entry.fromStation || 'N/A'}>
                                                {entry.fromStation || 'N/A'}
                                              </p>
                                              <p className="text-[11px] text-slate-400 truncate">
                                                {entry.fromRegion || 'N/A'} • {entry.fromDepartment || 'N/A'}
                                              </p>
                                              <p className="text-[11px] text-slate-400 truncate">
                                                Custodian: <span className="text-slate-200">{entry.previousEmployee || 'Unassigned'}</span>
                                              </p>
                                            </div>

                                            <div className="space-y-1 pt-1.5 border-t border-slate-800/60">
                                              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">To</p>
                                              <p className="text-white font-semibold truncate" title={entry.toStation || 'N/A'}>
                                                {entry.toStation || 'N/A'}
                                              </p>
                                              <p className="text-[11px] text-slate-400 truncate">
                                                {entry.toRegion || 'N/A'} • {entry.toDepartment || 'N/A'}
                                              </p>
                                              <p className="text-[11px] text-slate-400 truncate">
                                                Custodian: <span className="text-emerald-300 font-medium">{entry.newEmployee || 'Unassigned'}</span>
                                              </p>
                                            </div>

                                            <div className="pt-1.5 border-t border-slate-800/60">
                                              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Reason</p>
                                              <p className="text-slate-200 text-[11px] leading-relaxed break-words">
                                                {entry.reason || '—'}
                                              </p>
                                            </div>
                                          </div>

                                          <div className="pt-1.5 border-t border-slate-800/60 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                                            <span className="truncate">
                                              By: <span className="text-slate-300">{entry.transferredBy || 'System'}</span>
                                              {entry.transferredByUsername ? ` (@${entry.transferredByUsername})` : ''}
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() => openTransferWaybill(entry)}
                                              className="inline-flex items-center space-x-1 text-amber-400 hover:text-amber-300 font-semibold shrink-0 cursor-pointer"
                                            >
                                              <Printer className="w-3 h-3" />
                                              <span>Waybill</span>
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          );
                        })()}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>

        {/* Pagination */}
        <TablePagination
          page={page}
          limit={limit}
          total={totalCount}
          itemLabel="transfers"
          onPageChange={setPage}
          onLimitChange={(newLimit) => {
            setLimit(newLimit);
            setPage(1);
          }}
        />
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
          <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-lg mx-4 shadow-2xl">
            <div className="flex items-center justify-between p-5 border-b border-slate-800">
              <h2 className="text-lg font-bold text-white">New Asset Transfer</h2>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {error && (
                <div className="flex items-start space-x-2 p-3 bg-red-950/40 border border-red-900/50 text-red-200 rounded-lg text-sm">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-400" />
                  <span>{error}</span>
                </div>
              )}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Asset ID *</label>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!form.assetId.trim()) return;
                      try {
                        const a = await api.getAsset(form.assetId.trim());
                        setForm((prev: any) => ({
                          ...prev,
                          toRegionId: a.regionId ? String(a.regionId) : prev.toRegionId,
                          toStationId: a.stationId ? String(a.stationId) : prev.toStationId,
                          toDepartmentId: a.departmentId ? String(a.departmentId) : prev.toDepartmentId,
                        }));
                        setError('');
                      } catch {
                        setError(`Asset "${form.assetId.trim()}" not found.`);
                      }
                    }}
                    className="text-[11px] font-semibold text-amber-400 hover:text-amber-300"
                  >
                    Pre-fill current office &amp; dept
                  </button>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={form.assetId}
                    onChange={async (e) => {
                      const val = e.target.value;
                      updateForm('assetId', val);
                      if (val.trim().length >= 2) {
                        try {
                          const res = await api.getAssets({ search: val.trim(), limit: 8 });
                          setAssetSuggestions(res.data || []);
                          setShowSuggestions(true);
                        } catch {
                          setAssetSuggestions([]);
                        }
                      } else {
                        setAssetSuggestions([]);
                        setShowSuggestions(false);
                      }
                    }}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                    className={inputClass}
                    placeholder="Search by Asset ID, name, or serial number..."
                  />
                  {showSuggestions && assetSuggestions.length > 0 && (
                    <div className="absolute z-30 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950 shadow-xl divide-y divide-slate-800/70">
                      {assetSuggestions.map((a: any) => (
                        <button
                          key={a.assetId}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setForm((prev) => ({
                              ...prev,
                              assetId: a.assetId,
                              toRegionId: a.regionId ? String(a.regionId) : prev.toRegionId,
                              toStationId: a.stationId ? String(a.stationId) : prev.toStationId,
                              toDepartmentId: a.departmentId ? String(a.departmentId) : prev.toDepartmentId,
                            }));
                            setShowSuggestions(false);
                            setError('');
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-slate-800/80 transition-colors"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono font-bold text-amber-400">{a.assetId}</span>
                            <span className="text-slate-400">{a.stationName}</span>
                          </div>
                          <div className="text-xs text-slate-200 truncate">{a.name}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  You can transfer to another station/department or keep the same office &amp; department to reassign custodian.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Destination Region *</label>
                  <Select
                    value={form.toRegionId}
                    onValueChange={(val) =>
                      setForm((prev) => ({ ...prev, toRegionId: val, toStationId: '', newEmployeeId: '' }))
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select region" />
                    </SelectTrigger>
                    <SelectContent>
                      {lookups.regions?.map((r: any) => (
                        <SelectItem key={r.id} value={String(r.id)}>{r.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className={labelClass}>Destination Station *</label>
                  <Select
                    value={form.toStationId}
                    onValueChange={(val) =>
                      setForm((prev) => ({ ...prev, toStationId: val, newEmployeeId: '' }))
                    }
                    disabled={!form.toRegionId}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select station" />
                    </SelectTrigger>
                    <SelectContent>
                      {filteredStations.map((s: any) => (
                        <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Destination Dept *</label>
                  <Select
                    value={form.toDepartmentId}
                    onValueChange={(val) => updateForm('toDepartmentId', val)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select dept" />
                    </SelectTrigger>
                    <SelectContent>
                      {lookups.departments?.map((d: any) => (
                        <SelectItem key={d.id} value={String(d.id)}>{d.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider">New Employee</label>
                    <button
                      type="button"
                      onClick={openAddEmployeeModal}
                      className="flex items-center space-x-1 px-2 py-0.5 bg-amber-500/10 hover:bg-amber-500 text-amber-400 hover:text-slate-950 border border-amber-500/30 hover:border-transparent rounded text-[11px] font-semibold transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Employee</span>
                    </button>
                  </div>
                  <Select
                    value={form.newEmployeeId || 'unassigned'}
                    onValueChange={(val) => updateForm('newEmployeeId', val === 'unassigned' ? '' : val)}
                    disabled={!form.toStationId}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Unassigned" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unassigned">Unassigned</SelectItem>
                      {filteredEmployees.map((e: any) => (
                        <SelectItem key={e.id} value={String(e.id)}>{e.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <label className={labelClass}>Reason *</label>
                <textarea
                  rows={3}
                  required
                  value={form.reason}
                  onChange={(e) => updateForm('reason', e.target.value)}
                  className={inputClass}
                  placeholder="Reason for transfer..."
                />
              </div>
              <div className="flex items-center justify-end space-x-3 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 border border-slate-700 text-slate-300 hover:bg-slate-800 rounded-lg text-sm font-medium">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-sm flex items-center space-x-2 disabled:opacity-60">
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowLeftRight className="w-4 h-4" />}
                  <span>{submitting ? 'Submitting...' : 'Record Transfer'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Bulk Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
          <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-lg mx-4 shadow-2xl">
            <div className="flex items-center justify-between p-5 border-b border-slate-800">
              <h2 className="text-lg font-bold text-white">Bulk Asset Transfer</h2>
              <button onClick={() => setShowBulkModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleBulkSubmit} className="p-5 space-y-4">
              {error && (
                <div className="flex items-start space-x-2 p-3 bg-red-950/40 border border-red-900/50 text-red-200 rounded-lg text-sm">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-400" />
                  <span>{error}</span>
                </div>
              )}
              <div>
                <label className={labelClass}>Asset IDs (Comma Separated) *</label>
                <textarea
                  rows={2}
                  required
                  value={bulkAssetIds}
                  onChange={(e) => setBulkAssetIds(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. DVLA/HQ/IT/LAP/001/26, DVLA/GAR-37/IT/DES/001/26"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Destination Region *</label>
                  <Select
                    value={form.toRegionId}
                    onValueChange={(val) =>
                      setForm((prev) => ({ ...prev, toRegionId: val, toStationId: '', newEmployeeId: '' }))
                    }
                  >
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select region" /></SelectTrigger>
                    <SelectContent>
                      {lookups.regions?.map((r: any) => (<SelectItem key={r.id} value={String(r.id)}>{r.name}</SelectItem>))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className={labelClass}>Destination Station *</label>
                  <Select
                    value={form.toStationId}
                    onValueChange={(val) =>
                      setForm((prev) => ({ ...prev, toStationId: val, newEmployeeId: '' }))
                    }
                    disabled={!form.toRegionId}
                  >
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select station" /></SelectTrigger>
                    <SelectContent>
                      {filteredStations.map((s: any) => (<SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Destination Dept *</label>
                  <Select value={form.toDepartmentId} onValueChange={(val) => updateForm('toDepartmentId', val)}>
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select dept" /></SelectTrigger>
                    <SelectContent>
                      {lookups.departments?.map((d: any) => (<SelectItem key={d.id} value={String(d.id)}>{d.name}</SelectItem>))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider">New Employee</label>
                    <button
                      type="button"
                      onClick={openAddEmployeeModal}
                      className="flex items-center space-x-1 px-2 py-0.5 bg-amber-500/10 hover:bg-amber-500 text-amber-400 hover:text-slate-950 border border-amber-500/30 hover:border-transparent rounded text-[11px] font-semibold transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Employee</span>
                    </button>
                  </div>
                  <Select
                    value={form.newEmployeeId || 'unassigned'}
                    onValueChange={(val) => updateForm('newEmployeeId', val === 'unassigned' ? '' : val)}
                    disabled={!form.toStationId}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Unassigned" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unassigned">Unassigned</SelectItem>
                      {filteredEmployees.map((e: any) => (
                        <SelectItem key={e.id} value={String(e.id)}>{e.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <label className={labelClass}>Reason *</label>
                <textarea
                  rows={3}
                  required
                  value={form.reason}
                  onChange={(e) => updateForm('reason', e.target.value)}
                  className={inputClass}
                  placeholder="Reason for bulk transfer..."
                />
              </div>
              <div className="flex items-center justify-end space-x-3 pt-2">
                <button type="button" onClick={() => setShowBulkModal(false)} className="px-4 py-2 border border-slate-700 text-slate-300 hover:bg-slate-800 rounded-lg text-sm font-medium">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-sm flex items-center space-x-2 disabled:opacity-60">
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowLeftRight className="w-4 h-4" />}
                  <span>{submitting ? 'Submitting...' : 'Bulk Transfer'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Employee Modal */}
      {showEmployeeModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between p-5 border-b border-slate-800">
              <h2 className="text-base font-bold text-white">Add New Employee</h2>
              <button onClick={() => setShowEmployeeModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateEmployeeSubmit} className="p-5 space-y-4">
              {empError && (
                <div className="flex items-start space-x-2 p-3 bg-red-950/40 border border-red-900/50 text-red-200 rounded-lg text-xs">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-400" />
                  <span>{empError}</span>
                </div>
              )}
              <div>
                <label className={labelClass}>Staff / Employee ID *</label>
                <input
                  type="text"
                  required
                  value={empForm.employeeId}
                  onChange={(e) => setEmpForm((p) => ({ ...p, employeeId: e.target.value }))}
                  className={inputClass}
                  placeholder="e.g. EMP-GAR-010"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Full Name *</label>
                  <input
                    type="text"
                    required
                    value={empForm.name}
                    onChange={(e) => setEmpForm((p) => ({ ...p, name: e.target.value }))}
                    className={inputClass}
                    placeholder="e.g. Kwame Mensah"
                  />
                </div>
                <div>
                  <label className={labelClass}>Position / Role *</label>
                  <Select
                    value={empForm.position}
                    onValueChange={(val) => setEmpForm((p) => ({ ...p, position: val }))}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select position" />
                    </SelectTrigger>
                    <SelectContent>
                      {positionOptions.map((pos) => (
                        <SelectItem key={pos} value={pos}>{pos}</SelectItem>
                      ))}
                      <SelectItem value="__other__">Other (Specify)...</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {empForm.position === '__other__' && (
                <div>
                  <label className={labelClass}>Custom Position / Role *</label>
                  <input
                    type="text"
                    required
                    value={empCustomPosition}
                    onChange={(e) => setEmpCustomPosition(e.target.value)}
                    className={inputClass}
                    placeholder="Enter position title"
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Region *</label>
                  <Select
                    value={empForm.regionId}
                    onValueChange={(val) => {
                      setEmpForm((p) => ({ ...p, regionId: val, stationId: '' }));
                      setEmpStations((lookups.stations || []).filter((s: any) => s.regionId === parseInt(val)));
                    }}
                  >
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select region" /></SelectTrigger>
                    <SelectContent>
                      {lookups.regions?.map((r: any) => (
                        <SelectItem key={r.id} value={String(r.id)}>{r.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className={labelClass}>Station *</label>
                  <Select
                    value={empForm.stationId}
                    onValueChange={(val) => setEmpForm((p) => ({ ...p, stationId: val }))}
                    disabled={!empForm.regionId}
                  >
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select station" /></SelectTrigger>
                    <SelectContent>
                      {empStations.map((s: any) => (
                        <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <label className={labelClass}>Department *</label>
                <Select
                  value={empForm.departmentId}
                  onValueChange={(val) => setEmpForm((p) => ({ ...p, departmentId: val }))}
                >
                  <SelectTrigger className="w-full"><SelectValue placeholder="Select department" /></SelectTrigger>
                  <SelectContent>
                    {lookups.departments?.map((d: any) => (
                      <SelectItem key={d.id} value={String(d.id)}>{d.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-end space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEmployeeModal(false)}
                  className="px-4 py-2 border border-slate-700 text-slate-300 hover:bg-slate-800 rounded-lg text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={empSubmitting}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-sm flex items-center space-x-2 disabled:opacity-60"
                >
                  {empSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  <span>{empSubmitting ? 'Saving...' : 'Save Employee'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Transfer Waybill Modal */}
      <WaybillModal open={Boolean(waybillData)} data={waybillData} onClose={() => setWaybillData(null)} />

    </div>
  );
}
