'use client';

import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Search,
  Plus,
  Wrench,
  TrendingUp,
  X,
  Edit3,
  Trash2,
} from 'lucide-react';
import { useFleet } from '@/context/FleetContext';
import type { MaintenanceLog, MaintenanceStatus } from '@/types/fleet';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ConfirmModal } from '@/components/ui/confirm-modal';
import { Pagination } from '@/components/ui/pagination';
import { LogoSpinner } from '@/components/ui/logo-spinner';
import { useToast } from '@/components/ui/toast';
import { todayISO } from '@/lib/dates';
import { canOperateFleet } from '@/lib/rbac';

const PRESET_PARTS = [
  'Cabin AC Filter',
  'AC Compressor Belt',
  'Engine Oil',
  'Oil Filter',
  'Brakes',
  'Tires',
  'Battery',
  'Air Filter',
];

function dedupeParts(selected: string[], customText: string): string[] {
  const combined = [...selected];
  if (customText.trim()) {
    customText.split(',').forEach((p) => {
      const cleaned = p.trim();
      if (cleaned) combined.push(cleaned);
    });
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of combined) {
    const k = p.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      out.push(p);
    }
  }
  return out;
}

function MaintenancePageContent() {
  const toast = useToast();
  const searchParams = useSearchParams();
  const vParam = searchParams.get('vId');

  const {
    currentUser,
    vehicles,
    maintenanceLogs,
    cmsData,
    getVehicleCurrentOdometer,
    addMaintenance,
    updateMaintenance,
    resolveMaintenance,
    deleteMaintenance,
  } = useFleet();

  const canWrite = canOperateFleet(currentUser?.role);
  const today = todayISO();

  // Search, Filters & Pagination
  const [maintenanceSearch, setMaintenanceSearch] = useState('');
  const [maintenanceStatusFilter, setMaintenanceStatusFilter] = useState<string>('All');
  const [vehicleFilter, setVehicleFilter] = useState<string>('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<MaintenanceLog | null>(null);
  const [completingLog, setCompletingLog] = useState<MaintenanceLog | null>(null);
  const [deletingLog, setDeletingLog] = useState<MaintenanceLog | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const buildEmptyForm = (preVehicleId?: string) => {
    const vId = preVehicleId || vehicles[0]?.id || '';
    return {
      vehicleId: vId,
      serviceDate: today,
      serviceType: cmsData.serviceTypes[0] || 'Air Condition Service',
      cost: 0,
      odometerReading: vId ? getVehicleCurrentOdometer(vId) : 0,
      vendorName: '',
      invoiceRef: '',
      notes: '',
      otherWorkDone: '',
      status: 'Completed' as MaintenanceStatus,
      customParts: '',
      selectedParts: [] as string[],
    };
  };

  const [maintenanceForm, setMaintenanceForm] = useState(() => buildEmptyForm());
  const [resolveForm, setResolveForm] = useState({
    serviceDate: today,
    cost: 0,
    odometerReading: 0,
    vendorName: '',
    invoiceRef: '',
    customParts: '',
    selectedParts: [] as string[],
    otherWorkDone: '',
  });

  // Sync default vehicleId once vehicles load, or honor ?vId= query param
  useEffect(() => {
    if (vParam && vehicles.some((v) => v.id === vParam)) {
      setVehicleFilter(vParam);
      setMaintenanceForm((prev) => ({
        ...prev,
        vehicleId: vParam,
        odometerReading: getVehicleCurrentOdometer(vParam),
      }));
    } else if (!maintenanceForm.vehicleId && vehicles.length > 0) {
      setMaintenanceForm((prev) => ({
        ...prev,
        vehicleId: vehicles[0].id,
        odometerReading: getVehicleCurrentOdometer(vehicles[0].id),
      }));
    }
  }, [vParam, vehicles, getVehicleCurrentOdometer, maintenanceForm.vehicleId]);

  // Part replacement counts
  const partReplacementCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    maintenanceLogs
      .filter((log) => log.status === 'Completed')
      .forEach((log) => {
        log.partsReplaced.forEach((part) => {
          const cleanPart = part.trim();
          if (cleanPart) counts[cleanPart] = (counts[cleanPart] || 0) + 1;
        });
      });
    return Object.entries(counts)
      .map(([partName, count]) => ({ partName, count }))
      .sort((a, b) => b.count - a.count);
  }, [maintenanceLogs]);

  // Save (Create or Edit)
  const handleSaveMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!maintenanceForm.vehicleId) {
      toast.warning('Please select a fleet vehicle.', 'Vehicle Required');
      return;
    }

    const partsReplaced = dedupeParts(
      maintenanceForm.selectedParts,
      maintenanceForm.customParts
    );

    setSubmitting(true);
    try {
      const payload = {
        vehicleId: maintenanceForm.vehicleId,
        serviceDate: maintenanceForm.serviceDate,
        serviceType: maintenanceForm.serviceType,
        cost: Math.max(0, Number(maintenanceForm.cost) || 0),
        odometerReading:
          Number(maintenanceForm.odometerReading) > 0
            ? Math.round(Number(maintenanceForm.odometerReading))
            : undefined,
        vendorName: maintenanceForm.vendorName.trim() || undefined,
        invoiceRef: maintenanceForm.invoiceRef.trim() || undefined,
        notes: maintenanceForm.notes,
        otherWorkDone: maintenanceForm.otherWorkDone.trim() || undefined,
        status: maintenanceForm.status,
        partsReplaced,
      };

      if (editingLog) {
        await updateMaintenance({ ...editingLog, ...payload });
        toast.success(`Updated maintenance record "${payload.serviceType}".`, 'Maintenance Updated');
      } else {
        await addMaintenance(payload);
        toast.success(`Maintenance record "${payload.serviceType}" saved.`, 'Maintenance Logged');
      }

      setIsFormModalOpen(false);
      setEditingLog(null);
      setMaintenanceForm(buildEmptyForm());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save maintenance.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (log: MaintenanceLog) => {
    const presetSet = new Set(PRESET_PARTS.map((p) => p.toLowerCase()));
    const selected = log.partsReplaced.filter((p) => presetSet.has(p.toLowerCase()));
    const custom = log.partsReplaced.filter((p) => !presetSet.has(p.toLowerCase()));

    setEditingLog(log);
    setMaintenanceForm({
      vehicleId: log.vehicleId,
      serviceDate: log.serviceDate,
      serviceType: log.serviceType,
      cost: log.cost,
      odometerReading: log.odometerReading || getVehicleCurrentOdometer(log.vehicleId),
      vendorName: log.vendorName || '',
      invoiceRef: log.invoiceRef || '',
      notes: log.notes || '',
      otherWorkDone: log.otherWorkDone || '',
      status: log.status,
      selectedParts: selected,
      customParts: custom.join(', '),
    });
    setIsFormModalOpen(true);
  };

  const openResolveModal = (log: MaintenanceLog) => {
    const presetSet = new Set(PRESET_PARTS.map((p) => p.toLowerCase()));
    const selected = log.partsReplaced.filter((p) => presetSet.has(p.toLowerCase()));
    const custom = log.partsReplaced.filter((p) => !presetSet.has(p.toLowerCase()));

    setCompletingLog(log);
    setResolveForm({
      serviceDate: today,
      cost: log.cost,
      odometerReading: log.odometerReading || getVehicleCurrentOdometer(log.vehicleId),
      vendorName: log.vendorName || '',
      invoiceRef: log.invoiceRef || '',
      selectedParts: selected,
      customParts: custom.join(', '),
      otherWorkDone: log.otherWorkDone || '',
    });
  };

  const handleConfirmResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingLog) return;
    setSubmitting(true);
    try {
      const partsReplaced = dedupeParts(resolveForm.selectedParts, resolveForm.customParts);
      await resolveMaintenance(completingLog.id, {
        serviceDate: resolveForm.serviceDate,
        cost: Math.max(0, Number(resolveForm.cost) || 0),
        odometerReading:
          Number(resolveForm.odometerReading) > 0
            ? Math.round(Number(resolveForm.odometerReading))
            : undefined,
        vendorName: resolveForm.vendorName.trim() || undefined,
        invoiceRef: resolveForm.invoiceRef.trim() || undefined,
        partsReplaced,
        otherWorkDone: resolveForm.otherWorkDone.trim() || undefined,
      });
      toast.success(
        `Service "${completingLog.serviceType}" marked as completed.`,
        'Maintenance Completed'
      );
      setCompletingLog(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to complete maintenance.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingLog) return;
    setSubmitting(true);
    try {
      await deleteMaintenance(deletingLog.id);
      toast.success(`Deleted maintenance record "${deletingLog.serviceType}".`, 'Record Deleted');
      setDeletingLog(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete maintenance log.');
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered & paginated logs
  const filteredMaintenance = useMemo(() => {
    const q = maintenanceSearch.trim().toLowerCase();
    return maintenanceLogs.filter((log) => {
      const v = vehicles.find((unit) => unit.id === log.vehicleId);
      const plate = v ? v.plateNumber : '';
      const matchesSearch =
        !q ||
        log.serviceType.toLowerCase().includes(q) ||
        plate.toLowerCase().includes(q) ||
        log.notes.toLowerCase().includes(q) ||
        (log.otherWorkDone && log.otherWorkDone.toLowerCase().includes(q)) ||
        (log.vendorName && log.vendorName.toLowerCase().includes(q)) ||
        (log.invoiceRef && log.invoiceRef.toLowerCase().includes(q));
      const matchesStatus =
        maintenanceStatusFilter === 'All' || log.status === maintenanceStatusFilter;
      const matchesVehicle = vehicleFilter === 'All' || log.vehicleId === vehicleFilter;
      const matchesFrom = !dateFrom || log.serviceDate >= dateFrom;
      const matchesTo = !dateTo || log.serviceDate <= dateTo;
      return matchesSearch && matchesStatus && matchesVehicle && matchesFrom && matchesTo;
    });
  }, [
    maintenanceLogs,
    vehicles,
    maintenanceSearch,
    maintenanceStatusFilter,
    vehicleFilter,
    dateFrom,
    dateTo,
  ]);

  useEffect(() => {
    setPage(1);
  }, [maintenanceSearch, maintenanceStatusFilter, vehicleFilter, dateFrom, dateTo]);

  const paginatedLogs = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredMaintenance.slice(start, start + pageSize);
  }, [filteredMaintenance, page, pageSize]);

  return (
    <>
      <div className="view-container">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }} className="no-print">
          {/* PARTS CHANGE COUNTER OVERVIEW */}
          <div className="glass-panel">
            <div className="panel-header" style={{ borderBottom: 'none', marginBottom: 0, paddingBottom: 0 }}>
              <div className="panel-title">
                <TrendingUp style={{ height: '20px', width: '20px', color: 'var(--primary-gold)' }} />
                <div>
                  <h4>Fleet Part Replacements Counter</h4>
                  <p>Dynamic counts showing how many times a vehicle&apos;s part has been changed across completed maintenance</p>
                </div>
              </div>
            </div>

            <div className="parts-counter-grid">
              {partReplacementCounts.length === 0 ? (
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic', gridColumn: 'span 4' }}>
                  No parts replaced yet in maintenance logs.
                </p>
              ) : (
                partReplacementCounts.map((part) => (
                  <div key={part.partName} className="part-tally-card">
                    <div className="part-tally-info">
                      <p>{part.partName}</p>
                      <h5>
                        {part.count} <span>swaps</span>
                      </h5>
                    </div>
                    <div className="part-tally-icon">
                      <Wrench style={{ height: '18px', width: '18px' }} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* SERVICE LOGS AND ACTIONS */}
          <div className="glass-panel">
            <div className="panel-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
              <div className="panel-title">
                <Wrench style={{ height: '20px', width: '20px', color: 'var(--primary-gold)' }} />
                <div>
                  <h4>Maintenance Schedule &amp; Service Logs</h4>
                  <p>Track scheduled, in-progress, and completed repairs, odometer readings, vendors, and invoices</p>
                </div>
              </div>

              {canWrite && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingLog(null);
                    setMaintenanceForm(
                      buildEmptyForm(vehicleFilter !== 'All' ? vehicleFilter : undefined)
                    );
                    setIsFormModalOpen(true);
                  }}
                  className="btn btn-primary"
                  style={{ fontSize: '0.78rem', padding: '8px 14px' }}
                >
                  <Plus style={{ height: '14px', width: '14px' }} />
                  <span>Log Maintenance</span>
                </button>
              )}
            </div>

            {/* FILTERS */}
            <div className="search-filter-group" style={{ marginBottom: '18px' }}>
              <div className="search-input-wrapper" style={{ width: '220px' }}>
                <Search className="search-icon" style={{ height: '14px', width: '14px', top: '11px' }} />
                <input
                  type="text"
                  placeholder="Search plate, service, vendor..."
                  className="form-input"
                  style={{ padding: '8px 12px 8px 32px', fontSize: '0.75rem' }}
                  value={maintenanceSearch}
                  onChange={(e) => setMaintenanceSearch(e.target.value)}
                />
              </div>

              <Select value={vehicleFilter} onValueChange={setVehicleFilter}>
                <SelectTrigger style={{ fontSize: '0.75rem', width: '185px' }}>
                  <SelectValue placeholder="All Vehicles" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Vehicles</SelectItem>
                  {vehicles.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.plateNumber} - {v.make}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={maintenanceStatusFilter} onValueChange={setMaintenanceStatusFilter}>
                <SelectTrigger style={{ fontSize: '0.75rem', width: '145px' }}>
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Statuses</SelectItem>
                  <SelectItem value="Scheduled">Scheduled</SelectItem>
                  <SelectItem value="Pending">Pending</SelectItem>
                  <SelectItem value="In Progress">In Progress</SelectItem>
                  <SelectItem value="Completed">Completed</SelectItem>
                </SelectContent>
              </Select>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input
                  type="date"
                  className="form-input"
                  style={{ width: '140px', fontSize: '0.74rem', padding: '7px 10px' }}
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  title="From Date"
                />
                <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>to</span>
                <input
                  type="date"
                  className="form-input"
                  style={{ width: '140px', fontSize: '0.74rem', padding: '7px 10px' }}
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  title="To Date"
                />
              </div>
            </div>

            {/* LOGS TABLE */}
            <div className="table-container">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Vehicle Plate</th>
                    <th>Service Date</th>
                    <th>Service &amp; Vendor</th>
                    <th>Odometer</th>
                    <th>Cost (GHS)</th>
                    <th>Status</th>
                    <th>Replaced Parts</th>
                    <th>Notes / Other Work</th>
                    {canWrite && <th style={{ textAlign: 'right' }}>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {paginatedLogs.map((log) => {
                    const unit = vehicles.find((v) => v.id === log.vehicleId);
                    return (
                      <tr key={log.id}>
                        <td>
                          <strong style={{ color: 'var(--text-title)', fontSize: '0.84rem' }}>
                            {unit ? unit.plateNumber : 'Unknown'}
                          </strong>
                          <p style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                            {unit?.make} {unit?.model}
                          </p>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>{log.serviceDate}</td>
                        <td>
                          <span style={{ fontWeight: 600, color: 'var(--text-title)' }}>
                            {log.serviceType}
                          </span>
                          {(log.vendorName || log.invoiceRef) && (
                            <p style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                              {log.vendorName || 'Workshop'}
                              {log.invoiceRef ? ` • ${log.invoiceRef}` : ''}
                            </p>
                          )}
                        </td>
                        <td style={{ fontSize: '0.76rem', whiteSpace: 'nowrap' }}>
                          {log.odometerReading ? `${log.odometerReading.toLocaleString()} km` : '—'}
                        </td>
                        <td style={{ fontWeight: 700, color: 'var(--text-title)', whiteSpace: 'nowrap' }}>
                          {log.cost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} GHS
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              log.status === 'Completed'
                                ? 'badge-active'
                                : log.status === 'In Progress'
                                ? 'badge-service'
                                : 'badge-maintenance'
                            }`}
                          >
                            {log.status}
                          </span>
                        </td>
                        <td>
                          {log.partsReplaced.length === 0 ? (
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>None</span>
                          ) : (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                              {log.partsReplaced.map((p, idx) => (
                                <span
                                  key={idx}
                                  style={{
                                    fontSize: '0.66rem',
                                    background: 'rgba(var(--primary-gold-rgb), 0.1)',
                                    border: '1px solid rgba(var(--primary-gold-rgb), 0.22)',
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    color: 'var(--primary-gold)',
                                    fontWeight: 600,
                                  }}
                                >
                                  {p}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td style={{ maxWidth: '200px', fontSize: '0.72rem' }}>
                          {log.otherWorkDone && (
                            <div
                              style={{
                                color: 'var(--primary-gold)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                              title={log.otherWorkDone}
                            >
                              {log.otherWorkDone}
                            </div>
                          )}
                          <div
                            style={{
                              color: 'var(--text-muted)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                            title={log.notes}
                          >
                            {log.notes || '—'}
                          </div>
                        </td>
                        {canWrite && (
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
                              {log.status !== 'Completed' && (
                                <button
                                  type="button"
                                  onClick={() => openResolveModal(log)}
                                  className="btn btn-primary"
                                  style={{ fontSize: '0.66rem', padding: '5px 8px' }}
                                >
                                  Complete
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditModal(log)}
                                className="card-action-btn"
                                title="Edit maintenance record"
                              >
                                <Edit3 style={{ width: '13px', height: '13px' }} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingLog(log)}
                                className="card-action-btn delete"
                                title="Delete maintenance record"
                              >
                                <Trash2 style={{ width: '13px', height: '13px' }} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filteredMaintenance.length === 0 ? (
              <p style={{ textAlign: 'center', padding: '24px 0', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                No maintenance events match the filters.
              </p>
            ) : (
              <Pagination
                totalItems={filteredMaintenance.length}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
                itemLabel="maintenance logs"
              />
            )}
          </div>
        </div>
      </div>

      {/* LOG / EDIT MAINTENANCE MODAL */}
      {isFormModalOpen && (
        <div className="modal-overlay no-print" onClick={() => setIsFormModalOpen(false)}>
          <div className="modal-content" style={{ maxWidth: '600px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editingLog ? 'Edit Maintenance Record' : 'Log Maintenance Activity'}</h3>
              <button
                type="button"
                onClick={() => setIsFormModalOpen(false)}
                className="modal-close-btn"
              >
                <X style={{ height: '18px', width: '18px' }} />
              </button>
            </div>

            <form
              onSubmit={handleSaveMaintenance}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div className="form-grid-2">
                <div className="form-row">
                  <label>Select Vehicle</label>
                  <Select
                    value={maintenanceForm.vehicleId}
                    onValueChange={(val) =>
                      setMaintenanceForm((prev) => ({
                        ...prev,
                        vehicleId: val,
                        odometerReading: getVehicleCurrentOdometer(val),
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Choose vehicle" />
                    </SelectTrigger>
                    <SelectContent>
                      {vehicles.map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          {v.plateNumber} - {v.make} {v.model}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="form-row">
                  <label>Service Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={maintenanceForm.serviceDate}
                    onChange={(e) =>
                      setMaintenanceForm((prev) => ({ ...prev, serviceDate: e.target.value }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="form-grid-3">
                <div className="form-row">
                  <label>Service Category</label>
                  <Select
                    value={maintenanceForm.serviceType}
                    onValueChange={(val) =>
                      setMaintenanceForm((prev) => ({ ...prev, serviceType: val }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Choose service" />
                    </SelectTrigger>
                    <SelectContent>
                      {cmsData.serviceTypes.map((st) => (
                        <SelectItem key={st} value={st}>
                          {st}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="form-row">
                  <label>Operational Cost (GHS)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    className="form-input"
                    value={maintenanceForm.cost}
                    onChange={(e) =>
                      setMaintenanceForm((prev) => ({ ...prev, cost: Number(e.target.value) }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Odometer Reading (km)</label>
                  <input
                    type="number"
                    min="0"
                    className="form-input"
                    value={maintenanceForm.odometerReading || ''}
                    onChange={(e) =>
                      setMaintenanceForm((prev) => ({
                        ...prev,
                        odometerReading: Number(e.target.value),
                      }))
                    }
                  />
                </div>
              </div>

              <div className="form-grid-3">
                <div className="form-row">
                  <label>Status</label>
                  <Select
                    value={maintenanceForm.status}
                    onValueChange={(val) =>
                      setMaintenanceForm((prev) => ({ ...prev, status: val as MaintenanceStatus }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Completed">Completed</SelectItem>
                      <SelectItem value="In Progress">In Progress</SelectItem>
                      <SelectItem value="Pending">Pending</SelectItem>
                      <SelectItem value="Scheduled">Scheduled</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="form-row">
                  <label>Vendor / Workshop</label>
                  <input
                    type="text"
                    placeholder="e.g. DVLA Central Workshop"
                    className="form-input"
                    value={maintenanceForm.vendorName}
                    onChange={(e) =>
                      setMaintenanceForm((prev) => ({ ...prev, vendorName: e.target.value }))
                    }
                  />
                </div>
                <div className="form-row">
                  <label>Invoice Reference</label>
                  <input
                    type="text"
                    placeholder="e.g. INV-2026-0192"
                    className="form-input"
                    value={maintenanceForm.invoiceRef}
                    onChange={(e) =>
                      setMaintenanceForm((prev) => ({ ...prev, invoiceRef: e.target.value }))
                    }
                  />
                </div>
              </div>

              {maintenanceForm.status === 'Completed' && (
                <div className="checkboxes-box">
                  <span className="checkboxes-title">
                    Declare Swapped Parts (Deduplicated automatically)
                  </span>

                  <div className="checkboxes-grid">
                    {PRESET_PARTS.map((part) => {
                      const isChecked = maintenanceForm.selectedParts.includes(part);
                      return (
                        <label key={part} className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setMaintenanceForm((prev) => ({
                                ...prev,
                                selectedParts: isChecked
                                  ? prev.selectedParts.filter((p) => p !== part)
                                  : [...prev.selectedParts, part],
                              }));
                            }}
                          />
                          <span>{part}</span>
                        </label>
                      );
                    })}
                  </div>

                  <div style={{ marginTop: '10px' }} className="form-row">
                    <label style={{ color: 'var(--text-muted)', fontSize: '0.68rem', textTransform: 'uppercase' }}>
                      Add custom parts (comma separated)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Brake Rotor, Spark Plugs"
                      className="form-input"
                      value={maintenanceForm.customParts}
                      onChange={(e) =>
                        setMaintenanceForm((prev) => ({ ...prev, customParts: e.target.value }))
                      }
                    />
                  </div>
                </div>
              )}

              <div className="form-row">
                <label>Other Work Done</label>
                <input
                  type="text"
                  placeholder="Extra tasks completed, e.g. AC Gas Refill, Radiator Flush"
                  className="form-input"
                  value={maintenanceForm.otherWorkDone}
                  onChange={(e) =>
                    setMaintenanceForm((prev) => ({ ...prev, otherWorkDone: e.target.value }))
                  }
                />
              </div>

              <div className="form-row">
                <label>Technician Notes</label>
                <textarea
                  rows={2}
                  placeholder="Describe parts health or maintenance findings..."
                  className="form-textarea"
                  value={maintenanceForm.notes}
                  onChange={(e) =>
                    setMaintenanceForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setIsFormModalOpen(false)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn btn-primary">
                  {submitting ? 'Saving...' : editingLog ? 'Save Changes' : 'Log Activity'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COMPLETE SERVICE MODAL */}
      {completingLog && (
        <div className="modal-overlay no-print" onClick={() => setCompletingLog(null)}>
          <div className="modal-content" style={{ maxWidth: '580px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Complete Maintenance: {completingLog.serviceType}</h3>
              <button
                type="button"
                onClick={() => setCompletingLog(null)}
                className="modal-close-btn"
              >
                <X style={{ height: '18px', width: '18px' }} />
              </button>
            </div>

            <form
              onSubmit={handleConfirmResolve}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div className="form-grid-3">
                <div className="form-row">
                  <label>Completion Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={resolveForm.serviceDate}
                    onChange={(e) =>
                      setResolveForm((prev) => ({ ...prev, serviceDate: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Actual Cost (GHS)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="form-input"
                    value={resolveForm.cost}
                    onChange={(e) =>
                      setResolveForm((prev) => ({ ...prev, cost: Number(e.target.value) }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Odometer (km)</label>
                  <input
                    type="number"
                    min="0"
                    className="form-input"
                    value={resolveForm.odometerReading || ''}
                    onChange={(e) =>
                      setResolveForm((prev) => ({
                        ...prev,
                        odometerReading: Number(e.target.value),
                      }))
                    }
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Vendor / Workshop</label>
                  <input
                    type="text"
                    className="form-input"
                    value={resolveForm.vendorName}
                    onChange={(e) =>
                      setResolveForm((prev) => ({ ...prev, vendorName: e.target.value }))
                    }
                  />
                </div>
                <div className="form-row">
                  <label>Invoice Reference</label>
                  <input
                    type="text"
                    className="form-input"
                    value={resolveForm.invoiceRef}
                    onChange={(e) =>
                      setResolveForm((prev) => ({ ...prev, invoiceRef: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="checkboxes-box">
                <span className="checkboxes-title">Parts Replaced</span>
                <div className="checkboxes-grid">
                  {PRESET_PARTS.map((part) => {
                    const isChecked = resolveForm.selectedParts.includes(part);
                    return (
                      <label key={part} className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() =>
                            setResolveForm((prev) => ({
                              ...prev,
                              selectedParts: isChecked
                                ? prev.selectedParts.filter((p) => p !== part)
                                : [...prev.selectedParts, part],
                            }))
                          }
                        />
                        <span>{part}</span>
                      </label>
                    );
                  })}
                </div>
                <div className="form-row" style={{ marginTop: '8px' }}>
                  <label style={{ fontSize: '0.68rem', textTransform: 'uppercase' }}>
                    Custom Parts (comma separated)
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    value={resolveForm.customParts}
                    onChange={(e) =>
                      setResolveForm((prev) => ({ ...prev, customParts: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="form-row">
                <label>Other Work Done</label>
                <input
                  type="text"
                  className="form-input"
                  value={resolveForm.otherWorkDone}
                  onChange={(e) =>
                    setResolveForm((prev) => ({ ...prev, otherWorkDone: e.target.value }))
                  }
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setCompletingLog(null)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn btn-primary">
                  {submitting ? 'Completing...' : 'Complete Service'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deletingLog)}
        title="Delete Maintenance Record?"
        description={`Are you sure you want to permanently delete the "${deletingLog?.serviceType}" log (${deletingLog?.serviceDate})?`}
        confirmLabel="Delete Record"
        variant="danger"
        loading={submitting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingLog(null)}
      />
    </>
  );
}

export default function MaintenancePage() {
  return (
    <Suspense
      fallback={
        <div className="glass-panel" style={{ display: 'flex', justifyContent: 'center', padding: '56px 24px' }}>
          <LogoSpinner size="md" label="Loading Maintenance Logs..." />
        </div>
      }
    >
      <MaintenancePageContent />
    </Suspense>
  );
}
