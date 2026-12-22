'use client';

import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Download, Printer, FileText, BarChart3 } from 'lucide-react';
import { useFleet } from '@/context/FleetContext';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LogoSpinner } from '@/components/ui/logo-spinner';
import { useToast } from '@/components/ui/toast';
import { todayISO } from '@/lib/dates';
import { downloadCsv } from '@/lib/csv';

const MONTHS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

function ReportsPageContent() {
  const toast = useToast();
  const { vehicles, fuelLogs, maintenanceLogs, stations, systemSettings } = useFleet();
  const searchParams = useSearchParams();
  const vParam = searchParams.get('vId');

  const today = todayISO();
  const currentYearStr = today.slice(0, 4);

  // Report Mode & Filters
  const [reportMode, setReportMode] = useState<'unit' | 'fleet'>('unit');
  const [reportVehicleId, setReportVehicleId] = useState<string>('');
  const [reportYear, setReportYear] = useState<string>(currentYearStr); // 'ALL' or 'YYYY'
  const [reportMonth, setReportMonth] = useState<string>('ALL'); // 'ALL' or '01'..'12'

  const availableYears = useMemo(() => {
    const yearSet = new Set<string>([currentYearStr, String(Number(currentYearStr) - 1), '2026']);
    fuelLogs.forEach((f) => {
      const y = f.date?.slice(0, 4);
      if (y && /^\d{4}$/.test(y)) yearSet.add(y);
    });
    maintenanceLogs.forEach((m) => {
      const y = m.serviceDate?.slice(0, 4);
      if (y && /^\d{4}$/.test(y)) yearSet.add(y);
    });
    return Array.from(yearSet).sort((a, b) => Number(b) - Number(a));
  }, [fuelLogs, maintenanceLogs, currentYearStr]);

  // Dynamically initialize vehicle selection (no hardcoded '1')
  useEffect(() => {
    if (vParam && vehicles.some((v) => v.id === vParam)) {
      setReportVehicleId(vParam);
      setReportMode('unit');
    } else if (!reportVehicleId && vehicles.length > 0) {
      setReportVehicleId(vehicles[0].id);
    }
  }, [vParam, vehicles, reportVehicleId]);

  const matchesPeriod = (dateStr: string) => {
    if (reportYear === 'ALL') return true;
    if (reportMonth === 'ALL') return dateStr.startsWith(reportYear);
    return dateStr.startsWith(`${reportYear}-${reportMonth}`);
  };

  const periodLabel = useMemo(() => {
    if (reportYear === 'ALL') return 'All Time';
    if (reportMonth === 'ALL') return `Full Year ${reportYear}`;
    const mName = MONTHS.find((m) => m.value === reportMonth)?.label || reportMonth;
    return `${mName} ${reportYear}`;
  }, [reportYear, reportMonth]);

  const periodSlug = useMemo(() => {
    if (reportYear === 'ALL') return 'All_Time';
    if (reportMonth === 'ALL') return `${reportYear}_Full_Year`;
    return `${reportYear}-${reportMonth}`;
  }, [reportYear, reportMonth]);

  // Fuel Efficiency calculations helper
  const getOdometerStats = (vId: string) => {
    const logs = fuelLogs.filter((f) => f.vehicleId === vId && matchesPeriod(f.date));
    const liters = logs.reduce((sum, l) => sum + l.liters, 0);
    const cost = logs.reduce((sum, l) => sum + l.cost, 0);

    const sortedAll = [...fuelLogs]
      .filter((f) => f.vehicleId === vId)
      .sort((a, b) => a.odometerReading - b.odometerReading);
    const vehicle = vehicles.find((v) => v.id === vId);
    const currentMil =
      sortedAll.length > 0
        ? sortedAll[sortedAll.length - 1].odometerReading
        : vehicle
        ? vehicle.baseMileage
        : 0;

    if (logs.length === 0) {
      return { distance: 0, liters: 0, cost: 0, efficiency: 0, currentOdometer: currentMil, fillupCount: 0 };
    }

    const sortedPeriod = [...logs].sort((a, b) => a.odometerReading - b.odometerReading);
    const minOdo = sortedPeriod[0].odometerReading;
    const maxOdo = sortedPeriod[sortedPeriod.length - 1].odometerReading;

    const firstPeriodIndex = sortedAll.findIndex((f) => f.id === sortedPeriod[0].id);
    const prevOdo =
      firstPeriodIndex > 0
        ? sortedAll[firstPeriodIndex - 1].odometerReading
        : vehicle
        ? vehicle.baseMileage
        : minOdo;
    const distance = Math.max(0, maxOdo - prevOdo);
    const efficiency = distance > 0 && liters > 0 ? (liters * 100) / distance : 0;

    return { distance, liters, cost, efficiency, currentOdometer: currentMil, fillupCount: logs.length };
  };

  // Individual Vehicle Report Data
  const compiledReportData = useMemo(() => {
    const vehicle = vehicles.find((v) => v.id === reportVehicleId);
    if (!vehicle) return null;

    const stats = getOdometerStats(reportVehicleId);
    const periodMaint = maintenanceLogs.filter(
      (log) => log.vehicleId === reportVehicleId && matchesPeriod(log.serviceDate)
    );
    const completedMaint = periodMaint.filter((m) => m.status === 'Completed');
    const openMaint = periodMaint.filter((m) => m.status !== 'Completed');

    const partsMap: Record<string, number> = {};
    completedMaint.forEach((log) => {
      log.partsReplaced.forEach((p) => {
        if (p.trim()) partsMap[p] = (partsMap[p] || 0) + 1;
      });
    });
    const monthParts = Object.entries(partsMap).map(([partName, count]) => ({ partName, count }));

    const avgRatePerLiter =
      stats.liters > 0 ? stats.cost / stats.liters : systemSettings.fuelPricePerLiter;

    return {
      vehicle,
      stats,
      avgRatePerLiter,
      periodMaint,
      completedMaint,
      openMaint,
      monthParts,
    };
  }, [vehicles, fuelLogs, maintenanceLogs, reportVehicleId, reportYear, reportMonth, systemSettings.fuelPricePerLiter]);

  // Fleet-Wide TCO & Depot Summary Data
  const fleetTcoData = useMemo(() => {
    const vehicleRows = vehicles.map((v) => {
      const fStats = getOdometerStats(v.id);
      const maintCompletedCost = maintenanceLogs
        .filter((m) => m.vehicleId === v.id && m.status === 'Completed' && matchesPeriod(m.serviceDate))
        .reduce((sum, m) => sum + m.cost, 0);
      const maintPendingCost = maintenanceLogs
        .filter((m) => m.vehicleId === v.id && m.status !== 'Completed' && matchesPeriod(m.serviceDate))
        .reduce((sum, m) => sum + m.cost, 0);
      const combinedCost = fStats.cost + maintCompletedCost;
      const costPerKm = fStats.distance > 0 ? combinedCost / fStats.distance : 0;

      return {
        vehicle: v,
        stationName: stations.find((s) => s.id === v.stationId)?.name || v.stationId,
        distance: fStats.distance,
        liters: fStats.liters,
        fuelCost: fStats.cost,
        maintCompletedCost,
        maintPendingCost,
        combinedCost,
        costPerKm,
      };
    });

    const totalFuelCost = vehicleRows.reduce((s, r) => s + r.fuelCost, 0);
    const totalMaintCost = vehicleRows.reduce((s, r) => s + r.maintCompletedCost, 0);
    const totalPendingMaintCost = vehicleRows.reduce((s, r) => s + r.maintPendingCost, 0);
    const combinedOperatingCost = totalFuelCost + totalMaintCost;
    const totalDistance = vehicleRows.reduce((s, r) => s + r.distance, 0);
    const avgCostPerKm = totalDistance > 0 ? combinedOperatingCost / totalDistance : 0;

    const depotSummary = stations.map((st) => {
      const rows = vehicleRows.filter((r) => r.vehicle.stationId === st.id);
      const fuelCost = rows.reduce((s, r) => s + r.fuelCost, 0);
      const maintCost = rows.reduce((s, r) => s + r.maintCompletedCost, 0);
      const dist = rows.reduce((s, r) => s + r.distance, 0);
      const tco = fuelCost + maintCost;
      return {
        station: st,
        unitCount: rows.length,
        distance: dist,
        fuelCost,
        maintCost,
        tco,
        costPerKm: dist > 0 ? tco / dist : 0,
      };
    });

    return {
      totalFuelCost,
      totalMaintCost,
      totalPendingMaintCost,
      combinedOperatingCost,
      totalDistance,
      avgCostPerKm,
      depotSummary,
      vehicleRows: [...vehicleRows].sort((a, b) => b.combinedCost - a.combinedCost),
    };
  }, [vehicles, stations, fuelLogs, maintenanceLogs, reportYear, reportMonth]);

  // CSV Export (Blob + Formula-injection neutralized + Explicit Maintenance Status separation)
  const handleExportCSV = () => {
    if (reportMode === 'fleet') {
      const rows: unknown[][] = [
        ['DVLA FLEET MANAGEMENT SYSTEM - FLEET-WIDE TCO & DEPOT SUMMARY'],
        ['Report Period', periodLabel],
        ['Generated Date', today],
        [],
        ['EXECUTIVE TCO TOTALS', 'VALUE'],
        ['Total Fuel Cost (GHS)', fleetTcoData.totalFuelCost.toFixed(2)],
        ['Total Completed Maintenance Cost (GHS)', fleetTcoData.totalMaintCost.toFixed(2)],
        ['Open/Pending Maintenance Estimates (GHS)', fleetTcoData.totalPendingMaintCost.toFixed(2)],
        ['Combined Operating Cost (GHS)', fleetTcoData.combinedOperatingCost.toFixed(2)],
        ['Total Fleet Distance (km)', fleetTcoData.totalDistance],
        ['Average Operating Cost per km (GHS/km)', fleetTcoData.avgCostPerKm.toFixed(2)],
        [],
        ['DEPOT BREAKDOWN'],
        ['Depot Name', 'Code', 'Units', 'Distance (km)', 'Fuel Cost (GHS)', 'Maintenance Cost (GHS)', 'Combined TCO (GHS)', 'Avg GHS/km'],
        ...fleetTcoData.depotSummary.map((d) => [
          d.station.name,
          d.station.code,
          d.unitCount,
          d.distance,
          d.fuelCost.toFixed(2),
          d.maintCost.toFixed(2),
          d.tco.toFixed(2),
          d.costPerKm.toFixed(2),
        ]),
        [],
        ['UNIT TCO BREAKDOWN'],
        ['Plate Number', 'Make & Model', 'Depot', 'Distance (km)', 'Fuel (L)', 'Fuel Cost (GHS)', 'Completed Maint (GHS)', 'Combined TCO (GHS)', 'GHS/km'],
        ...fleetTcoData.vehicleRows.map((r) => [
          r.vehicle.plateNumber,
          `${r.vehicle.make} ${r.vehicle.model}`,
          r.stationName,
          r.distance,
          r.liters.toFixed(1),
          r.fuelCost.toFixed(2),
          r.maintCompletedCost.toFixed(2),
          r.combinedCost.toFixed(2),
          r.costPerKm.toFixed(2),
        ]),
      ];

      downloadCsv(`DVLA_Fleet_TCO_Summary_${periodSlug}.csv`, rows);
      toast.success(`Exported ${periodLabel} Fleet TCO summary CSV.`, 'Export Complete');
      return;
    }

    if (!compiledReportData) return;
    const { vehicle, stats, completedMaint, openMaint, monthParts } = compiledReportData;

    const rows: unknown[][] = [
      ['DVLA FLEET MANAGEMENT SYSTEM - UNIT PERFORMANCE REPORT'],
      ['Report Period', periodLabel],
      ['Generated Date', today],
      ['Vehicle', `${vehicle.make} ${vehicle.model} (${vehicle.plateNumber})`],
      ['Chassis Number', vehicle.chassisNumber],
      ['Current Station', stations.find((s) => s.id === vehicle.stationId)?.name || vehicle.stationId],
      ['Current Driver', vehicle.currentDriver],
      [],
      ['FUEL STATISTICS SUMMARY'],
      ['Metric', 'Value'],
      ['Total Fuel Consumed (Liters)', `${stats.liters.toFixed(1)} L`],
      ['Total Fuel Cost (GHS)', `${stats.cost.toFixed(2)} GHS`],
      ['Average Fuel Rate (GHS/L)', `${compiledReportData.avgRatePerLiter.toFixed(2)} GHS/L`],
      ['Total Mileage Driven (km)', `${stats.distance} km`],
      ['Fuel Consumption Efficiency', stats.efficiency ? `${stats.efficiency.toFixed(2)} L/100km` : 'N/A'],
      [],
      ['COMPLETED MAINTENANCE WORK'],
      ['Date', 'Service Type', 'Status', 'Cost (GHS)', 'Parts Swapped', 'Notes'],
      ...(completedMaint.length === 0
        ? [['N/A', 'No completed maintenance in this period', 'Completed', '0.00', 'N/A', 'N/A']]
        : completedMaint.map((log) => [
            log.serviceDate,
            log.serviceType,
            log.status,
            log.cost.toFixed(2),
            log.partsReplaced.join('; '),
            log.notes,
          ])),
      [],
      ['PENDING / SCHEDULED / IN-PROGRESS MAINTENANCE'],
      ['Date', 'Service Type', 'Status', 'Estimated Cost (GHS)', 'Parts', 'Notes'],
      ...(openMaint.length === 0
        ? [['N/A', 'No open maintenance items in this period', 'N/A', '0.00', 'N/A', 'N/A']]
        : openMaint.map((log) => [
            log.serviceDate,
            log.serviceType,
            log.status,
            log.cost.toFixed(2),
            log.partsReplaced.join('; '),
            log.notes,
          ])),
      [],
      ['PARTS REPLACEMENT TALLY (COMPLETED)'],
      ['Part Name', 'Times Replaced'],
      ...(monthParts.length === 0
        ? [['N/A', 0]]
        : monthParts.map((p) => [p.partName, p.count])),
    ];

    downloadCsv(`DVLA_Report_${vehicle.plateNumber}_${periodSlug}.csv`, rows);
    toast.success(`Exported ${periodLabel} performance report CSV.`, 'Export Complete');
  };

  return (
    <div className="view-container">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        {/* FILTERING CONTROLS & MODE SWITCHER - Hidden in print */}
        <div className="glass-panel toolbar no-print" style={{ flexWrap: 'wrap' }}>
          <div className="search-filter-group">
            {/* Report Mode Switcher */}
            <div className="tab-switch-group">
              <button
                type="button"
                className={`tab-switch-btn ${reportMode === 'unit' ? 'active' : ''}`}
                onClick={() => setReportMode('unit')}
              >
                <FileText style={{ width: '14px', height: '14px' }} />
                Individual Vehicle
              </button>
              <button
                type="button"
                className={`tab-switch-btn ${reportMode === 'fleet' ? 'active' : ''}`}
                onClick={() => setReportMode('fleet')}
              >
                <BarChart3 style={{ width: '14px', height: '14px' }} />
                Fleet-Wide TCO &amp; Depots
              </button>
            </div>

            {reportMode === 'unit' && (
              <div className="form-row">
                <label style={{ fontSize: '0.65rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 650 }}>
                  Select Vehicle
                </label>
                <Select value={reportVehicleId} onValueChange={setReportVehicleId}>
                  <SelectTrigger style={{ fontSize: '0.75rem', width: '235px' }}>
                    <SelectValue placeholder="Choose vehicle" />
                  </SelectTrigger>
                  <SelectContent>
                    {vehicles.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.plateNumber} &bull; {v.make} {v.model}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="form-row">
              <label style={{ fontSize: '0.65rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 650 }}>
                Select Year / Scope
              </label>
              <Select
                value={reportYear}
                onValueChange={(val) => {
                  setReportYear(val);
                  if (val === 'ALL') setReportMonth('ALL');
                }}
              >
                <SelectTrigger style={{ fontSize: '0.75rem', width: '145px' }}>
                  <SelectValue placeholder="Choose year" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Time</SelectItem>
                  {availableYears.map((yr) => (
                    <SelectItem key={yr} value={yr}>
                      {yr}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="form-row">
              <label style={{ fontSize: '0.65rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 650 }}>
                Select Month
              </label>
              <Select
                value={reportYear === 'ALL' ? 'ALL' : reportMonth}
                onValueChange={setReportMonth}
                disabled={reportYear === 'ALL'}
              >
                <SelectTrigger style={{ fontSize: '0.75rem', width: '180px' }}>
                  <SelectValue placeholder="All Months" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">
                    {reportYear === 'ALL' ? 'All Time' : `All Months (${reportYear})`}
                  </SelectItem>
                  {MONTHS.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label} {reportYear !== 'ALL' ? reportYear : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              type="button"
              onClick={handleExportCSV}
              className="btn btn-secondary"
              disabled={reportMode === 'unit' && !compiledReportData}
            >
              <Download style={{ height: '14px', width: '14px' }} />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="btn btn-primary"
              disabled={reportMode === 'unit' && !compiledReportData}
            >
              <Printer style={{ height: '14px', width: '14px' }} />
              <span>Print Report</span>
            </button>
          </div>
        </div>

        {/* MODE 1: INDIVIDUAL VEHICLE REPORT */}
        {reportMode === 'unit' ? (
          compiledReportData ? (
            <div className="report-card print-area" id="official-report-card">
              {/* DVLA OFFICIAL SEAL & LETTERHEAD (Enlarged framed 74x74px /logo.png) */}
              <div className="report-header">
                <div className="report-brand-area">
                  <div
                    style={{
                      width: '74px',
                      height: '74px',
                      borderRadius: '16px',
                      background: '#ffffff',
                      border: '1px solid rgba(15, 23, 42, 0.1)',
                      boxShadow: '0 4px 14px rgba(15, 23, 42, 0.08)',
                      padding: '0px',
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <img
                      src="/logo.png"
                      alt="DVLA Ghana Logo"
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                        transform: 'scale(1.18)',
                      }}
                    />
                  </div>
                  <div className="report-brand-title">
                    <h2>DRIVER &amp; VEHICLE LICENSING AUTHORITY</h2>
                    <p>Official Unit Performance &amp; Maintenance Certificate</p>
                    <span>Generated Date: {today} &bull; Operational Report Feed</span>
                  </div>
                </div>
                <div className="report-header-meta">
                  <p className="meta-plate">UNIT: {compiledReportData.vehicle.plateNumber}</p>
                  <p>
                    Period:{' '}
                    <strong style={{ color: 'var(--text-title)' }}>{periodLabel}</strong>
                  </p>
                </div>
              </div>

              {/* VEHICLE METADATA CARDS */}
              <div className="report-meta-grid">
                <div className="report-meta-item">
                  <span>Vehicle Details</span>
                  <strong>
                    {compiledReportData.vehicle.make} {compiledReportData.vehicle.model}
                  </strong>
                  <p>Designation: {compiledReportData.vehicle.designation || 'Operational'}</p>
                </div>

                <div className="report-meta-item">
                  <span>Chassis Number</span>
                  <strong style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>
                    {compiledReportData.vehicle.chassisNumber}
                  </strong>
                  <p>
                    Mfg / Purchase: {compiledReportData.vehicle.yearOfManufacture} /{' '}
                    {compiledReportData.vehicle.yearOfPurchase}
                  </p>
                </div>

                <div className="report-meta-item">
                  <span>Assigned Station</span>
                  <strong>
                    {stations.find((s) => s.id === compiledReportData.vehicle.stationId)?.name ||
                      compiledReportData.vehicle.stationId}
                  </strong>
                  <p>
                    Region:{' '}
                    {stations.find((s) => s.id === compiledReportData.vehicle.stationId)?.location}
                  </p>
                </div>

                <div className="report-meta-item">
                  <span>Assigned Operator</span>
                  <strong>{compiledReportData.vehicle.currentDriver}</strong>
                  <p>Status: {compiledReportData.vehicle.status}</p>
                </div>
              </div>

              {/* FUEL CONSUMPTION METRIC TILES */}
              <div>
                <h3 className="report-section-title">I. Fuel Tracking Analysis ({periodLabel})</h3>
                <div className="report-fuel-grid">
                  <div className="report-fuel-tile">
                    <span>Total Distance</span>
                    <h4>{compiledReportData.stats.distance.toLocaleString()} km</h4>
                    <p>Odo: {compiledReportData.stats.currentOdometer.toLocaleString()} km</p>
                  </div>

                  <div className="report-fuel-tile">
                    <span>Fuel Consumed</span>
                    <h4>{compiledReportData.stats.liters.toFixed(1)} Liters</h4>
                    <p>Fillups logged: {compiledReportData.stats.fillupCount}</p>
                  </div>

                  <div className="report-fuel-tile">
                    <span>Fuel Expense</span>
                    <h4>
                      {compiledReportData.stats.cost.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{' '}
                      GHS
                    </h4>
                    <p>
                      {compiledReportData.stats.liters > 0 ? 'Avg rate: ' : 'Configured rate: '}
                      {compiledReportData.avgRatePerLiter.toFixed(2)} GHS/L
                    </p>
                  </div>

                  <div className="report-fuel-tile">
                    <span>Avg Fuel Efficiency</span>
                    <h4>
                      {compiledReportData.stats.efficiency
                        ? `${compiledReportData.stats.efficiency.toFixed(1)} L/100km`
                        : 'N/A'}
                    </h4>
                    <p>
                      {compiledReportData.stats.efficiency
                        ? `${(282.48 / compiledReportData.stats.efficiency).toFixed(1)} MPG`
                        : 'N/A'}
                    </p>
                  </div>
                </div>
              </div>

              {/* MAINTENANCE LOGS SUMMARY */}
              <div>
                <h3 className="report-section-title">II. Maintenance Activities Log</h3>
                {compiledReportData.periodMaint.length === 0 ? (
                  <p
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--text-muted)',
                      fontStyle: 'italic',
                      padding: '12px',
                      background: 'var(--bg-inset)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '8px',
                    }}
                  >
                    No maintenance operations scheduled or completed in this period.
                  </p>
                ) : (
                  <div className="table-container">
                    <table className="custom-table" style={{ fontSize: '0.75rem' }}>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Service Category</th>
                          <th>Cost (GHS)</th>
                          <th>Status</th>
                          <th>Technician Notes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {compiledReportData.periodMaint.map((log) => (
                          <tr key={log.id}>
                            <td>{log.serviceDate}</td>
                            <td>
                              <strong style={{ color: 'var(--text-title)' }}>{log.serviceType}</strong>
                            </td>
                            <td style={{ fontWeight: 650 }}>
                              {log.cost.toLocaleString(undefined, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}{' '}
                              GHS
                            </td>
                            <td>
                              <span
                                className={`badge ${
                                  log.status === 'Completed' ? 'badge-active' : 'badge-maintenance'
                                }`}
                              >
                                {log.status}
                              </span>
                            </td>
                            <td style={{ color: 'var(--text-muted)' }}>{log.notes}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* PARTS REPLACED SUMMARY */}
              <div>
                <h3 className="report-section-title">III. Parts Swapped Matrix</h3>
                {compiledReportData.monthParts.length === 0 ? (
                  <p
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--text-muted)',
                      fontStyle: 'italic',
                      padding: '12px',
                      background: 'var(--bg-inset)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '8px',
                    }}
                  >
                    No parts replacements logged in this period.
                  </p>
                ) : (
                  <div className="parts-swapped-grid">
                    {compiledReportData.monthParts.map((p, idx) => (
                      <div
                        key={idx}
                        style={{
                          padding: '10px 14px',
                          background: 'var(--bg-inset)',
                          border: '1px solid var(--border-color)',
                          borderRadius: '8px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '0.75rem',
                        }}
                      >
                        <span style={{ color: 'var(--text-bright)' }}>{p.partName}</span>
                        <span style={{ fontWeight: 700, color: 'var(--primary-gold)' }}>
                          {p.count} swap(s)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* FOOTER SIGNATURES — 2 columns ONLY: Assistant Manager & Manager Transport */}
              <div
                className="report-sign-area"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  gap: '48px',
                  marginTop: '40px',
                }}
              >
                <div className="signature-block">
                  <div className="signature-line" style={{ height: '38px' }} />
                  <strong>Assistant Manager</strong>
                  <p>Fleet &amp; Operations Branch</p>
                </div>

                <div className="signature-block" style={{ textAlign: 'right' }}>
                  <div className="signature-line" style={{ height: '38px' }} />
                  <strong>Manager Transport</strong>
                  <p>DVLA Headquarters</p>
                </div>
              </div>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }} className="glass-panel">
              <p>No report could be compiled. Select another vehicle or date range.</p>
            </div>
          )
        ) : (
          /* MODE 2: FLEET-WIDE FINANCIAL & TCO ANALYTICS */
          <div className="report-card print-area" style={{ maxWidth: '980px' }} id="fleet-tco-report">
            <div className="report-header">
              <div className="report-brand-area">
                <div
                  style={{
                    width: '74px',
                    height: '74px',
                    borderRadius: '16px',
                    background: '#ffffff',
                    border: '1px solid rgba(15, 23, 42, 0.1)',
                    boxShadow: '0 4px 14px rgba(15, 23, 42, 0.08)',
                    padding: '0px',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <img
                    src="/logo.png"
                    alt="DVLA Ghana Logo"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      transform: 'scale(1.18)',
                    }}
                  />
                </div>
                <div className="report-brand-title">
                  <h2>DRIVER &amp; VEHICLE LICENSING AUTHORITY</h2>
                  <p>Fleet-Wide Total Cost of Ownership (TCO) &amp; Depot Summary</p>
                  <span>Generated Date: {today} &bull; {vehicles.length} Fleet Units Across {stations.length} Depots</span>
                </div>
              </div>
              <div className="report-header-meta">
                <p className="meta-plate">FLEET TCO SUMMARY</p>
                <p>
                  Period: <strong style={{ color: 'var(--text-title)' }}>{periodLabel}</strong>
                </p>
              </div>
            </div>

            {/* TCO EXECUTIVE SUMMARY TILES */}
            <div>
              <h3 className="report-section-title">I. Fleet Financial &amp; Operating Cost KPIs ({periodLabel})</h3>
              <div className="report-fuel-grid">
                <div className="report-fuel-tile">
                  <span>Total Fuel Cost</span>
                  <h4>{fleetTcoData.totalFuelCost.toLocaleString(undefined, { maximumFractionDigits: 2 })} GHS</h4>
                  <p>{fleetTcoData.totalDistance.toLocaleString()} km logged</p>
                </div>

                <div className="report-fuel-tile">
                  <span>Maintenance Cost</span>
                  <h4>{fleetTcoData.totalMaintCost.toLocaleString(undefined, { maximumFractionDigits: 2 })} GHS</h4>
                  <p>Open Est: {fleetTcoData.totalPendingMaintCost.toLocaleString()} GHS</p>
                </div>

                <div className="report-fuel-tile">
                  <span>Combined TCO</span>
                  <h4>{fleetTcoData.combinedOperatingCost.toLocaleString(undefined, { maximumFractionDigits: 2 })} GHS</h4>
                  <p>Fuel + Completed Maint.</p>
                </div>

                <div className="report-fuel-tile">
                  <span>Average Cost / km</span>
                  <h4>{fleetTcoData.avgCostPerKm.toFixed(2)} GHS</h4>
                  <p>Fleet Operating Efficiency</p>
                </div>
              </div>
            </div>

            {/* DEPOT-BY-DEPOT BREAKDOWN */}
            <div>
              <h3 className="report-section-title">II. Depot-by-Depot Financial Breakdown</h3>
              <div className="table-container">
                <table className="custom-table" style={{ fontSize: '0.76rem' }}>
                  <thead>
                    <tr>
                      <th>Depot Station</th>
                      <th>Code</th>
                      <th>Units</th>
                      <th>Distance (km)</th>
                      <th>Fuel Cost (GHS)</th>
                      <th>Maintenance (GHS)</th>
                      <th>Combined TCO (GHS)</th>
                      <th>Avg GHS/km</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fleetTcoData.depotSummary.map((d) => (
                      <tr key={d.station.id}>
                        <td>
                          <strong style={{ color: 'var(--text-title)' }}>{d.station.name}</strong>
                          <p style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{d.station.location}</p>
                        </td>
                        <td><span className="station-code">{d.station.code}</span></td>
                        <td>{d.unitCount}</td>
                        <td>{d.distance.toLocaleString()} km</td>
                        <td>{d.fuelCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td>{d.maintCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td style={{ fontWeight: 700, color: 'var(--text-title)' }}>
                          {d.tco.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} GHS
                        </td>
                        <td>{d.costPerKm > 0 ? `${d.costPerKm.toFixed(2)} GHS` : 'N/A'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* VEHICLE TCO RANKING */}
            <div>
              <h3 className="report-section-title">III. Unit-Level Operating Cost Breakdown</h3>
              <div className="table-container">
                <table className="custom-table" style={{ fontSize: '0.76rem' }}>
                  <thead>
                    <tr>
                      <th>Plate</th>
                      <th>Vehicle</th>
                      <th>Depot</th>
                      <th>Distance</th>
                      <th>Fuel Cost</th>
                      <th>Maint. Cost</th>
                      <th>Combined TCO</th>
                      <th>GHS/km</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fleetTcoData.vehicleRows.map((row) => (
                      <tr key={row.vehicle.id}>
                        <td><strong style={{ color: 'var(--primary-gold)' }}>{row.vehicle.plateNumber}</strong></td>
                        <td>{row.vehicle.make} {row.vehicle.model}</td>
                        <td>{row.stationName}</td>
                        <td>{row.distance.toLocaleString()} km</td>
                        <td>{row.fuelCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} GHS</td>
                        <td>{row.maintCompletedCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} GHS</td>
                        <td style={{ fontWeight: 700, color: 'var(--text-title)' }}>
                          {row.combinedCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} GHS
                        </td>
                        <td>{row.costPerKm > 0 ? `${row.costPerKm.toFixed(2)}` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* FOOTER SIGNATURES — 2 columns ONLY: Assistant Manager & Manager Transport */}
            <div
              className="report-sign-area"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: '48px',
                marginTop: '36px',
              }}
            >
              <div className="signature-block">
                <div className="signature-line" style={{ height: '38px' }} />
                <strong>Assistant Manager</strong>
                <p>Fleet &amp; Operations Branch</p>
              </div>

              <div className="signature-block" style={{ textAlign: 'right' }}>
                <div className="signature-line" style={{ height: '38px' }} />
                <strong>Manager Transport</strong>
                <p>DVLA Headquarters</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="glass-panel" style={{ display: 'flex', justifyContent: 'center', padding: '56px 24px' }}>
          <LogoSpinner size="md" label="Loading Report Parameters..." />
        </div>
      }
    >
      <ReportsPageContent />
    </Suspense>
  );
}
