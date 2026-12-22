'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Navigation,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  MapPin,
  Download,
  Edit3,
  Trash2,
  X,
  TrendingUp,
} from 'lucide-react';
import { useFleet } from '@/context/FleetContext';
import type { TripLog, TripStatus } from '@/types/fleet';
import DriverSelect from '@/components/DriverSelect';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ConfirmModal } from '@/components/ui/confirm-modal';
import { Pagination } from '@/components/ui/pagination';
import { useToast } from '@/components/ui/toast';
import { nowLocalDateTimeISO, todayISO } from '@/lib/dates';
import { downloadCsv } from '@/lib/csv';
import { canOperateFleet } from '@/lib/rbac';

export default function TripsPage() {
  const toast = useToast();
  const {
    currentUser,
    vehicles,
    tripLogs,
    getVehicleCurrentOdometer,
    addTrip,
    updateTrip,
    completeTrip,
    deleteTrip,
  } = useFleet();

  const canWrite = canOperateFleet(currentUser?.role);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [vehicleFilter, setVehicleFilter] = useState<string>('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState<TripLog | null>(null);
  const [completingTrip, setCompletingTrip] = useState<TripLog | null>(null);
  const [deletingTrip, setDeletingTrip] = useState<TripLog | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const buildInitialForm = (vehicleId?: string) => {
    const targetV = vehicles.find((v) => v.id === vehicleId) || vehicles[0];
    const vId = targetV?.id || '';
    return {
      vehicleId: vId,
      driverName: targetV?.currentDriver && !targetV.currentDriver.startsWith('Unassigned') ? targetV.currentDriver : '',
      purpose: '',
      origin: 'DVLA HQ Accra',
      destination: '',
      requestingDepartment: 'Operations & Compliance',
      authorizingOfficer: currentUser?.name || 'Manager Transport',
      departureTime: nowLocalDateTimeISO(),
      returnTime: '',
      startOdometer: vId ? getVehicleCurrentOdometer(vId) : 0,
      endOdometer: '' as string | number,
      status: 'In Progress' as TripStatus,
      notes: '',
    };
  };

  const [tripForm, setTripForm] = useState(() => buildInitialForm());
  const [completeForm, setCompleteForm] = useState({
    returnTime: nowLocalDateTimeISO(),
    endOdometer: 0,
    notes: '',
  });

  // KPIs
  const kpis = useMemo(() => {
    const activeTrips = tripLogs.filter((t) => t.status === 'In Progress').length;
    const completed = tripLogs.filter((t) => t.status === 'Completed');
    const totalKm = completed.reduce((sum, t) => sum + (t.distanceKm || 0), 0);
    const avgKm = completed.length > 0 ? Math.round(totalKm / completed.length) : 0;
    return { activeTrips, completedCount: completed.length, totalKm, avgKm };
  }, [tripLogs]);

  // Filtered trips
  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tripLogs.filter((t) => {
      const v = vehicles.find((u) => u.id === t.vehicleId);
      const plate = v?.plateNumber || '';
      const depDate = t.departureTime.slice(0, 10);

      const matchesQ =
        !q ||
        plate.toLowerCase().includes(q) ||
        t.driverName.toLowerCase().includes(q) ||
        t.purpose.toLowerCase().includes(q) ||
        t.origin.toLowerCase().includes(q) ||
        t.destination.toLowerCase().includes(q) ||
        t.requestingDepartment.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'All' || t.status === statusFilter;
      const matchesVehicle = vehicleFilter === 'All' || t.vehicleId === vehicleFilter;
      const matchesFrom = !dateFrom || depDate >= dateFrom;
      const matchesTo = !dateTo || depDate <= dateTo;

      return matchesQ && matchesStatus && matchesVehicle && matchesFrom && matchesTo;
    });
  }, [tripLogs, vehicles, search, statusFilter, vehicleFilter, dateFrom, dateTo]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, vehicleFilter, dateFrom, dateTo]);

  const paginatedTrips = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredTrips.slice(start, start + pageSize);
  }, [filteredTrips, page, pageSize]);

  const handleVehicleChange = (vId: string) => {
    const v = vehicles.find((u) => u.id === vId);
    setTripForm((prev) => ({
      ...prev,
      vehicleId: vId,
      driverName:
        v?.currentDriver && !v.currentDriver.startsWith('Unassigned')
          ? v.currentDriver
          : prev.driverName,
      startOdometer: getVehicleCurrentOdometer(vId),
    }));
  };

  const handleSaveTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tripForm.vehicleId) {
      toast.warning('Please select a vehicle.', 'Vehicle Required');
      return;
    }
    setSubmitting(true);
    try {
      const payload: Partial<TripLog> = {
        vehicleId: tripForm.vehicleId,
        driverName: tripForm.driverName,
        purpose: tripForm.purpose,
        origin: tripForm.origin,
        destination: tripForm.destination,
        requestingDepartment: tripForm.requestingDepartment,
        authorizingOfficer: tripForm.authorizingOfficer,
        departureTime: tripForm.departureTime,
        returnTime: tripForm.status === 'Completed' ? tripForm.returnTime || nowLocalDateTimeISO() : undefined,
        startOdometer: Number(tripForm.startOdometer) || 0,
        endOdometer:
          tripForm.status === 'Completed' && tripForm.endOdometer !== ''
            ? Number(tripForm.endOdometer)
            : undefined,
        status: tripForm.status,
        notes: tripForm.notes || undefined,
      };

      if (editingTrip) {
        await updateTrip({ ...editingTrip, ...payload } as TripLog);
        toast.success('Trip log updated successfully.', 'Trip Updated');
      } else {
        await addTrip(payload);
        toast.success(
          `Dispatched trip: ${tripForm.origin} → ${tripForm.destination}.`,
          'Trip Dispatched'
        );
      }

      setIsFormModalOpen(false);
      setEditingTrip(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save trip.');
    } finally {
      setSubmitting(false);
    }
  };

  const openCompleteModal = (trip: TripLog) => {
    setCompletingTrip(trip);
    setCompleteForm({
      returnTime: nowLocalDateTimeISO(),
      endOdometer: Math.max(trip.startOdometer, getVehicleCurrentOdometer(trip.vehicleId)),
      notes: trip.notes || '',
    });
  };

  const handleCompleteTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingTrip) return;
    if (Number(completeForm.endOdometer) < completingTrip.startOdometer) {
      toast.error(
        `End odometer must be >= start odometer (${completingTrip.startOdometer.toLocaleString()} km).`,
        'Invalid Odometer'
      );
      return;
    }

    setSubmitting(true);
    try {
      const updated = await completeTrip(completingTrip.id, {
        endOdometer: Number(completeForm.endOdometer),
        returnTime: completeForm.returnTime,
        notes: completeForm.notes || undefined,
      });
      toast.success(
        `Trip completed! Total distance logged: ${(updated.distanceKm || 0).toLocaleString()} km.`,
        'Trip Completed'
      );
      setCompletingTrip(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to complete trip.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteTrip = async () => {
    if (!deletingTrip) return;
    setSubmitting(true);
    try {
      await deleteTrip(deletingTrip.id);
      toast.success('Trip dispatch record deleted.', 'Trip Deleted');
      setDeletingTrip(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete trip.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    const rows: unknown[][] = [
      [
        'Trip ID',
        'Vehicle Plate',
        'Driver',
        'Purpose',
        'Origin',
        'Destination',
        'Requesting Department',
        'Authorizing Officer',
        'Departure Time',
        'Return Time',
        'Start Odometer (km)',
        'End Odometer (km)',
        'Distance (km)',
        'Status',
        'Notes',
      ],
      ...filteredTrips.map((t) => [
        t.id,
        vehicles.find((v) => v.id === t.vehicleId)?.plateNumber || t.vehicleId,
        t.driverName,
        t.purpose,
        t.origin,
        t.destination,
        t.requestingDepartment,
        t.authorizingOfficer,
        t.departureTime,
        t.returnTime || '',
        t.startOdometer,
        t.endOdometer ?? '',
        t.distanceKm ?? '',
        t.status,
        t.notes || '',
      ]),
    ];
    downloadCsv(`DVLA_Trip_Logbook_${todayISO()}.csv`, rows);
    toast.success(`Exported ${filteredTrips.length} trip record(s) to CSV.`, 'Export Complete');
  };

  return (
    <>
      <div className="view-container">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }} className="no-print">
          {/* KPI STATS */}
          <div className="stats-grid">
            <div className="glass-panel stat-card">
              <div className="stat-icon" style={{ background: 'rgba(var(--primary-gold-rgb), 0.1)' }}>
                <Navigation style={{ width: '22px', height: '22px', color: 'var(--primary-gold)' }} />
              </div>
              <p className="stat-label">Trips In Progress</p>
              <h3 className="stat-value">{kpis.activeTrips}</h3>
              <div className="stat-desc">
                <span>Currently dispatched units</span>
              </div>
            </div>

            <div className="glass-panel stat-card">
              <div className="stat-icon" style={{ background: 'rgba(16, 185, 129, 0.1)' }}>
                <CheckCircle2 style={{ width: '22px', height: '22px', color: 'var(--success)' }} />
              </div>
              <p className="stat-label">Completed Trips</p>
              <h3 className="stat-value">{kpis.completedCount}</h3>
              <div className="stat-desc">
                <span>Logged &amp; verified returns</span>
              </div>
            </div>

            <div className="glass-panel stat-card">
              <div className="stat-icon" style={{ background: 'rgba(6, 182, 212, 0.12)' }}>
                <TrendingUp style={{ width: '22px', height: '22px', color: 'var(--accent-cyan)' }} />
              </div>
              <p className="stat-label">Total Logged Distance</p>
              <h3 className="stat-value">{kpis.totalKm.toLocaleString()}</h3>
              <div className="stat-desc">
                <span>Kilometers across completed trips</span>
              </div>
            </div>

            <div className="glass-panel stat-card">
              <div className="stat-icon" style={{ background: 'rgba(245, 158, 11, 0.12)' }}>
                <Clock style={{ width: '22px', height: '22px', color: 'var(--warning)' }} />
              </div>
              <p className="stat-label">Avg Distance / Trip</p>
              <h3 className="stat-value">{kpis.avgKm} km</h3>
              <div className="stat-desc">
                <span>Official DVLA assignments</span>
              </div>
            </div>
          </div>

          {/* LOGBOOK PANEL */}
          <div className="glass-panel">
            <div className="panel-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
              <div className="panel-title">
                <Navigation style={{ width: '20px', height: '20px', color: 'var(--primary-gold)' }} />
                <div>
                  <h4>Official Vehicle Trip &amp; Dispatch Logbook</h4>
                  <p>Track authorizations, routes, departure/return timestamps, and odometer mileage</p>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.75rem', padding: '8px 12px' }}
                >
                  <Download style={{ width: '14px', height: '14px' }} />
                  Export CSV
                </button>

                {canWrite && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTrip(null);
                      setTripForm(buildInitialForm());
                      setIsFormModalOpen(true);
                    }}
                    className="btn btn-primary"
                    style={{ fontSize: '0.78rem', padding: '8px 14px' }}
                  >
                    <Plus style={{ width: '15px', height: '15px' }} />
                    Dispatch New Trip
                  </button>
                )}
              </div>
            </div>

            {/* FILTER BAR */}
            <div className="search-filter-group" style={{ marginBottom: '18px' }}>
              <div className="search-input-wrapper">
                <Search className="search-icon" style={{ height: '15px', width: '15px' }} />
                <input
                  type="text"
                  placeholder="Search plate, driver, route, dept..."
                  className="form-input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger style={{ width: '145px', fontSize: '0.75rem' }}>
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Statuses</SelectItem>
                  <SelectItem value="In Progress">In Progress</SelectItem>
                  <SelectItem value="Completed">Completed</SelectItem>
                </SelectContent>
              </Select>

              <Select value={vehicleFilter} onValueChange={setVehicleFilter}>
                <SelectTrigger style={{ width: '190px', fontSize: '0.75rem' }}>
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

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input
                  type="date"
                  className="form-input"
                  style={{ width: '145px', fontSize: '0.75rem', padding: '8px 10px' }}
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  title="Departure From"
                />
                <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>to</span>
                <input
                  type="date"
                  className="form-input"
                  style={{ width: '145px', fontSize: '0.75rem', padding: '8px 10px' }}
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  title="Departure To"
                />
              </div>
            </div>

            {/* TABLE */}
            <div className="table-container">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Vehicle &amp; Driver</th>
                    <th>Route &amp; Purpose</th>
                    <th>Dept / Auth Officer</th>
                    <th>Departure / Return</th>
                    <th>Odometer &amp; Distance</th>
                    <th>Status</th>
                    {canWrite && <th style={{ textAlign: 'right' }}>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {paginatedTrips.map((trip) => {
                    const unit = vehicles.find((v) => v.id === trip.vehicleId);
                    return (
                      <tr key={trip.id}>
                        <td>
                          <strong style={{ color: 'var(--primary-gold)' }}>
                            {unit?.plateNumber || trip.vehicleId}
                          </strong>
                          <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {trip.driverName}
                          </p>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontWeight: 600, color: 'var(--text-title)', fontSize: '0.8rem' }}>
                            <MapPin style={{ width: '13px', height: '13px', color: 'var(--primary-gold)', flexShrink: 0 }} />
                            <span>
                              {trip.origin} &rarr; {trip.destination}
                            </span>
                          </div>
                          <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {trip.purpose}
                          </p>
                        </td>
                        <td>
                          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-title)' }}>
                            {trip.requestingDepartment}
                          </div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                            Auth: {trip.authorizingOfficer}
                          </div>
                        </td>
                        <td style={{ fontSize: '0.74rem' }}>
                          <div>Out: {trip.departureTime.replace('T', ' ')}</div>
                          <div style={{ color: 'var(--text-muted)' }}>
                            In: {trip.returnTime ? trip.returnTime.replace('T', ' ') : '—'}
                          </div>
                        </td>
                        <td style={{ fontSize: '0.76rem' }}>
                          <div>
                            {trip.startOdometer.toLocaleString()} &rarr;{' '}
                            {trip.endOdometer !== undefined
                              ? trip.endOdometer.toLocaleString()
                              : '—'}{' '}
                            km
                          </div>
                          {trip.distanceKm !== undefined && (
                            <strong style={{ color: 'var(--success)', fontSize: '0.74rem' }}>
                              +{trip.distanceKm.toLocaleString()} km
                            </strong>
                          )}
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              trip.status === 'Completed' ? 'badge-active' : 'badge-service'
                            }`}
                          >
                            {trip.status}
                          </span>
                        </td>
                        {canWrite && (
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
                              {trip.status === 'In Progress' && (
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  style={{ fontSize: '0.68rem', padding: '5px 9px' }}
                                  onClick={() => openCompleteModal(trip)}
                                >
                                  Complete
                                </button>
                              )}
                              <button
                                type="button"
                                className="card-action-btn"
                                title="Edit trip"
                                onClick={() => {
                                  setEditingTrip(trip);
                                  setTripForm({
                                    vehicleId: trip.vehicleId,
                                    driverName: trip.driverName,
                                    purpose: trip.purpose,
                                    origin: trip.origin,
                                    destination: trip.destination,
                                    requestingDepartment: trip.requestingDepartment,
                                    authorizingOfficer: trip.authorizingOfficer,
                                    departureTime: trip.departureTime,
                                    returnTime: trip.returnTime || '',
                                    startOdometer: trip.startOdometer,
                                    endOdometer: trip.endOdometer ?? '',
                                    status: trip.status,
                                    notes: trip.notes || '',
                                  });
                                  setIsFormModalOpen(true);
                                }}
                              >
                                <Edit3 style={{ width: '13px', height: '13px' }} />
                              </button>
                              <button
                                type="button"
                                className="card-action-btn delete"
                                title="Delete trip"
                                onClick={() => setDeletingTrip(trip)}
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

            {filteredTrips.length === 0 ? (
              <p style={{ textAlign: 'center', padding: '28px 0', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                No trip dispatch records match your filters.
              </p>
            ) : (
              <Pagination
                totalItems={filteredTrips.length}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
                itemLabel="trips"
              />
            )}
          </div>
        </div>
      </div>

      {/* DISPATCH / EDIT TRIP MODAL */}
      {isFormModalOpen && (
        <div className="modal-overlay no-print" onClick={() => setIsFormModalOpen(false)}>
          <div className="modal-content" style={{ maxWidth: '620px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editingTrip ? 'Edit Trip Dispatch' : 'Dispatch Official DVLA Trip'}</h3>
              <button
                type="button"
                onClick={() => setIsFormModalOpen(false)}
                className="modal-close-btn"
              >
                <X style={{ width: '18px', height: '18px' }} />
              </button>
            </div>

            <form
              onSubmit={handleSaveTrip}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div className="form-grid-2">
                <div className="form-row">
                  <label>Vehicle</label>
                  <Select value={tripForm.vehicleId} onValueChange={handleVehicleChange}>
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
                  <label>Assigned Driver</label>
                  <DriverSelect
                    value={tripForm.driverName}
                    onChange={(val) => setTripForm((prev) => ({ ...prev, driverName: val }))}
                    required
                  />
                </div>
              </div>

              <div className="form-row">
                <label>Official Purpose / Assignment</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. Regional Licensing Compliance Audit"
                  value={tripForm.purpose}
                  onChange={(e) => setTripForm((prev) => ({ ...prev, purpose: e.target.value }))}
                  required
                />
              </div>

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Origin</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. DVLA HQ Accra"
                    value={tripForm.origin}
                    onChange={(e) => setTripForm((prev) => ({ ...prev, origin: e.target.value }))}
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Destination</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. Tema Regional Station"
                    value={tripForm.destination}
                    onChange={(e) =>
                      setTripForm((prev) => ({ ...prev, destination: e.target.value }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Requesting Department</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. Operations & Compliance"
                    value={tripForm.requestingDepartment}
                    onChange={(e) =>
                      setTripForm((prev) => ({ ...prev, requestingDepartment: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Authorizing Officer</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. Manager Transport"
                    value={tripForm.authorizingOfficer}
                    onChange={(e) =>
                      setTripForm((prev) => ({ ...prev, authorizingOfficer: e.target.value }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="form-grid-3">
                <div className="form-row">
                  <label>Departure Date &amp; Time</label>
                  <input
                    type="datetime-local"
                    className="form-input"
                    value={tripForm.departureTime}
                    onChange={(e) =>
                      setTripForm((prev) => ({ ...prev, departureTime: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Start Odometer (km)</label>
                  <input
                    type="number"
                    min="0"
                    className="form-input"
                    value={tripForm.startOdometer}
                    onChange={(e) =>
                      setTripForm((prev) => ({ ...prev, startOdometer: Number(e.target.value) }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Trip Status</label>
                  <Select
                    value={tripForm.status}
                    onValueChange={(val) =>
                      setTripForm((prev) => ({ ...prev, status: val as TripStatus }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="In Progress">In Progress</SelectItem>
                      <SelectItem value="Completed">Completed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {tripForm.status === 'Completed' && (
                <div className="form-grid-2">
                  <div className="form-row">
                    <label>Return Date &amp; Time</label>
                    <input
                      type="datetime-local"
                      className="form-input"
                      value={tripForm.returnTime}
                      onChange={(e) =>
                        setTripForm((prev) => ({ ...prev, returnTime: e.target.value }))
                      }
                      required
                    />
                  </div>
                  <div className="form-row">
                    <label>End Odometer (km)</label>
                    <input
                      type="number"
                      min={tripForm.startOdometer}
                      className="form-input"
                      value={tripForm.endOdometer}
                      onChange={(e) =>
                        setTripForm((prev) => ({
                          ...prev,
                          endOdometer: e.target.value === '' ? '' : Number(e.target.value),
                        }))
                      }
                      required
                    />
                  </div>
                </div>
              )}

              <div className="form-row">
                <label>Dispatch Notes</label>
                <textarea
                  rows={2}
                  className="form-textarea"
                  placeholder="Optional route or passenger notes..."
                  value={tripForm.notes}
                  onChange={(e) => setTripForm((prev) => ({ ...prev, notes: e.target.value }))}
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
                  {submitting ? 'Saving...' : editingTrip ? 'Update Trip' : 'Dispatch Trip'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COMPLETE TRIP MODAL */}
      {completingTrip && (
        <div className="modal-overlay no-print" onClick={() => setCompletingTrip(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Complete Trip: {completingTrip.origin} &rarr; {completingTrip.destination}</h3>
              <button
                type="button"
                onClick={() => setCompletingTrip(null)}
                className="modal-close-btn"
              >
                <X style={{ width: '18px', height: '18px' }} />
              </button>
            </div>

            <form
              onSubmit={handleCompleteTrip}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div
                style={{
                  padding: '12px 14px',
                  background: 'var(--bg-inset)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '10px',
                  fontSize: '0.78rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>
                  Start Odometer: <strong>{completingTrip.startOdometer.toLocaleString()} km</strong>
                </span>
                <span>
                  Computed Distance:{' '}
                  <strong style={{ color: 'var(--success)' }}>
                    {Math.max(0, Number(completeForm.endOdometer) - completingTrip.startOdometer).toLocaleString()}{' '}
                    km
                  </strong>
                </span>
              </div>

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Return Date &amp; Time</label>
                  <input
                    type="datetime-local"
                    className="form-input"
                    value={completeForm.returnTime}
                    onChange={(e) =>
                      setCompleteForm((prev) => ({ ...prev, returnTime: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Return Odometer (km)</label>
                  <input
                    type="number"
                    min={completingTrip.startOdometer}
                    className="form-input"
                    value={completeForm.endOdometer}
                    onChange={(e) =>
                      setCompleteForm((prev) => ({
                        ...prev,
                        endOdometer: Number(e.target.value),
                      }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="form-row">
                <label>Completion Notes</label>
                <textarea
                  rows={2}
                  className="form-textarea"
                  value={completeForm.notes}
                  onChange={(e) => setCompleteForm((prev) => ({ ...prev, notes: e.target.value }))}
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setCompletingTrip(null)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn btn-primary">
                  {submitting ? 'Completing...' : 'Complete Trip'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deletingTrip)}
        title="Delete Trip Record?"
        description={`Are you sure you want to delete the trip record from "${deletingTrip?.origin}" to "${deletingTrip?.destination}"?`}
        confirmLabel="Delete Trip"
        variant="danger"
        loading={submitting}
        onConfirm={handleConfirmDeleteTrip}
        onCancel={() => setDeletingTrip(null)}
      />
    </>
  );
}
