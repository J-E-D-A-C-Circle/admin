'use client';

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Building2,
  MapPin,
  Layers,
  Tag,
  Plus,
  Search,
  RefreshCw,
  Pencil,
  Trash2,
  X,
  Loader2,
} from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LogoSpinner } from '@/components/ui/logo-spinner';
import { useToast } from '@/components/ui/toast';
import ConfirmModal from '@/components/ui/confirm-modal';
import { formatGHS } from '@/lib/ems-constants';

type CmsTab = 'offices' | 'regions' | 'departments' | 'purposes';

interface CmsOffice {
  id: number;
  name: string;
  code: string;
  location: string;
  regionId: number;
  regionName: string;
  regionCode: string;
  departmentCount: number;
  lettersThisMonth: number;
  costThisMonth: number;
  lastDispatchDate: string | null;
  returnStatus: string;
  compliance: 'Green' | 'Yellow' | 'Red';
}

interface CmsRegion {
  id: number;
  name: string;
  code: string;
  officeCount: number;
}

interface CmsDepartment {
  id: number;
  stationId: number;
  stationName: string;
  stationCode: string;
  regionName: string;
  name: string;
  code: string;
}

interface CmsPurpose {
  id: number;
  name: string;
  description: string;
}

interface CmsViewProps {
  onDataChanged?: () => void;
}

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('ems_token') || localStorage.getItem('dams_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function formatShortDate(d?: string | null) {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function CmsView({ onDataChanged }: CmsViewProps) {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<CmsTab>('offices');
  const [loading, setLoading] = useState(true);
  const [canManage, setCanManage] = useState(true);

  const [offices, setOffices] = useState<CmsOffice[]>([]);
  const [regions, setRegions] = useState<CmsRegion[]>([]);
  const [departments, setDepartments] = useState<CmsDepartment[]>([]);
  const [purposes, setPurposes] = useState<CmsPurpose[]>([]);

  // Search & filters
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('ALL');
  const [complianceFilter, setComplianceFilter] = useState('ALL');
  const [deptStationFilter, setDeptStationFilter] = useState('ALL');

  // Create/Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalEntity, setModalEntity] = useState<'office' | 'region' | 'department' | 'purpose'>('office');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  // Unified form fields
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formRegionId, setFormRegionId] = useState('');
  const [formStationId, setFormStationId] = useState('');
  const [formDescription, setFormDescription] = useState('');

  // Delete confirm modal
  const [deleteTarget, setDeleteTarget] = useState<{
    entity: 'office' | 'region' | 'department' | 'purpose';
    id: number;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCms = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/ems/cms', { headers: authHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to load CMS data');
      setOffices(data.offices || []);
      setRegions(data.regions || []);
      setDepartments(data.departments || []);
      setPurposes(data.purposes || []);
      setCanManage(!!data.canManage);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load CMS directory', 'CMS Load Error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadCms();
  }, [loadCms]);

  // Open Create modal for any entity
  const openCreate = (entity: 'office' | 'region' | 'department' | 'purpose') => {
    setModalEntity(entity);
    setEditingId(null);
    setFormName('');
    setFormCode('');
    setFormLocation('');
    setFormRegionId(regions[0]?.id ? String(regions[0].id) : '');
    setFormStationId(offices[0]?.id ? String(offices[0].id) : '');
    setFormDescription('');
    setModalOpen(true);
  };

  // Open Edit modal
  const openEditOffice = (o: CmsOffice) => {
    setModalEntity('office');
    setEditingId(o.id);
    setFormName(o.name);
    setFormCode(o.code);
    setFormLocation(o.location || '');
    setFormRegionId(String(o.regionId));
    setModalOpen(true);
  };

  const openEditRegion = (r: CmsRegion) => {
    setModalEntity('region');
    setEditingId(r.id);
    setFormName(r.name);
    setFormCode(r.code);
    setModalOpen(true);
  };

  const openEditDepartment = (d: CmsDepartment) => {
    setModalEntity('department');
    setEditingId(d.id);
    setFormName(d.name);
    setFormCode(d.code || '');
    setFormStationId(String(d.stationId));
    setModalOpen(true);
  };

  const openEditPurpose = (p: CmsPurpose) => {
    setModalEntity('purpose');
    setEditingId(p.id);
    setFormName(p.name);
    setFormDescription(p.description || '');
    setModalOpen(true);
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modalEntity === 'office' && !formRegionId) {
      toast.warning('Please select a region for this office.', 'Region Required');
      return;
    }
    if (modalEntity === 'department' && !formStationId) {
      toast.warning('Please select an office for this department.', 'Office Required');
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, any> = {
        entity: modalEntity,
        ...(editingId ? { id: editingId } : {}),
        name: formName.trim(),
      };

      if (modalEntity === 'office') {
        payload.location = formLocation.trim();
        payload.regionId = Number(formRegionId);
      } else if (modalEntity === 'department') {
        payload.code = formCode.trim().toUpperCase();
        payload.stationId = Number(formStationId);
      } else if (modalEntity === 'purpose') {
        payload.description = formDescription.trim();
      }

      const res = await fetch('/api/ems/cms', {
        method: editingId ? 'PUT' : 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Save failed');

      toast.success(data.message || 'Saved successfully.', editingId ? 'CMS Updated' : 'CMS Created');
      setModalOpen(false);
      await loadCms();
      onDataChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Could not save CMS entry.', 'Save Failed');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/ems/cms?entity=${encodeURIComponent(deleteTarget.entity)}&id=${deleteTarget.id}`,
        { method: 'DELETE', headers: authHeaders() }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Delete failed');

      toast.success(data.message || 'Entry deleted.', 'Removed');
      setDeleteTarget(null);
      await loadCms();
      onDataChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Could not delete entry.', 'Delete Failed');
    } finally {
      setDeleting(false);
    }
  };

  // Filtered rows
  const filteredOffices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return offices.filter((o) => {
      if (regionFilter !== 'ALL' && String(o.regionId) !== regionFilter) return false;
      if (complianceFilter !== 'ALL' && o.compliance !== complianceFilter) return false;
      if (!q) return true;
      return (
        o.name.toLowerCase().includes(q) ||
        o.regionName.toLowerCase().includes(q) ||
        (o.location && o.location.toLowerCase().includes(q))
      );
    });
  }, [offices, search, regionFilter, complianceFilter]);

  const filteredRegions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return regions;
    return regions.filter((r) => r.name.toLowerCase().includes(q));
  }, [regions, search]);

  const filteredDepartments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return departments.filter((d) => {
      if (deptStationFilter !== 'ALL' && String(d.stationId) !== deptStationFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        (d.code && d.code.toLowerCase().includes(q)) ||
        d.stationName.toLowerCase().includes(q) ||
        d.regionName.toLowerCase().includes(q)
      );
    });
  }, [departments, search, deptStationFilter]);

  const filteredPurposes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return purposes;
    return purposes.filter(
      (p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
    );
  }, [purposes, search]);

  const tabs: Array<{ id: CmsTab; label: string; icon: typeof Building2; count?: number }> = [
    { id: 'offices', label: 'Offices & Stations', icon: Building2, count: offices.length },
    { id: 'regions', label: 'Regions', icon: MapPin, count: regions.length },
    { id: 'departments', label: 'Departments', icon: Layers, count: departments.length },
    { id: 'purposes', label: 'Document Purposes', icon: Tag, count: purposes.length },
  ];

  const primaryCtaConfig: Record<
    CmsTab,
    { label: string; entity: 'office' | 'region' | 'department' | 'purpose' }
  > = {
    offices: { label: 'Add New Office', entity: 'office' },
    regions: { label: 'Add New Region', entity: 'region' },
    departments: { label: 'Add New Department', entity: 'department' },
    purposes: { label: 'Add New Purpose', entity: 'purpose' },
  };

  return (
    <div className="space-y-5">
      {/* Top CMS Navigation Tabs + Action Toolbar */}
      <div className="p-5 bg-white fintech-card space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Segmented Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setSearch('');
                  }}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-zinc-950 text-white shadow-[0_8px_20px_-8px_rgba(9,9,11,0.45)]'
                      : 'bg-zinc-100/80 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                        isActive ? 'bg-white/20 text-white' : 'bg-white text-zinc-700'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={loadCms}
              title="Refresh CMS"
              className="w-9 h-9 rounded-full border border-zinc-200/80 bg-white hover:bg-zinc-50 text-zinc-500 hover:text-zinc-950 flex items-center justify-center transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            {canManage && (
              <button
                type="button"
                onClick={() => openCreate(primaryCtaConfig[activeTab].entity)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-[0_8px_20px_-8px_rgba(4,120,87,0.55)] transition cursor-pointer active:scale-[0.98]"
              >
                <Plus className="w-4 h-4 text-white" />
                <span>{primaryCtaConfig[activeTab].label}</span>
              </button>
            )}
          </div>
        </div>

        {/* Search & Context Filters Row */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-3 border-t border-zinc-100">
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeTab === 'offices'
                  ? 'Search office name, region, address...'
                  : activeTab === 'regions'
                  ? 'Search region name...'
                  : activeTab === 'departments'
                  ? 'Search department or office...'
                  : 'Search document purposes...'
              }
              className="w-full pl-10 pr-4 py-2 rounded-full bg-zinc-50/90 border border-zinc-200/80 text-xs font-medium text-zinc-950 placeholder-zinc-400 focus:bg-white focus:border-zinc-900 outline-none transition"
            />
          </div>

          {activeTab === 'offices' && (
            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
              <Select value={regionFilter} onValueChange={setRegionFilter}>
                <SelectTrigger className="w-full sm:w-[185px] h-9 text-xs font-medium rounded-full">
                  <SelectValue placeholder="All Regions" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Regions</SelectItem>
                  {regions.map((r) => (
                    <SelectItem key={r.id} value={String(r.id)}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={complianceFilter} onValueChange={setComplianceFilter}>
                <SelectTrigger className="w-full sm:w-[195px] h-9 text-xs font-medium rounded-full">
                  <SelectValue placeholder="All Compliance States" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Compliance States</SelectItem>
                  <SelectItem value="Green">Submitted</SelectItem>
                  <SelectItem value="Yellow">Pending Submission</SelectItem>
                  <SelectItem value="Red">Missing / Overdue</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {activeTab === 'departments' && (
            <Select value={deptStationFilter} onValueChange={setDeptStationFilter}>
              <SelectTrigger className="w-full sm:w-[220px] h-9 text-xs font-medium rounded-full">
                <SelectValue placeholder="All Offices" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Offices</SelectItem>
                {offices.map((o) => (
                  <SelectItem key={o.id} value={String(o.id)}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      {/* ── TAB 1: OFFICES & STATIONS TABLE ── */}
      {activeTab === 'offices' && (
        <div className="bg-white fintech-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-zinc-100 bg-zinc-50/70 text-zinc-400 font-semibold uppercase text-[10.5px] tracking-[0.06em]">
                  <th className="py-3.5 px-4">Office / Station</th>
                  <th className="py-3.5 px-4">Region</th>
                  <th className="py-3.5 px-4">Location / Address</th>
                  <th className="py-3.5 px-4 text-center">Depts</th>
                  <th className="py-3.5 px-4 text-right">Dispatches</th>
                  <th className="py-3.5 px-4 text-right">Spend (Mo)</th>
                  <th className="py-3.5 px-4">Last Dispatch</th>
                  <th className="py-3.5 px-4 text-center">Compliance</th>
                  {canManage && <th className="py-3.5 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100/90 text-zinc-800">
                {loading && offices.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 9 : 8} className="py-14 text-center">
                      <LogoSpinner size="sm" label="Loading offices directory..." />
                    </td>
                  </tr>
                ) : filteredOffices.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 9 : 8} className="py-14 text-center text-zinc-400 font-medium">
                      No offices match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredOffices.map((o) => (
                    <tr key={o.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-zinc-950 whitespace-nowrap">{o.name}</td>
                      <td className="py-3.5 px-4 text-zinc-500 whitespace-nowrap">{o.regionName}</td>
                      <td className="py-3.5 px-4 text-zinc-500 max-w-[200px] truncate" title={o.location || ''}>
                        {o.location || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-center font-semibold text-zinc-700 tabular-nums">
                        {o.departmentCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-zinc-800 tabular-nums">
                        {o.lettersThisMonth}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-zinc-950 tabular-nums whitespace-nowrap">
                        {formatGHS(o.costThisMonth)}
                      </td>
                      <td className="py-3.5 px-4 text-zinc-500 whitespace-nowrap tabular-nums">
                        {formatShortDate(o.lastDispatchDate)}
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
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
                          {o.compliance === 'Green' ? 'Submitted' : o.compliance === 'Yellow' ? 'Pending' : 'Missing'}
                        </span>
                      </td>
                      {canManage && (
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditOffice(o)}
                              title="Edit Office"
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 transition cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ entity: 'office', id: o.id, label: o.name })}
                              title="Remove Office"
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 2: REGIONS TABLE ── */}
      {activeTab === 'regions' && (
        <div className="bg-white fintech-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-zinc-100 bg-zinc-50/70 text-zinc-400 font-semibold uppercase text-[10.5px] tracking-[0.06em]">
                  <th className="py-3.5 px-4">Region Name</th>
                  <th className="py-3.5 px-4 text-right">Active Offices</th>
                  {canManage && <th className="py-3.5 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100/90 text-zinc-800">
                {loading && regions.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 3 : 2} className="py-14 text-center">
                      <LogoSpinner size="sm" label="Loading regions..." />
                    </td>
                  </tr>
                ) : filteredRegions.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 3 : 2} className="py-14 text-center text-zinc-400 font-medium">
                      No regions found.
                    </td>
                  </tr>
                ) : (
                  filteredRegions.map((r) => (
                    <tr key={r.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-zinc-950">{r.name}</td>
                      <td className="py-3.5 px-4 text-right font-semibold text-zinc-800 tabular-nums">
                        {r.officeCount}
                      </td>
                      {canManage && (
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditRegion(r)}
                              title="Edit Region"
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 transition cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ entity: 'region', id: r.id, label: r.name })}
                              title="Delete Region"
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 3: DEPARTMENTS TABLE ── */}
      {activeTab === 'departments' && (
        <div className="bg-white fintech-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-zinc-100 bg-zinc-50/70 text-zinc-400 font-semibold uppercase text-[10.5px] tracking-[0.06em]">
                  <th className="py-3.5 px-4">Department Name</th>
                  <th className="py-3.5 px-4">Code</th>
                  <th className="py-3.5 px-4">Office / Station</th>
                  <th className="py-3.5 px-4">Region</th>
                  {canManage && <th className="py-3.5 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100/90 text-zinc-800">
                {loading && departments.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 5 : 4} className="py-14 text-center">
                      <LogoSpinner size="sm" label="Loading departments..." />
                    </td>
                  </tr>
                ) : filteredDepartments.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 5 : 4} className="py-14 text-center text-zinc-400 font-medium">
                      No departments recorded yet. Click &quot;New Department&quot; to create one.
                    </td>
                  </tr>
                ) : (
                  filteredDepartments.map((d) => (
                    <tr key={d.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-zinc-950">{d.name}</td>
                      <td className="py-3.5 px-4">
                        {d.code ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-zinc-100 text-zinc-700 font-mono text-[10.5px] font-semibold">
                            {d.code}
                          </span>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-zinc-800">
                        {d.stationName}
                      </td>
                      <td className="py-3.5 px-4 text-zinc-500">{d.regionName}</td>
                      {canManage && (
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditDepartment(d)}
                              title="Edit Department"
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 transition cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ entity: 'department', id: d.id, label: d.name })}
                              title="Delete Department"
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 4: DOCUMENT PURPOSES TABLE ── */}
      {activeTab === 'purposes' && (
        <div className="bg-white fintech-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-zinc-100 bg-zinc-50/70 text-zinc-400 font-semibold uppercase text-[10.5px] tracking-[0.06em]">
                  <th className="py-3.5 px-4">Document Purpose / Category</th>
                  <th className="py-3.5 px-4">Description</th>
                  {canManage && <th className="py-3.5 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100/90 text-zinc-800">
                {loading && purposes.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 3 : 2} className="py-14 text-center">
                      <LogoSpinner size="sm" label="Loading document purposes..." />
                    </td>
                  </tr>
                ) : filteredPurposes.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 3 : 2} className="py-14 text-center text-zinc-400 font-medium">
                      No document purposes found.
                    </td>
                  </tr>
                ) : (
                  filteredPurposes.map((p) => (
                    <tr key={p.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-zinc-950 whitespace-nowrap">{p.name}</td>
                      <td className="py-3.5 px-4 text-zinc-500">{p.description || '—'}</td>
                      {canManage && (
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditPurpose(p)}
                              title="Edit Purpose"
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 transition cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ entity: 'purpose', id: p.id, label: p.name })}
                              title="Delete Purpose"
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── CREATE / EDIT MODAL ── */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-md">
          <form
            onSubmit={handleModalSubmit}
            className="ems-modal-shell w-full max-w-md bg-white rounded-[28px] shadow-2xl border border-zinc-200/80 overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
              <h3 className="text-[15px] font-bold text-zinc-950 tracking-[-0.015em]">
                {editingId ? 'Edit' : 'Create'}{' '}
                {modalEntity === 'office'
                  ? 'Office / Station'
                  : modalEntity === 'region'
                  ? 'Region'
                  : modalEntity === 'department'
                  ? 'Department'
                  : 'Document Purpose'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-950 hover:bg-zinc-100 transition cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {modalEntity === 'office' && (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Region *</label>
                    <Select value={formRegionId || undefined} onValueChange={setFormRegionId}>
                      <SelectTrigger className="h-10 text-xs">
                        <SelectValue placeholder="Select region" />
                      </SelectTrigger>
                      <SelectContent>
                        {regions.map((r) => (
                          <SelectItem key={r.id} value={String(r.id)}>
                            {r.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Office Name *</label>
                    <input
                      required
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="e.g. Koforidua Office"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs font-medium text-zinc-950 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Address / Location</label>
                    <input
                      value={formLocation}
                      onChange={(e) => setFormLocation(e.target.value)}
                      placeholder="e.g. Koforidua Central, Eastern Region"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs font-medium text-zinc-950 outline-none"
                    />
                  </div>
                </>
              )}

              {modalEntity === 'region' && (
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Region Name *</label>
                  <input
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Greater Accra"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs font-medium text-zinc-950 outline-none"
                  />
                </div>
              )}

              {modalEntity === 'department' && (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Office / Station *</label>
                    <Select value={formStationId || undefined} onValueChange={setFormStationId}>
                      <SelectTrigger className="h-10 text-xs">
                        <SelectValue placeholder="Select office" />
                      </SelectTrigger>
                      <SelectContent>
                        {offices.map((o) => (
                          <SelectItem key={o.id} value={String(o.id)}>
                            {o.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Department Name *</label>
                      <input
                        required
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        placeholder="e.g. Licensing & Records"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs font-medium text-zinc-950 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Code</label>
                      <input
                        value={formCode}
                        onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                        placeholder="LIC"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs font-mono font-semibold text-zinc-950 uppercase outline-none"
                      />
                    </div>
                  </div>
                </>
              )}

              {modalEntity === 'purpose' && (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Purpose / Category Name *</label>
                    <input
                      required
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="e.g. Ministerial Directive"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs font-medium text-zinc-950 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Description</label>
                    <textarea
                      rows={3}
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      placeholder="Brief description of when this document classification is used..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs font-medium text-zinc-950 outline-none"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="px-6 py-4 border-t border-zinc-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-full text-xs font-semibold text-zinc-600 hover:bg-zinc-100 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-zinc-950 hover:bg-emerald-700 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={!!deleteTarget}
        title={`Remove ${deleteTarget?.entity === 'office' ? 'Office' : deleteTarget?.entity === 'region' ? 'Region' : deleteTarget?.entity === 'department' ? 'Department' : 'Document Purpose'}`}
        message={`Are you sure you want to remove "${deleteTarget?.label}" from the CMS?`}
        confirmLabel="Remove"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
