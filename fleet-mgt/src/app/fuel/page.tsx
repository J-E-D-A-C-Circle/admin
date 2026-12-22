'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Fuel,
  TrendingUp,
  AlertTriangle,
  Edit3,
  Trash2,
  X,
} from 'lucide-react';
import { useFleet } from '@/context/FleetContext';
import type { FuelLog } from '@/types/fleet';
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
import { todayISO } from '@/lib/dates';
import { canOperateFleet } from '@/lib/rbac';

export default function FuelPage() {
  const toast = useToast();
  const {
    currentUser,
    vehicles,
    fuelLogs,
    systemSettings,
    getVehicleCurrentOdometer,
    addFuel,
    updateFuel,
    deleteFuel,
  } = useFleet();

  const canWrite = canOperateFleet(currentUser?.role);
  const today = todayISO();

  // Search, Filters & Pagination
  const [fuelSearch, setFuelSearch] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Create Form State
  const [fuelForm, setFuelForm] = useState({
    vehicleId: vehicles[0]?.id || '',
    date: today,
    liters: 0,
    cost: 0,
    odometerReading: 0,
  });
  const [manualCostEdited, setManualCostEdited] = useState(false);

  // Over-capacity confirmation & Edit/Delete Modals
  const [pendingOverCapacitySubmit, setPendingOverCapacitySubmit] = useState(false);
  const [editingFuel, setEditingFuel] = useState<FuelLog | null>(null);
  const [editForm, setEditForm] = useState({
    vehicleId: '',
    date: today,
    liters: 0,
    cost: 0,
    odometerReading: 0,
  });
  const [deletingFuel, setDeletingFuel] = useState<FuelLog | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!fuelForm.vehicleId && vehicles.length > 0) {
      setFuelForm((prev) => ({ ...prev, vehicleId: vehicles[0].id }));
    }
  }, [vehicles, fuelForm.vehicleId]);

  // Vehicle aggregate fuel efficiency
  const getOdometerStats = (vId: string) => {
    const logs = fuelLogs.filter((f) => f.vehicleId === vId);
    const sortedAll = [...logs].sort((a, b) => a.odometerReading - b.odometerReading);
    const vehicle = vehicles.find((v) => v.id === vId);
    const liters = logs.reduce((sum, l) => sum + l.liters, 0);
    const currentOdo = getVehicleCurrentOdometer(vId);

    if (sortedAll.length === 0) {
      return { distance: 0, liters: 0, efficiency: 0, currentOdometer: currentOdo };
    }
    const base = vehicle ? vehicle.baseMileage : sortedAll[0].odometerReading;
    const latestOdo = sortedAll[sortedAll.length - 1].odometerReading;
    const distance = Math.max(0, latestOdo - base);
    const efficiency = distance > 0 && liters > 0 ? (liters * 100) / distance : 0;
    return { distance, liters, efficiency, currentOdometer: currentOdo };
  };

  // Segment-level consumption & anomaly detection (>35% above vehicle avg OR >30 L/100km)
  const fuelLogAnalysis = useMemo(() => {
    const map = new Map<
      string,
      {
        segmentKm: number;
        segmentL100: number | null;
        isAnomaly: boolean;
        anomalyReason?: string;
        exceedsTank: boolean;
      }
    >();

    vehicles.forEach((v) => {
      const vLogs = fuelLogs
        .filter((f) => f.vehicleId === v.id)
        .sort((a, b) => a.odometerReading - b.odometerReading || a.date.localeCompare(b.date));

      const segRates: { id: string; km: number; l100: number | null; liters: number }[] = [];
      let prevOdo = v.baseMileage;

      vLogs.forEach((l) => {
        const km = Math.max(0, l.odometerReading - prevOdo);
        const l100 = km > 0 ? (l.liters * 100) / km : null;
        segRates.push({ id: l.id, km, l100, liters: l.liters });
        prevOdo = l.odometerReading;
      });

      const validRates = segRates.filter((s) => s.l100 !== null).map((s) => s.l100 as number);
      const avgRate =
        validRates.length > 0
          ? validRates.reduce((a, b) => a + b, 0) / validRates.length
          : 0;

      segRates.forEach((s) => {
        const exceedsTank = v.fuelCapacity > 0 && s.liters > v.fuelCapacity;
        const spikeOverAvg =
          validRates.length >= 2 && s.l100 !== null && avgRate > 0 && s.l100 > avgRate * 1.35;
        const absoluteSpike = s.l100 !== null && s.l100 > 30;
        const isAnomaly = spikeOverAvg || absoluteSpike || exceedsTank;

        let anomalyReason: string | undefined;
        if (exceedsTank) {
          anomalyReason = `Exceeds ${v.fuelCapacity}L tank capacity`;
        } else if (absoluteSpike && s.l100 !== null) {
          anomalyReason = `High burn rate (${s.l100.toFixed(1)} L/100km > 30)`;
        } else if (spikeOverAvg && s.l100 !== null) {
          anomalyReason = `+${Math.round(((s.l100 - avgRate) / avgRate) * 100)}% above vehicle avg (${avgRate.toFixed(1)})`;
        }

        map.set(s.id, {
          segmentKm: s.km,
          segmentL100: s.l100,
          isAnomaly,
          anomalyReason,
          exceedsTank,
        });
      });
    });

    return map;
  }, [vehicles, fuelLogs]);

  const anomalyCount = useMemo(() => {
    let c = 0;
    fuelLogAnalysis.forEach((val) => {
      if (val.isAnomaly) c++;
    });
    return c;
  }, [fuelLogAnalysis]);

  const selectedVehicle = vehicles.find((v) => v.id === fuelForm.vehicleId);
  const exceedsTankCapacity = Boolean(
    selectedVehicle && fuelForm.liters > selectedVehicle.fuelCapacity
  );

  const commitFuelLog = async () => {
    setSubmitting(true);
    try {
      const created = await addFuel({
        vehicleId: fuelForm.vehicleId,
        date: fuelForm.date,
        liters: Number(fuelForm.liters) || 0,
        cost: Number(fuelForm.cost) || 0,
        odometerReading: Math.round(Number(fuelForm.odometerReading)),
      });
      toast.success(
        `Logged ${created.liters}L (${created.cost.toLocaleString()} GHS) for ${selectedVehicle ? selectedVehicle.plateNumber : 'fleet unit'}.`,
        'Fuel Dispatch Recorded'
      );
      setFuelForm({
        vehicleId: fuelForm.vehicleId || vehicles[0]?.id || '',
        date: today,
        liters: 0,
        cost: 0,
        odometerReading: 0,
      });
      setManualCostEdited(false);
      setPendingOverCapacitySubmit(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to log fuel dispatch.', 'Validation Error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveFuel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fuelForm.vehicleId) {
      toast.warning('Please select a vehicle.', 'Vehicle Required');
      return;
    }
    if (exceedsTankCapacity) {
      setPendingOverCapacitySubmit(true);
      return;
    }
    await commitFuelLog();
  };

  const handleSaveEditFuel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFuel) return;
    setSubmitting(true);
    try {
      await updateFuel({
        id: editingFuel.id,
        vehicleId: editForm.vehicleId,
        date: editForm.date,
        liters: Number(editForm.liters),
        cost: Number(editForm.cost),
        odometerReading: Math.round(Number(editForm.odometerReading)),
      });
      toast.success('Fuel fill-up log updated.', 'Fuel Log Updated');
      setEditingFuel(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update fuel log.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteFuel = async () => {
    if (!deletingFuel) return;
    setSubmitting(true);
    try {
      await deleteFuel(deletingFuel.id);
      toast.success('Fuel fill-up log deleted.', 'Fuel Log Deleted');
      setDeletingFuel(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete fuel log.');
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered & paginated fuel logs
  const filteredFuel = useMemo(() => {
    const q = fuelSearch.trim().toLowerCase();
    return fuelLogs
      .filter((log) => {
        const v = vehicles.find((unit) => unit.id === log.vehicleId);
        const plate = v ? v.plateNumber : '';
        const matchesQ = !q || plate.toLowerCase().includes(q) || log.date.includes(q);
        const matchesVehicle = vehicleFilter === 'All' || log.vehicleId === vehicleFilter;
        const matchesFrom = !dateFrom || log.date >= dateFrom;
        const matchesTo = !dateTo || log.date <= dateTo;
        return matchesQ && matchesVehicle && matchesFrom && matchesTo;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.odometerReading - a.odometerReading);
  }, [fuelLogs, vehicles, fuelSearch, vehicleFilter, dateFrom, dateTo]);

  useEffect(() => {
    setPage(1);
  }, [fuelSearch, vehicleFilter, dateFrom, dateTo]);

  const paginatedFuel = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredFuel.slice(start, start + pageSize);
  }, [filteredFuel, page, pageSize]);

  return (
    <>
      <div className="view-container">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }} className="no-print">
          {/* FUEL SUMMARY GRAPH AND FORM TRAY */}
          <div className="fuel-layout-grid">
            {/* Form to log fuel fillup */}
            <div className="glass-panel">
              <div className="panel-header">
                <div className="panel-title">
                  <Fuel style={{ height: '20px', width: '20px', color: 'var(--primary-gold)' }} />
                  <div>
                    <h4>Log Fuel Dispatch</h4>
                    <p>Ref: {systemSettings.fuelPricePerLiter.toFixed(2)} GHS/L &bull; Backdating supported</p>
                  </div>
                </div>
              </div>

              {!canWrite ? (
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', padding: '16px 0' }}>
                  Read-only role ({currentUser?.role}). Only authorized transport staff can log fuel dispatches.
                </p>
              ) : (
                <form
                  onSubmit={handleSaveFuel}
                  style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
                >
                  <div className="form-row">
                    <label>Select Fleet Unit</label>
                    <Select
                      value={fuelForm.vehicleId}
                      onValueChange={(val) => setFuelForm((prev) => ({ ...prev, vehicleId: val }))}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Choose fleet vehicle" />
                      </SelectTrigger>
                      <SelectContent>
                        {vehicles.map((v) => (
                          <SelectItem key={v.id} value={v.id}>
                            {v.plateNumber} - {v.make} {v.model} ({v.fuelCapacity}L)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="form-grid-2">
                    <div className="form-row">
                      <label>Date</label>
                      <input
                        type="date"
                        className="form-input"
                        value={fuelForm.date}
                        onChange={(e) => setFuelForm((prev) => ({ ...prev, date: e.target.value }))}
                        required
                      />
                    </div>
                    <div className="form-row">
                      <label>
                        Liters Filled
                        {selectedVehicle ? ` (Max ${selectedVehicle.fuelCapacity}L)` : ''}
                      </label>
                      <input
                        type="number"
                        min="0.1"
                        step="0.01"
                        placeholder="e.g. 50"
                        className="form-input"
                        value={fuelForm.liters || ''}
                        onChange={(e) => {
                          const litersVal = Number(e.target.value);
                          setFuelForm((prev) => ({
                            ...prev,
                            liters: litersVal,
                            cost: !manualCostEdited
                              ? Math.round(litersVal * systemSettings.fuelPricePerLiter * 100) / 100
                              : prev.cost,
                          }));
                        }}
                        required
                      />
                    </div>
                  </div>

                  {exceedsTankCapacity && selectedVehicle && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: 'var(--rw-warning-bg)',
                        border: '1px solid rgba(245, 158, 11, 0.35)',
                        color: 'var(--rw-warning-text)',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                      }}
                    >
                      <AlertTriangle style={{ width: '15px', height: '15px', flexShrink: 0 }} />
                      <span>
                        Entered {fuelForm.liters}L exceeds {selectedVehicle.plateNumber}&apos;s tank
                        capacity ({selectedVehicle.fuelCapacity}L).
                      </span>
                    </div>
                  )}

                  <div className="form-grid-2">
                    <div className="form-row">
                      <label>Total Cost (GHS)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Cost in Cedis"
                        className="form-input"
                        value={fuelForm.cost || ''}
                        onChange={(e) => {
                          setManualCostEdited(true);
                          setFuelForm((prev) => ({ ...prev, cost: Number(e.target.value) }));
                        }}
                        required
                      />
                    </div>
                    <div className="form-row">
                      <label>Odometer (km)</label>
                      <input
                        type="number"
                        min="1"
                        placeholder="Odometer reading"
                        className="form-input"
                        value={fuelForm.odometerReading || ''}
                        onChange={(e) =>
                          setFuelForm((prev) => ({
                            ...prev,
                            odometerReading: Number(e.target.value),
                          }))
                        }
                        required
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '12px',
                      background: 'var(--bg-inset)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '10px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <span
                        style={{
                          fontSize: '0.65rem',
                          textTransform: 'uppercase',
                          color: 'var(--text-muted)',
                          fontWeight: 600,
                        }}
                      >
                        Latest Registered Mileage
                      </span>
                      <strong
                        style={{
                          fontSize: '0.9rem',
                          color: 'var(--primary-gold)',
                          marginTop: '3px',
                          display: 'block',
                        }}
                      >
                        {fuelForm.vehicleId
                          ? getOdometerStats(fuelForm.vehicleId).currentOdometer.toLocaleString()
                          : 0}{' '}
                        km
                      </strong>
                    </div>
                    {selectedVehicle && (
                      <div style={{ textAlign: 'right' }}>
                        <span
                          style={{
                            fontSize: '0.65rem',
                            textTransform: 'uppercase',
                            color: 'var(--text-muted)',
                            fontWeight: 600,
                          }}
                        >
                          Tank Capacity
                        </span>
                        <strong style={{ fontSize: '0.88rem', color: 'var(--text-title)', display: 'block', marginTop: '3px' }}>
                          {selectedVehicle.fuelCapacity} L
                        </strong>
                      </div>
                    )}
                  </div>

                  <button type="submit" disabled={submitting} className="btn btn-primary" style={{ width: '100%' }}>
                    {submitting ? 'Saving...' : 'Submit Fuel Log'}
                  </button>
                </form>
              )}
            </div>

            {/* Fuel efficiency Bar Chart */}
            <div
              className="glass-panel"
              style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
            >
              <div className="panel-header">
                <div className="panel-title">
                  <TrendingUp style={{ height: '20px', width: '20px', color: 'var(--primary-gold)' }} />
                  <div>
                    <h4>Vehicle Fuel Efficiency Benchmark</h4>
                    <p>Fuel consumption rate in L/100km. Lower is more efficient.</p>
                  </div>
                </div>
                {anomalyCount > 0 && (
                  <span className="badge badge-out">
                    <AlertTriangle style={{ width: '12px', height: '12px' }} />
                    {anomalyCount} Anomal{anomalyCount === 1 ? 'y' : 'ies'}
                  </span>
                )}
              </div>

              <div className="chart-body-wrapper">
                {vehicles.map((v) => {
                  const stats = getOdometerStats(v.id);
                  const displayVal = stats.efficiency ? stats.efficiency : 0;
                  const barHeight = Math.min((displayVal / 20) * 128, 128);
                  const barColorClass =
                    displayVal === 0
                      ? 'good'
                      : displayVal <= 10
                      ? 'good'
                      : displayVal <= 15
                      ? 'warning'
                      : 'bad';

                  return (
                    <div key={v.id} className="chart-bar-column">
                      <div className="chart-bar-value-label">
                        {displayVal ? displayVal.toFixed(1) : 'N/A'}
                      </div>

                      <div className="chart-bar-track">
                        {displayVal > 0 ? (
                          <div
                            className={`chart-bar-fill ${barColorClass}`}
                            style={{ height: `${barHeight}px` }}
                          />
                        ) : (
                          <div style={{ width: '100%', background: 'var(--border-color)', height: '2px' }} />
                        )}
                      </div>

                      <span className="chart-bar-label" title={v.plateNumber}>
                        {v.plateNumber}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="chart-legend">
                <span>&bull; Optimal: &lt; 10 L/100km (Green)</span>
                <span>&bull; Moderate: 10 - 15 L/100km (Amber)</span>
                <span>&bull; Heavy: &gt; 15 L/100km (Red)</span>
              </div>
            </div>
          </div>

          {/* FUEL HISTORY TABLE */}
          <div className="glass-panel">
            <div className="panel-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
              <div className="panel-title">
                <div>
                  <h4>Fuel Fill-up Registry &amp; Reconciliation</h4>
                  <p>Flags consumption spikes (&gt;35% above vehicle average or &gt;30 L/100km) and tank over-fills</p>
                </div>
              </div>

              <div className="search-filter-group">
                <div className="search-input-wrapper" style={{ width: '190px' }}>
                  <Search className="search-icon" style={{ height: '14px', width: '14px', top: '10px' }} />
                  <input
                    type="text"
                    placeholder="Filter plate or date..."
                    className="form-input"
                    style={{ padding: '8px 12px 8px 32px', fontSize: '0.75rem' }}
                    value={fuelSearch}
                    onChange={(e) => setFuelSearch(e.target.value)}
                  />
                </div>

                <Select value={vehicleFilter} onValueChange={setVehicleFilter}>
                  <SelectTrigger style={{ width: '175px', fontSize: '0.75rem' }}>
                    <SelectValue placeholder="All Vehicles" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All">All Vehicles</SelectItem>
                    {vehicles.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.plateNumber}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <input
                    type="date"
                    className="form-input"
                    style={{ width: '138px', fontSize: '0.74rem', padding: '7px 9px' }}
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    title="Date From"
                  />
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>to</span>
                  <input
                    type="date"
                    className="form-input"
                    style={{ width: '138px', fontSize: '0.74rem', padding: '7px 9px' }}
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    title="Date To"
                  />
                </div>
              </div>
            </div>

            <div className="table-container">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Vehicle Plate</th>
                    <th>Liters Filled</th>
                    <th>Fuel Cost (GHS)</th>
                    <th>Odometer</th>
                    <th>Cost/L</th>
                    <th>Segment Rate</th>
                    <th>Reconciliation</th>
                    {canWrite && <th style={{ textAlign: 'right' }}>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {paginatedFuel.map((log) => {
                    const unit = vehicles.find((v) => v.id === log.vehicleId);
                    const costPerLiter = log.liters > 0 ? (log.cost / log.liters).toFixed(2) : '0.00';
                    const analysis = fuelLogAnalysis.get(log.id);

                    return (
                      <tr key={log.id}>
                        <td style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{log.date}</td>
                        <td>
                          <strong style={{ color: 'var(--text-title)' }}>
                            {unit ? unit.plateNumber : 'Unknown'}
                          </strong>
                          <p style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                            {unit?.make} {unit?.model}
                          </p>
                        </td>
                        <td>{log.liters} L</td>
                        <td style={{ fontWeight: 650, color: 'var(--text-title)' }}>
                          {log.cost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} GHS
                        </td>
                        <td>{log.odometerReading.toLocaleString()} km</td>
                        <td style={{ color: 'var(--text-muted)' }}>{costPerLiter} GHS/L</td>
                        <td style={{ fontSize: '0.78rem' }}>
                          {analysis?.segmentL100 !== null && analysis?.segmentL100 !== undefined
                            ? `${analysis.segmentL100.toFixed(1)} L/100km`
                            : '—'}
                        </td>
                        <td>
                          {analysis?.isAnomaly ? (
                            <span
                              className="badge badge-out"
                              title={analysis.anomalyReason}
                            >
                              <AlertTriangle style={{ width: '11px', height: '11px' }} />
                              {analysis.exceedsTank ? 'Over Tank' : 'Anomaly'}
                            </span>
                          ) : (
                            <span className="badge badge-active">Normal</span>
                          )}
                        </td>
                        {canWrite && (
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: '6px' }}>
                              <button
                                type="button"
                                className="card-action-btn"
                                title="Edit fuel log"
                                onClick={() => {
                                  setEditingFuel(log);
                                  setEditForm({
                                    vehicleId: log.vehicleId,
                                    date: log.date,
                                    liters: log.liters,
                                    cost: log.cost,
                                    odometerReading: log.odometerReading,
                                  });
                                }}
                              >
                                <Edit3 style={{ width: '13px', height: '13px' }} />
                              </button>
                              <button
                                type="button"
                                className="card-action-btn delete"
                                title="Delete fuel log"
                                onClick={() => setDeletingFuel(log)}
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

            {filteredFuel.length === 0 ? (
              <p style={{ textAlign: 'center', padding: '24px 0', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                No fuel fill-up events match the selected filters.
              </p>
            ) : (
              <Pagination
                totalItems={filteredFuel.length}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
                itemLabel="fuel logs"
              />
            )}
          </div>
        </div>
      </div>

      {/* EDIT FUEL MODAL */}
      {editingFuel && (
        <div className="modal-overlay no-print" onClick={() => setEditingFuel(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Edit Fuel Fill-up Log</h3>
              <button
                type="button"
                onClick={() => setEditingFuel(null)}
                className="modal-close-btn"
              >
                <X style={{ width: '18px', height: '18px' }} />
              </button>
            </div>

            <form
              onSubmit={handleSaveEditFuel}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div className="form-row">
                <label>Vehicle</label>
                <Select
                  value={editForm.vehicleId}
                  onValueChange={(val) => setEditForm((prev) => ({ ...prev, vehicleId: val }))}
                >
                  <SelectTrigger>
                    <SelectValue />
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

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={editForm.date}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, date: e.target.value }))}
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Liters Filled</label>
                  <input
                    type="number"
                    min="0.1"
                    step="0.01"
                    className="form-input"
                    value={editForm.liters}
                    onChange={(e) =>
                      setEditForm((prev) => ({ ...prev, liters: Number(e.target.value) }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Total Cost (GHS)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="form-input"
                    value={editForm.cost}
                    onChange={(e) =>
                      setEditForm((prev) => ({ ...prev, cost: Number(e.target.value) }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Odometer (km)</label>
                  <input
                    type="number"
                    min="1"
                    className="form-input"
                    value={editForm.odometerReading}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        odometerReading: Number(e.target.value),
                      }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setEditingFuel(null)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn btn-primary">
                  {submitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* OVER TANK CAPACITY CONFIRMATION */}
      <ConfirmModal
        isOpen={pendingOverCapacitySubmit}
        title="Fuel Quantity Exceeds Tank Capacity"
        description={`You entered ${fuelForm.liters}L, which exceeds ${selectedVehicle?.plateNumber}'s rated tank capacity of ${selectedVehicle?.fuelCapacity}L. This log will be flagged as a fuel anomaly. Do you still want to record it?`}
        confirmLabel="Log & Flag Anomaly"
        variant="primary"
        loading={submitting}
        onConfirm={commitFuelLog}
        onCancel={() => setPendingOverCapacitySubmit(false)}
      />

      {/* DELETE FUEL LOG CONFIRMATION */}
      <ConfirmModal
        isOpen={Boolean(deletingFuel)}
        title="Delete Fuel Log?"
        description={`Are you sure you want to delete the fuel log (${deletingFuel?.liters}L / ${deletingFuel?.cost} GHS on ${deletingFuel?.date})?`}
        confirmLabel="Delete Fuel Log"
        variant="danger"
        loading={submitting}
        onConfirm={handleConfirmDeleteFuel}
        onCancel={() => setDeletingFuel(null)}
      />
    </>
  );
}
