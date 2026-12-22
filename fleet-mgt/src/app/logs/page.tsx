'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  ChevronRight,
  Search,
  Filter,
  Wrench,
  Fuel,
  User,
  MapPin,
  Navigation,
  ShieldCheck,
} from 'lucide-react';
import { useFleet } from '@/context/FleetContext';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Pagination } from '@/components/ui/pagination';

type VehicleLogTab = 'maintenance' | 'fuel' | 'assignment' | 'trips';

export default function LogsPage() {
  const { vehicles, maintenanceLogs, fuelLogs, assignmentLogs, tripLogs, auditLogs, stations } =
    useFleet();

  const [viewMode, setViewMode] = useState<'units' | 'audit'>('units');

  // Search & Filter States
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [stationFilter, setStationFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Accordion Expand/Collapse States
  const [expandedVehicleIds, setExpandedVehicleIds] = useState<string[]>([]);
  const [vehicleTab, setVehicleTab] = useState<Record<string, VehicleLogTab>>({});

  const toggleExpand = (vehicleId: string) => {
    setExpandedVehicleIds((prev) =>
      prev.includes(vehicleId) ? prev.filter((id) => id !== vehicleId) : [...prev, vehicleId]
    );
    if (!vehicleTab[vehicleId]) {
      setVehicleTab((prev) => ({ ...prev, [vehicleId]: 'maintenance' }));
    }
  };

  const setTab = (vehicleId: string, tab: VehicleLogTab) => {
    setVehicleTab((prev) => ({ ...prev, [vehicleId]: tab }));
  };

  const inDateRange = (dateStr?: string) => {
    if (!dateStr) return true;
    const d = dateStr.slice(0, 10);
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    return true;
  };

  const filteredVehicles = useMemo(() => {
    const q = vehicleSearch.trim().toLowerCase();
    return vehicles.filter((v) => {
      const matchesSearch =
        !q ||
        v.plateNumber.toLowerCase().includes(q) ||
        v.make.toLowerCase().includes(q) ||
        v.model.toLowerCase().includes(q) ||
        v.currentDriver.toLowerCase().includes(q);
      const matchesStation = stationFilter === 'All' || v.stationId === stationFilter;
      const matchesStatus = statusFilter === 'All' || v.status === statusFilter;
      return matchesSearch && matchesStation && matchesStatus;
    });
  }, [vehicles, vehicleSearch, stationFilter, statusFilter]);

  const filteredAuditLogs = useMemo(() => {
    const q = vehicleSearch.trim().toLowerCase();
    return auditLogs.filter((a) => {
      const matchesQ =
        !q ||
        a.actorUsername.toLowerCase().includes(q) ||
        a.action.toLowerCase().includes(q) ||
        a.entityType.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q);
      return matchesQ && inDateRange(a.createdAt);
    });
  }, [auditLogs, vehicleSearch, dateFrom, dateTo]);

  useEffect(() => {
    setPage(1);
  }, [viewMode, vehicleSearch, stationFilter, statusFilter, dateFrom, dateTo]);

  const paginatedVehicles = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredVehicles.slice(start, start + pageSize);
  }, [filteredVehicles, page, pageSize]);

  const paginatedAudit = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredAuditLogs.slice(start, start + pageSize);
  }, [filteredAuditLogs, page, pageSize]);

  const getLogCounts = (vehicleId: string) => {
    const maintCount = maintenanceLogs.filter(
      (log) => log.vehicleId === vehicleId && inDateRange(log.serviceDate)
    ).length;
    const fuelCount = fuelLogs.filter(
      (log) => log.vehicleId === vehicleId && inDateRange(log.date)
    ).length;
    const assignmentCount = assignmentLogs.filter(
      (log) => log.vehicleId === vehicleId && inDateRange(log.date)
    ).length;
    const tripCount = tripLogs.filter(
      (log) => log.vehicleId === vehicleId && inDateRange(log.departureTime)
    ).length;
    return {
      maintCount,
      fuelCount,
      assignmentCount,
      tripCount,
      total: maintCount + fuelCount + assignmentCount + tripCount,
    };
  };

  return (
    <div className="view-container">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }} className="no-print">
        {/* Search, Mode Switch & Filter Toolbar */}
        <div className="glass-panel toolbar" style={{ flexWrap: 'wrap' }}>
          <div className="search-filter-group">
            <div className="tab-switch-group">
              <button
                type="button"
                className={`tab-switch-btn ${viewMode === 'units' ? 'active' : ''}`}
                onClick={() => setViewMode('units')}
              >
                <Wrench style={{ width: '14px', height: '14px' }} />
                Unit Activity Logs
              </button>
              <button
                type="button"
                className={`tab-switch-btn ${viewMode === 'audit' ? 'active' : ''}`}
                onClick={() => setViewMode('audit')}
              >
                <ShieldCheck style={{ width: '14px', height: '14px' }} />
                Audit Trail ({auditLogs.length})
              </button>
            </div>

            <div className="search-input-wrapper">
              <Search className="search-icon" style={{ height: '16px', width: '16px' }} />
              <input
                type="text"
                placeholder={
                  viewMode === 'units'
                    ? 'Search plate, model, driver...'
                    : 'Search user, action, summary...'
                }
                className="form-input"
                value={vehicleSearch}
                onChange={(e) => setVehicleSearch(e.target.value)}
              />
            </div>

            {viewMode === 'units' && (
              <>
                <div className="filter-select-wrapper">
                  <Filter style={{ height: '14px', width: '14px' }} />
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger style={{ fontSize: '0.78rem', width: '150px' }}>
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="All">All Statuses</SelectItem>
                      <SelectItem value="Active">Active</SelectItem>
                      <SelectItem value="In Service">In Service</SelectItem>
                      <SelectItem value="Maintenance">Maintenance</SelectItem>
                      <SelectItem value="Out of Service">Out of Service</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <Select value={stationFilter} onValueChange={setStationFilter}>
                  <SelectTrigger style={{ fontSize: '0.78rem', width: '185px' }}>
                    <SelectValue placeholder="All Stations" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All">All Stations Depot</SelectItem>
                    {stations.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <input
                type="date"
                className="form-input"
                style={{ width: '138px', fontSize: '0.74rem', padding: '7px 9px' }}
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                title="From Date"
              />
              <span style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>to</span>
              <input
                type="date"
                className="form-input"
                style={{ width: '138px', fontSize: '0.74rem', padding: '7px 9px' }}
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                title="To Date"
              />
            </div>
          </div>
        </div>

        {/* MODE 1: UNIT ACCORDION LOGS */}
        {viewMode === 'units' ? (
          <div className="glass-panel" style={{ padding: '20px' }}>
            <div className="table-container">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th style={{ width: '50px', textAlign: 'center' }} />
                    <th>Vehicle Plate</th>
                    <th>Brand &amp; Model</th>
                    <th>Depot Station</th>
                    <th>Active Operator</th>
                    <th style={{ textAlign: 'center' }}>Logs Record Count</th>
                    <th>Current Status</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedVehicles.map((vehicle) => {
                    const isExpanded = expandedVehicleIds.includes(vehicle.id);
                    const activeVehicleTab = vehicleTab[vehicle.id] || 'maintenance';
                    const counts = getLogCounts(vehicle.id);
                    const vehicleMaintLogs = maintenanceLogs
                      .filter((log) => log.vehicleId === vehicle.id && inDateRange(log.serviceDate))
                      .sort((a, b) => b.serviceDate.localeCompare(a.serviceDate));
                    const vehicleFuelLogs = fuelLogs
                      .filter((log) => log.vehicleId === vehicle.id && inDateRange(log.date))
                      .sort((a, b) => b.date.localeCompare(a.date));
                    const vehicleAssignmentLogs = assignmentLogs
                      .filter((log) => log.vehicleId === vehicle.id && inDateRange(log.date))
                      .sort((a, b) => b.date.localeCompare(a.date));
                    const vehicleTripLogs = tripLogs
                      .filter((log) => log.vehicleId === vehicle.id && inDateRange(log.departureTime))
                      .sort((a, b) => b.departureTime.localeCompare(a.departureTime));

                    return (
                      <React.Fragment key={vehicle.id}>
                        <tr
                          onClick={() => toggleExpand(vehicle.id)}
                          style={{ cursor: 'pointer', transition: 'background 0.2s' }}
                          className={isExpanded ? 'active-row-expanded' : ''}
                        >
                          <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                            <button
                              type="button"
                              className="card-action-btn"
                              aria-label={isExpanded ? 'Collapse row' : 'Expand row'}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                transform: isExpanded ? 'rotate(90deg)' : 'none',
                                transition: 'transform 0.2s',
                              }}
                            >
                              <ChevronRight
                                style={{ height: '18px', width: '18px', color: 'var(--primary-gold)' }}
                              />
                            </button>
                          </td>
                          <td>
                            <strong style={{ color: 'var(--text-title)', fontSize: '0.92rem' }}>
                              {vehicle.plateNumber}
                            </strong>
                          </td>
                          <td style={{ color: 'var(--text-bright)' }}>
                            {vehicle.make} {vehicle.model} ({vehicle.yearOfManufacture})
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <MapPin style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
                              <span>
                                {stations.find((s) => s.id === vehicle.stationId)?.name ||
                                  vehicle.stationId}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <User style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
                              <span>{vehicle.currentDriver}</span>
                            </div>
                          </td>
                          <td style={{ textAlign: 'center', fontWeight: 700, color: 'var(--text-title)' }}>
                            {counts.total} activity log(s)
                          </td>
                          <td>
                            <span
                              className={`badge ${
                                vehicle.status === 'Active'
                                  ? 'badge-active'
                                  : vehicle.status === 'In Service'
                                  ? 'badge-service'
                                  : vehicle.status === 'Maintenance'
                                  ? 'badge-maintenance'
                                  : 'badge-out'
                              }`}
                            >
                              {vehicle.status}
                            </span>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr>
                            <td
                              colSpan={7}
                              style={{
                                background: 'var(--bg-inset)',
                                padding: '24px',
                                borderBottom: '1px solid var(--border-color)',
                              }}
                            >
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                {/* Accordion Tabs */}
                                <div
                                  style={{
                                    display: 'flex',
                                    gap: '10px',
                                    flexWrap: 'wrap',
                                    borderBottom: '1px solid var(--border-color)',
                                    paddingBottom: '10px',
                                  }}
                                >
                                  <button
                                    type="button"
                                    className={`btn ${activeVehicleTab === 'maintenance' ? 'btn-primary' : 'btn-secondary'}`}
                                    style={{ fontSize: '0.78rem', padding: '6px 12px' }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setTab(vehicle.id, 'maintenance');
                                    }}
                                  >
                                    <Wrench style={{ height: '14px', width: '14px' }} />
                                    <span>Maintenance ({counts.maintCount})</span>
                                  </button>

                                  <button
                                    type="button"
                                    className={`btn ${activeVehicleTab === 'fuel' ? 'btn-primary' : 'btn-secondary'}`}
                                    style={{ fontSize: '0.78rem', padding: '6px 12px' }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setTab(vehicle.id, 'fuel');
                                    }}
                                  >
                                    <Fuel style={{ height: '14px', width: '14px' }} />
                                    <span>Fuel Dispatches ({counts.fuelCount})</span>
                                  </button>

                                  <button
                                    type="button"
                                    className={`btn ${activeVehicleTab === 'trips' ? 'btn-primary' : 'btn-secondary'}`}
                                    style={{ fontSize: '0.78rem', padding: '6px 12px' }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setTab(vehicle.id, 'trips');
                                    }}
                                  >
                                    <Navigation style={{ height: '14px', width: '14px' }} />
                                    <span>Trip Logbook ({counts.tripCount})</span>
                                  </button>

                                  <button
                                    type="button"
                                    className={`btn ${activeVehicleTab === 'assignment' ? 'btn-primary' : 'btn-secondary'}`}
                                    style={{ fontSize: '0.78rem', padding: '6px 12px' }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setTab(vehicle.id, 'assignment');
                                    }}
                                  >
                                    <User style={{ height: '14px', width: '14px' }} />
                                    <span>Assignments ({counts.assignmentCount})</span>
                                  </button>
                                </div>

                                {/* Maintenance Tab */}
                                {activeVehicleTab === 'maintenance' && (
                                  <div>
                                    {vehicleMaintLogs.length === 0 ? (
                                      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                        No maintenance logs found for this unit in the selected range.
                                      </p>
                                    ) : (
                                      <div className="table-container">
                                        <table className="custom-table" style={{ fontSize: '0.8rem' }}>
                                          <thead>
                                            <tr>
                                              <th>Date</th>
                                              <th>Service Operation</th>
                                              <th>Cost (GHS)</th>
                                              <th>Replaced Parts</th>
                                              <th>Notes</th>
                                              <th>Status</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {vehicleMaintLogs.map((log) => (
                                              <tr key={log.id}>
                                                <td>{log.serviceDate}</td>
                                                <td>
                                                  <strong style={{ color: 'var(--text-title)' }}>
                                                    {log.serviceType}
                                                  </strong>
                                                </td>
                                                <td style={{ fontWeight: 600 }}>
                                                  {log.cost.toLocaleString()} GHS
                                                </td>
                                                <td>
                                                  {log.partsReplaced.length === 0 ? (
                                                    <span style={{ color: 'var(--text-muted)' }}>None</span>
                                                  ) : (
                                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                                      {log.partsReplaced.map((part, idx) => (
                                                        <span
                                                          key={idx}
                                                          style={{
                                                            fontSize: '0.68rem',
                                                            background: 'rgba(var(--primary-gold-rgb), 0.1)',
                                                            border: '1px solid rgba(var(--primary-gold-rgb), 0.2)',
                                                            padding: '1px 6px',
                                                            borderRadius: '4px',
                                                            color: 'var(--primary-gold)',
                                                          }}
                                                        >
                                                          {part}
                                                        </span>
                                                      ))}
                                                    </div>
                                                  )}
                                                </td>
                                                <td style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>
                                                  {log.notes || 'N/A'}
                                                </td>
                                                <td>
                                                  <span
                                                    className={`badge ${
                                                      log.status === 'Completed'
                                                        ? 'badge-active'
                                                        : 'badge-maintenance'
                                                    }`}
                                                  >
                                                    {log.status}
                                                  </span>
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {/* Fuel Tab */}
                                {activeVehicleTab === 'fuel' && (
                                  <div>
                                    {vehicleFuelLogs.length === 0 ? (
                                      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                        No fuel fill-up logs registered for this unit.
                                      </p>
                                    ) : (
                                      <div className="table-container">
                                        <table className="custom-table" style={{ fontSize: '0.8rem' }}>
                                          <thead>
                                            <tr>
                                              <th>Date</th>
                                              <th>Liters Filled</th>
                                              <th>Cost (GHS)</th>
                                              <th>Odometer Reading</th>
                                              <th>Cost/Liter</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {vehicleFuelLogs.map((log) => {
                                              const costPerL =
                                                log.liters > 0 ? (log.cost / log.liters).toFixed(2) : '0.00';
                                              return (
                                                <tr key={log.id}>
                                                  <td>{log.date}</td>
                                                  <td style={{ fontWeight: 600 }}>{log.liters} Liters</td>
                                                  <td style={{ fontWeight: 600, color: 'var(--text-title)' }}>
                                                    {log.cost.toLocaleString()} GHS
                                                  </td>
                                                  <td>{log.odometerReading.toLocaleString()} km</td>
                                                  <td style={{ color: 'var(--text-muted)' }}>
                                                    {costPerL} GHS/L
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {/* Trips Tab */}
                                {activeVehicleTab === 'trips' && (
                                  <div>
                                    {vehicleTripLogs.length === 0 ? (
                                      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                        No trip dispatches logged for this unit.
                                      </p>
                                    ) : (
                                      <div className="table-container">
                                        <table className="custom-table" style={{ fontSize: '0.8rem' }}>
                                          <thead>
                                            <tr>
                                              <th>Departure</th>
                                              <th>Driver</th>
                                              <th>Route</th>
                                              <th>Purpose</th>
                                              <th>Distance</th>
                                              <th>Status</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {vehicleTripLogs.map((t) => (
                                              <tr key={t.id}>
                                                <td>{t.departureTime.replace('T', ' ')}</td>
                                                <td style={{ fontWeight: 600 }}>{t.driverName}</td>
                                                <td>
                                                  {t.origin} &rarr; {t.destination}
                                                </td>
                                                <td style={{ color: 'var(--text-muted)' }}>{t.purpose}</td>
                                                <td>
                                                  {t.distanceKm !== undefined
                                                    ? `${t.distanceKm.toLocaleString()} km`
                                                    : '—'}
                                                </td>
                                                <td>
                                                  <span
                                                    className={`badge ${
                                                      t.status === 'Completed'
                                                        ? 'badge-active'
                                                        : 'badge-service'
                                                    }`}
                                                  >
                                                    {t.status}
                                                  </span>
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {/* Assignments Tab */}
                                {activeVehicleTab === 'assignment' && (
                                  <div>
                                    {vehicleAssignmentLogs.length === 0 ? (
                                      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                        No assignment logs registered for this unit.
                                      </p>
                                    ) : (
                                      <div className="table-container">
                                        <table className="custom-table" style={{ fontSize: '0.8rem' }}>
                                          <thead>
                                            <tr>
                                              <th>Date</th>
                                              <th>Assigned Operator</th>
                                              <th>Depot Station</th>
                                              <th>Notes</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {vehicleAssignmentLogs.map((log) => (
                                              <tr key={log.id}>
                                                <td>{log.date}</td>
                                                <td style={{ fontWeight: 600 }}>
                                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                    <User style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
                                                    <span>{log.driverName}</span>
                                                  </div>
                                                </td>
                                                <td>
                                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                    <MapPin style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
                                                    <span>
                                                      {stations.find((s) => s.id === log.stationId)?.name ||
                                                        log.stationId}
                                                    </span>
                                                  </div>
                                                </td>
                                                <td style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>
                                                  {log.notes || 'N/A'}
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}

                  {filteredVehicles.length === 0 && (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                        No registry entries found matching your search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              totalItems={filteredVehicles.length}
              page={page}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              itemLabel="vehicles"
            />
          </div>
        ) : (
          /* MODE 2: AUDIT LOGS */
          <div className="glass-panel" style={{ padding: '20px' }}>
            <div className="table-container">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Actor</th>
                    <th>Role</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Summary</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedAudit.map((entry) => (
                    <tr key={entry.id}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.76rem' }}>
                        {entry.createdAt.replace('T', ' ').slice(0, 19)}
                      </td>
                      <td style={{ fontWeight: 600, color: 'var(--text-title)' }}>
                        {entry.actorUsername}
                      </td>
                      <td>
                        <span className="badge badge-service">{entry.actorRole}</span>
                      </td>
                      <td style={{ fontFamily: 'monospace', fontSize: '0.74rem', color: 'var(--primary-gold)' }}>
                        {entry.action}
                      </td>
                      <td style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        {entry.entityType} #{entry.entityId}
                      </td>
                      <td style={{ fontSize: '0.78rem' }}>{entry.summary}</td>
                    </tr>
                  ))}

                  {filteredAuditLogs.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                        No audit trail entries recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              totalItems={filteredAuditLogs.length}
              page={page}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              itemLabel="audit entries"
            />
          </div>
        )}
      </div>
    </div>
  );
}
