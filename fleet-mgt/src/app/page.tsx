'use client';

import React, { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Wrench,
  Car,
  CheckCircle2,
  Sliders,
  X,
  ShieldCheck,
  FileCheck,
} from 'lucide-react';
import { useFleet } from '@/context/FleetContext';
import type { Vehicle, MaintenanceLog } from '@/types/fleet';
import DriverSelect from '@/components/DriverSelect';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { addYearsISO, daysBetween, daysFromToday, todayISO } from '@/lib/dates';
import { canOperateFleet } from '@/lib/rbac';

export default function DashboardPage() {
  const router = useRouter();
  const toast = useToast();
  const {
    currentUser,
    vehicles,
    drivers,
    maintenanceLogs,
    stations,
    cmsData,
    getVehicleCurrentOdometer,
    resolveMaintenance,
    renewRoadWorthy,
    renewInsurance,
    reassignVehicle,
    systemSettings,
  } = useFleet();

  const canWrite = canOperateFleet(currentUser?.role);
  const today = todayISO();

  // Reassign modal state
  const [isReassignOpen, setIsReassignOpen] = useState(false);
  const [reassignTargetVehicle, setReassignTargetVehicle] = useState<Vehicle | null>(null);
  const [reassignForm, setReassignForm] = useState({
    stationId: stations[0]?.id || 'accra',
    currentDriver: '',
  });
  const [submitting, setSubmitting] = useState(false);

  // Road Worthy Renewal Modal
  const [rwModalVehicle, setRwModalVehicle] = useState<Vehicle | null>(null);
  const [rwForm, setRwForm] = useState({
    registrationDate: today,
    newExpiryDate: addYearsISO(today, 1),
    cost: 250,
    notes: '',
  });

  // Insurance Renewal Modal
  const [insModalVehicle, setInsModalVehicle] = useState<Vehicle | null>(null);
  const [insForm, setInsForm] = useState({
    company: cmsData.insuranceCompanies[0] || 'Enterprise Insurance Co. Ltd',
    policyNumber: '',
    newExpiryDate: addYearsISO(today, 1),
  });

  // Complete Maintenance Modal
  const [resolveModalLog, setResolveModalLog] = useState<MaintenanceLog | null>(null);
  const [resolveForm, setResolveForm] = useState({
    cost: 0,
    odometerReading: 0,
    partsText: '',
    otherWorkDone: '',
    serviceDate: today,
  });

  // Compute Alerts dynamically
  const alerts = useMemo(() => {
    const list: {
      id: string;
      type: 'danger' | 'warning' | 'info';
      category: 'Road Worthy' | 'Insurance' | 'Maintenance' | 'Inspection' | 'Driver Compliance';
      vehicleId?: string;
      driverName?: string;
      title: string;
      description: string;
      date: string;
      daysDiff: number;
      actionLabel?: string;
      logId?: string;
      actionType?: 'roadWorthy' | 'insurance' | 'maintenance' | 'driver';
    }[] = [];

    const rwThreshold = systemSettings.roadWorthyThreshold || 30;
    const insThreshold = systemSettings.insuranceThreshold || 30;
    const serviceDaysThreshold = (systemSettings.serviceMonthsThreshold || 3) * 30;
    const serviceKmThreshold = systemSettings.serviceMileageThreshold || 5000;
    const reminderThreshold = systemSettings.serviceReminderThreshold || 14;

    // 1. Road Worthy Certificate Expirations
    vehicles.forEach((v) => {
      const diff = daysFromToday(v.roadWorthyExpiry);
      if (diff < 0) {
        list.push({
          id: `rw-expired-${v.id}`,
          type: 'danger',
          category: 'Road Worthy',
          vehicleId: v.id,
          title: `Road Worthy Expired: ${v.plateNumber}`,
          description: `Road worthy certificate expired on ${v.roadWorthyExpiry} (${Math.abs(diff)} days ago). Driving is unauthorized.`,
          date: v.roadWorthyExpiry,
          daysDiff: diff,
          actionLabel: 'Renew Certificate',
          actionType: 'roadWorthy',
        });
      } else if (diff <= rwThreshold) {
        list.push({
          id: `rw-expiring-${v.id}`,
          type: 'warning',
          category: 'Road Worthy',
          vehicleId: v.id,
          title: `Road Worthy Expiring Soon: ${v.plateNumber}`,
          description: `Road worthy will expire in ${diff} day(s) (${v.roadWorthyExpiry}). Schedule an inspection.`,
          date: v.roadWorthyExpiry,
          daysDiff: diff,
          actionLabel: 'Renew Certificate',
          actionType: 'roadWorthy',
        });
      }
    });

    // 2. Insurance Expiration Alerts
    vehicles.forEach((v) => {
      const diff = daysFromToday(v.insuranceExpiryDate);
      const company = v.insuranceCompany || 'DVLA Partner Insurance';
      if (diff < 0) {
        list.push({
          id: `ins-expired-${v.id}`,
          type: 'danger',
          category: 'Insurance',
          vehicleId: v.id,
          title: `Annual Insurance Expired: ${v.plateNumber}`,
          description: `Annual policy with ${company} (${v.insurancePolicyNumber || 'N/A'}) expired on ${v.insuranceExpiryDate} (${Math.abs(diff)} days ago).`,
          date: v.insuranceExpiryDate || '',
          daysDiff: diff,
          actionLabel: 'Renew Policy',
          actionType: 'insurance',
        });
      } else if (diff <= insThreshold) {
        list.push({
          id: `ins-expiring-${v.id}`,
          type: 'warning',
          category: 'Insurance',
          vehicleId: v.id,
          title: `Insurance Policy Renewal Due: ${v.plateNumber}`,
          description: `Annual policy with ${company} expires in ${diff} day(s) (${v.insuranceExpiryDate}).`,
          date: v.insuranceExpiryDate || '',
          daysDiff: diff,
          actionLabel: 'Renew Policy',
          actionType: 'insurance',
        });
      }
    });

    // 3. Driver License & Medical Certification Expiries
    drivers.forEach((d) => {
      if (d.licenseExpiry) {
        const diff = daysFromToday(d.licenseExpiry);
        if (diff < 0) {
          list.push({
            id: `drv-lic-expired-${d.id}`,
            type: 'danger',
            category: 'Driver Compliance',
            driverName: d.name,
            title: `Driver License Expired: ${d.name}`,
            description: `License ${d.licenseNumber} (${d.licenseClass}) expired on ${d.licenseExpiry} (${Math.abs(diff)} days ago).`,
            date: d.licenseExpiry,
            daysDiff: diff,
            actionLabel: 'View Driver',
            actionType: 'driver',
          });
        } else if (diff <= 30) {
          list.push({
            id: `drv-lic-soon-${d.id}`,
            type: 'warning',
            category: 'Driver Compliance',
            driverName: d.name,
            title: `Driver License Expiring Soon: ${d.name}`,
            description: `License ${d.licenseNumber} expires in ${diff} day(s) (${d.licenseExpiry}).`,
            date: d.licenseExpiry,
            daysDiff: diff,
            actionLabel: 'View Driver',
            actionType: 'driver',
          });
        }
      }

      if (d.medicalCertExpiry) {
        const medDiff = daysFromToday(d.medicalCertExpiry);
        if (medDiff < 0) {
          list.push({
            id: `drv-med-expired-${d.id}`,
            type: 'danger',
            category: 'Driver Compliance',
            driverName: d.name,
            title: `Medical Certificate Expired: ${d.name}`,
            description: `Driver medical fitness certificate expired on ${d.medicalCertExpiry} (${Math.abs(medDiff)} days ago).`,
            date: d.medicalCertExpiry,
            daysDiff: medDiff,
            actionLabel: 'View Driver',
            actionType: 'driver',
          });
        } else if (medDiff <= 30) {
          list.push({
            id: `drv-med-soon-${d.id}`,
            type: 'warning',
            category: 'Driver Compliance',
            driverName: d.name,
            title: `Medical Certificate Expiring: ${d.name}`,
            description: `Driver medical fitness certificate expires in ${medDiff} day(s) (${d.medicalCertExpiry}).`,
            date: d.medicalCertExpiry,
            daysDiff: medDiff,
            actionLabel: 'View Driver',
            actionType: 'driver',
          });
        }
      }
    });

    // 4. Periodic Servicing Alerts (configured months or mileage threshold — no Math.abs bug!)
    vehicles.forEach((v) => {
      const currentOdo = getVehicleCurrentOdometer(v.id);
      const lastServiceOdo = v.lastServiceMileage ?? v.baseMileage;
      const kmDrivenSinceService = Math.max(0, currentOdo - lastServiceOdo);
      const daysSinceService = v.lastServiceDate
        ? Math.max(0, daysBetween(v.lastServiceDate, today))
        : serviceDaysThreshold;

      const isMileageOverdue = kmDrivenSinceService >= serviceKmThreshold;
      const isTimeOverdue = daysSinceService >= serviceDaysThreshold;

      if (isMileageOverdue || isTimeOverdue) {
        const reason =
          isMileageOverdue && isTimeOverdue
            ? `${systemSettings.serviceMonthsThreshold}-month interval reached (${daysSinceService}d) AND ${serviceKmThreshold.toLocaleString()} km limit reached (${kmDrivenSinceService.toLocaleString()} km driven).`
            : isMileageOverdue
            ? `Mileage reached ${serviceKmThreshold.toLocaleString()} km limit (${kmDrivenSinceService.toLocaleString()} km driven since last service).`
            : `${systemSettings.serviceMonthsThreshold}-month servicing interval reached (${daysSinceService} days since last service).`;

        list.push({
          id: `servicing-due-${v.id}`,
          type: isMileageOverdue ? 'danger' : 'warning',
          category: 'Maintenance',
          vehicleId: v.id,
          title: `Routine Servicing Overdue: ${v.plateNumber}`,
          description: `Maintenance required: ${reason}`,
          date: v.lastServiceDate || today,
          daysDiff: -daysSinceService,
          actionLabel: 'Schedule Service',
          actionType: 'maintenance',
        });
      }
    });

    // 5. Pending / Scheduled / In Progress Maintenance
    maintenanceLogs.forEach((log) => {
      if (log.status !== 'Completed') {
        const diff = daysFromToday(log.serviceDate);
        const v = vehicles.find((unit) => unit.id === log.vehicleId);
        if (!v) return;

        if (diff < 0) {
          list.push({
            id: `maint-overdue-${log.id}`,
            type: 'danger',
            category: 'Inspection',
            vehicleId: v.id,
            title: `Overdue Service: ${v.plateNumber}`,
            description: `${log.status} "${log.serviceType}" was due on ${log.serviceDate} (${Math.abs(diff)} days ago).`,
            date: log.serviceDate,
            daysDiff: diff,
            actionLabel: 'Complete Service',
            logId: log.id,
            actionType: 'maintenance',
          });
        } else if (diff <= reminderThreshold) {
          list.push({
            id: `maint-upcoming-${log.id}`,
            type: 'info',
            category: 'Maintenance',
            vehicleId: v.id,
            title: `Upcoming Service: ${v.plateNumber}`,
            description: `${log.status} "${log.serviceType}" is scheduled for ${log.serviceDate} (in ${diff} day(s)).`,
            date: log.serviceDate,
            daysDiff: diff,
            actionLabel: 'Complete Service',
            logId: log.id,
            actionType: 'maintenance',
          });
        }
      }
    });

    return list.sort((a, b) => a.daysDiff - b.daysDiff);
  }, [vehicles, drivers, maintenanceLogs, systemSettings, getVehicleCurrentOdometer, today]);

  // Exact alignment with Header criticalCount
  const criticalCount = useMemo(() => {
    let count = 0;
    vehicles.forEach((v) => {
      if (daysFromToday(v.roadWorthyExpiry) < 0) count++;
      if (daysFromToday(v.insuranceExpiryDate) < 0) count++;
    });
    drivers.forEach((d) => {
      if (d.licenseExpiry && daysFromToday(d.licenseExpiry) < 0) count++;
      if (d.medicalCertExpiry && daysFromToday(d.medicalCertExpiry) < 0) count++;
    });
    maintenanceLogs.forEach((log) => {
      if (log.status !== 'Completed' && daysFromToday(log.serviceDate) < 0) count++;
    });
    return count;
  }, [vehicles, drivers, maintenanceLogs]);

  // Active operational rate
  const operationalUnitsCount = useMemo(
    () => vehicles.filter((v) => v.status === 'Active' || v.status === 'In Service').length,
    [vehicles]
  );
  const activePct =
    vehicles.length > 0 ? Math.round((operationalUnitsCount / vehicles.length) * 100) : 0;

  // Aggregated part replacements counter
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

  // Status Distribution Chart data
  const statusChartData = useMemo(() => {
    const totals = { Active: 0, 'In Service': 0, Maintenance: 0, 'Out of Service': 0 };
    vehicles.forEach((v) => {
      if (v.status in totals) {
        totals[v.status as keyof typeof totals]++;
      }
    });
    return totals;
  }, [vehicles]);

  // Handlers
  const handleOpenReassign = (vehicle: Vehicle) => {
    if (!canWrite) {
      toast.warning('Read-only access: Auditors cannot reassign vehicles.', 'Permission Denied');
      return;
    }
    setReassignTargetVehicle(vehicle);
    setReassignForm({
      stationId: vehicle.stationId,
      currentDriver: vehicle.currentDriver,
    });
    setIsReassignOpen(true);
  };

  const handleSaveReassign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignTargetVehicle) return;
    setSubmitting(true);
    try {
      await reassignVehicle(
        reassignTargetVehicle.id,
        reassignForm.stationId,
        reassignForm.currentDriver
      );
      toast.success(
        `Unit ${reassignTargetVehicle.plateNumber} reassigned successfully.`,
        'Fleet Reassigned'
      );
      setIsReassignOpen(false);
      setReassignTargetVehicle(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Reassignment failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const openRoadWorthyModal = (vId: string) => {
    if (!canWrite) {
      toast.warning('Read-only access: Auditors cannot renew certificates.', 'Permission Denied');
      return;
    }
    const v = vehicles.find((u) => u.id === vId);
    if (!v) return;
    setRwModalVehicle(v);
    setRwForm({
      registrationDate: today,
      newExpiryDate: addYearsISO(today, 1),
      cost: 250,
      notes: `Official DVLA Road Worthy inspection & certification for ${v.plateNumber}.`,
    });
  };

  const handleConfirmRoadWorthy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rwModalVehicle) return;
    setSubmitting(true);
    try {
      await renewRoadWorthy(rwModalVehicle.id, {
        registrationDate: rwForm.registrationDate,
        newExpiryDate: rwForm.newExpiryDate,
        cost: Number(rwForm.cost) || 0,
        notes: rwForm.notes,
      });
      toast.success(
        `Road Worthy certificate renewed for ${rwModalVehicle.plateNumber}. Expiry: ${rwForm.newExpiryDate}`,
        'Certificate Renewed'
      );
      setRwModalVehicle(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to renew certificate.');
    } finally {
      setSubmitting(false);
    }
  };

  const openInsuranceModal = (vId: string) => {
    if (!canWrite) {
      toast.warning('Read-only access: Auditors cannot renew insurance.', 'Permission Denied');
      return;
    }
    const v = vehicles.find((u) => u.id === vId);
    if (!v) return;
    setInsModalVehicle(v);
    setInsForm({
      company: v.insuranceCompany || cmsData.insuranceCompanies[0] || 'Enterprise Insurance Co. Ltd',
      policyNumber: v.insurancePolicyNumber || `POL-ENT-${Date.now().toString().slice(-4)}`,
      newExpiryDate: addYearsISO(today, 1),
    });
  };

  const handleConfirmInsurance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!insModalVehicle) return;
    setSubmitting(true);
    try {
      await renewInsurance(insModalVehicle.id, {
        company: insForm.company,
        policyNumber: insForm.policyNumber,
        newExpiryDate: insForm.newExpiryDate,
      });
      toast.success(
        `Insurance policy renewed with ${insForm.company}. New Expiry: ${insForm.newExpiryDate}`,
        'Insurance Renewed'
      );
      setInsModalVehicle(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to renew insurance.');
    } finally {
      setSubmitting(false);
    }
  };

  const openMaintenanceAction = (logId?: string, vId?: string) => {
    if (logId) {
      if (!canWrite) {
        toast.warning('Read-only access: Auditors cannot complete maintenance tasks.', 'Permission Denied');
        return;
      }
      const log = maintenanceLogs.find((l) => l.id === logId);
      if (!log) return;
      setResolveModalLog(log);
      setResolveForm({
        cost: log.cost,
        odometerReading: log.odometerReading || getVehicleCurrentOdometer(log.vehicleId),
        partsText: log.partsReplaced.join(', '),
        otherWorkDone: log.otherWorkDone || '',
        serviceDate: today,
      });
    } else if (vId) {
      router.push(`/maintenance?vId=${encodeURIComponent(vId)}`);
    }
  };

  const handleConfirmResolveMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolveModalLog) return;
    setSubmitting(true);
    try {
      const partsReplaced = resolveForm.partsText
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      await resolveMaintenance(resolveModalLog.id, {
        cost: Number(resolveForm.cost) || 0,
        partsReplaced,
        otherWorkDone: resolveForm.otherWorkDone || undefined,
        odometerReading: Number(resolveForm.odometerReading) || undefined,
        serviceDate: resolveForm.serviceDate,
      });
      toast.success(
        `Service "${resolveModalLog.serviceType}" marked completed.`,
        'Maintenance Resolved'
      );
      setResolveModalLog(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to resolve maintenance.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="view-container">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }} className="no-print">
          {/* KEY STATS COUNTERS */}
          <div className="stats-grid">
            <div className="glass-panel stat-card">
              <div className="stat-icon" style={{ background: 'rgba(var(--primary-gold-rgb), 0.1)' }}>
                <Car style={{ height: '24px', width: '24px', color: 'var(--primary-gold)' }} />
              </div>
              <p className="stat-label">Fleet Total Units</p>
              <h3 className="stat-value">{vehicles.length}</h3>
              <div className="stat-desc">
                <span style={{ color: 'var(--success)', fontWeight: 600 }}>
                  {activePct}% Operational ({operationalUnitsCount}/{vehicles.length})
                </span>
              </div>
            </div>

            <div className="glass-panel stat-card">
              <div className="stat-icon" style={{ background: 'rgba(16, 185, 129, 0.1)' }}>
                <CheckCircle2 style={{ height: '24px', width: '24px', color: 'var(--success)' }} />
              </div>
              <p className="stat-label">Active Drivers</p>
              <h3 className="stat-value">
                {
                  vehicles.filter(
                    (v) =>
                      v.currentDriver &&
                      v.currentDriver !== 'Unassigned (In Shop)' &&
                      v.currentDriver !== 'Unassigned'
                  ).length
                }
              </h3>
              <div className="stat-desc">
                <span>
                  Stationed across {stations.length} depot{stations.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            <div className="glass-panel stat-card">
              <div className="stat-icon" style={{ background: 'rgba(245, 158, 11, 0.1)' }}>
                <Wrench style={{ height: '24px', width: '24px', color: 'var(--warning)' }} />
              </div>
              <p className="stat-label">Under Maintenance</p>
              <h3 className="stat-value">
                {vehicles.filter((v) => v.status === 'Maintenance' || v.status === 'Out of Service').length}
              </h3>
              <div className="stat-desc">
                <span style={{ color: 'var(--warning)', fontWeight: 600 }}>
                  {maintenanceLogs.filter((l) => l.status !== 'Completed').length} open service tasks
                </span>
              </div>
            </div>

            <div className="glass-panel stat-card">
              <div className="stat-icon" style={{ background: 'rgba(239, 68, 68, 0.1)' }}>
                <AlertTriangle style={{ height: '24px', width: '24px', color: 'var(--danger)' }} />
              </div>
              <p className="stat-label">Critical Expiries &amp; Overdue</p>
              <h3 className="stat-value">{criticalCount}</h3>
              <div
                className="stat-desc"
                style={{
                  color: criticalCount > 0 ? 'var(--danger)' : 'var(--success)',
                  fontWeight: 600,
                }}
              >
                <span>{criticalCount > 0 ? 'Requires immediate action' : 'All compliances valid'}</span>
              </div>
            </div>
          </div>

          {/* REAL-TIME ALERTS CENTER */}
          <div className="glass-panel" id="alerts-center">
            <div className="panel-header">
              <div className="panel-title">
                <AlertTriangle style={{ height: '20px', width: '20px', color: 'var(--warning)' }} />
                <div>
                  <h4>Automated System Alerts Center</h4>
                  <p>
                    {alerts.length} operational alerts flagged (Road Worthy, Insurance, Driver
                    Compliance &amp; {systemSettings.serviceMonthsThreshold}-Month /{' '}
                    {systemSettings.serviceMileageThreshold.toLocaleString()} km Servicing)
                  </p>
                </div>
              </div>
            </div>

            {alerts.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)' }}>
                <CheckCircle2
                  style={{ height: '32px', width: '32px', color: 'var(--success)', margin: '0 auto 8px' }}
                />
                <p style={{ fontSize: '0.9rem' }}>All vehicle and driver systems optimal. No alerts found.</p>
              </div>
            ) : (
              <div className="alerts-list">
                {alerts.map((alert) => (
                  <div key={alert.id} className={`alert-card ${alert.type}`}>
                    <div className="alert-info-wrapper">
                      <div className={`alert-indicator ${alert.type}`} />
                      <div className="alert-details">
                        <h5>
                          {alert.title}
                          <span className="alert-category">{alert.category}</span>
                        </h5>
                        <p className="alert-desc">{alert.description}</p>
                      </div>
                    </div>

                    {alert.actionLabel && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ fontSize: '0.75rem', padding: '6px 12px', flexShrink: 0 }}
                        onClick={() => {
                          if (alert.actionType === 'insurance' && alert.vehicleId) {
                            openInsuranceModal(alert.vehicleId);
                          } else if (alert.actionType === 'roadWorthy' && alert.vehicleId) {
                            openRoadWorthyModal(alert.vehicleId);
                          } else if (alert.actionType === 'driver') {
                            router.push(
                              `/drivers${alert.driverName ? `?q=${encodeURIComponent(alert.driverName)}` : ''}`
                            );
                          } else {
                            openMaintenanceAction(alert.logId, alert.vehicleId);
                          }
                        }}
                      >
                        {alert.actionLabel}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* DASHBOARD BOTTOM SPLIT GRID */}
          <div className="dashboard-split">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
              <div className="glass-panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <Car style={{ height: '20px', width: '20px', color: 'var(--primary-gold)' }} />
                    <div>
                      <h4>Quick Dispatch Fleet Overview</h4>
                      <p>Active fleet registry units and operational status</p>
                    </div>
                  </div>
                </div>

                <div className="table-container">
                  <table className="custom-table">
                    <thead>
                      <tr>
                        <th>Plate Number</th>
                        <th>Chassis Number</th>
                        <th>Brand &amp; Model</th>
                        <th>Station Depot</th>
                        <th>Operator</th>
                        <th>Status</th>
                        <th style={{ textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vehicles.slice(0, 6).map((vehicle) => {
                        const stationObj = stations.find((s) => s.id === vehicle.stationId);
                        return (
                          <tr key={vehicle.id}>
                            <td>
                              <strong style={{ color: 'var(--primary-gold)' }}>
                                {vehicle.plateNumber}
                              </strong>
                            </td>
                            <td style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>
                              {vehicle.chassisNumber || 'N/A'}
                            </td>
                            <td>
                              {vehicle.make} {vehicle.model}
                            </td>
                            <td>{stationObj?.name || vehicle.stationId}</td>
                            <td>{vehicle.currentDriver}</td>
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
                            <td style={{ textAlign: 'right' }}>
                              <button
                                type="button"
                                onClick={() => handleOpenReassign(vehicle)}
                                disabled={!canWrite}
                                className="btn btn-secondary"
                                style={{
                                  fontSize: '0.7rem',
                                  padding: '4px 8px',
                                  opacity: canWrite ? 1 : 0.45,
                                }}
                              >
                                Reassign
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
              <div className="glass-panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <Sliders style={{ height: '20px', width: '20px', color: 'var(--primary-gold)' }} />
                    <div>
                      <h4>Operational Status Matrix</h4>
                      <p>Vehicle allocation breakdown</p>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {Object.entries(statusChartData).map(([statusKey, count]) => {
                    const percentage =
                      vehicles.length > 0 ? Math.round((count / vehicles.length) * 100) : 0;
                    const colorClass =
                      statusKey === 'Active'
                        ? 'var(--success)'
                        : statusKey === 'In Service'
                        ? 'var(--info)'
                        : statusKey === 'Maintenance'
                        ? 'var(--warning)'
                        : 'var(--danger)';

                    return (
                      <div key={statusKey} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                          <span style={{ fontWeight: 600, color: 'var(--text-bright)' }}>{statusKey}</span>
                          <span style={{ color: 'var(--text-muted)' }}>
                            {count} units ({percentage}%)
                          </span>
                        </div>
                        <div className="progress-track">
                          <div
                            style={{
                              width: `${percentage}%`,
                              height: '100%',
                              background: colorClass,
                              borderRadius: '99px',
                              transition: 'width 0.5s ease-in-out',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="glass-panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <Wrench style={{ height: '20px', width: '20px', color: 'var(--primary-gold)' }} />
                    <div>
                      <h4>Parts Replaced Counter Matrix</h4>
                      <p>Total swapped components across fleet</p>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {partReplacementCounts.length === 0 ? (
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      No completed part replacements recorded yet.
                    </p>
                  ) : (
                    partReplacementCounts.slice(0, 5).map((item) => (
                      <div
                        key={item.partName}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '10px 14px',
                          background: 'var(--bg-inset)',
                          borderRadius: '12px',
                          border: '1px solid var(--border-color)',
                          fontSize: '0.8rem',
                        }}
                      >
                        <span style={{ color: 'var(--text-bright)', fontWeight: 500 }}>
                          {item.partName}
                        </span>
                        <span className="badge badge-active" style={{ fontSize: '0.7rem' }}>
                          {item.count} swapped
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* QUICK REASSIGNMENT MODAL */}
      {isReassignOpen && reassignTargetVehicle && (
        <div className="modal-overlay no-print" onClick={() => setIsReassignOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Quick Fleet Reassignment: {reassignTargetVehicle.plateNumber}</h3>
              <button
                type="button"
                onClick={() => setIsReassignOpen(false)}
                className="modal-close-btn"
              >
                <X style={{ height: '18px', width: '18px' }} />
              </button>
            </div>

            <form
              onSubmit={handleSaveReassign}
              style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
            >
              <div className="form-row">
                <label>Assigned Depot Station</label>
                <Select
                  value={reassignForm.stationId}
                  onValueChange={(val) => setReassignForm((prev) => ({ ...prev, stationId: val }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose depot station" />
                  </SelectTrigger>
                  <SelectContent>
                    {stations.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} ({s.location})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="form-row">
                <label>Assigned Driver Operator</label>
                <DriverSelect
                  value={reassignForm.currentDriver}
                  onChange={(val) => setReassignForm((prev) => ({ ...prev, currentDriver: val }))}
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setIsReassignOpen(false)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn btn-primary">
                  {submitting ? 'Saving...' : 'Dispatch Reassignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ROAD WORTHY RENEWAL MODAL */}
      {rwModalVehicle && (
        <div className="modal-overlay no-print" onClick={() => setRwModalVehicle(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileCheck style={{ width: '18px', height: '18px', color: 'var(--primary-gold)' }} />
                <h3>Renew Road Worthy: {rwModalVehicle.plateNumber}</h3>
              </div>
              <button
                type="button"
                onClick={() => setRwModalVehicle(null)}
                className="modal-close-btn"
              >
                <X style={{ height: '18px', width: '18px' }} />
              </button>
            </div>

            <form
              onSubmit={handleConfirmRoadWorthy}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div className="form-grid-2">
                <div className="form-row">
                  <label>Renewal Inspection Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={rwForm.registrationDate}
                    onChange={(e) => {
                      const reg = e.target.value;
                      setRwForm((prev) => ({
                        ...prev,
                        registrationDate: reg,
                        newExpiryDate: reg ? addYearsISO(reg, 1) : prev.newExpiryDate,
                      }));
                    }}
                    required
                  />
                </div>
                <div className="form-row">
                  <label>New Expiry Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={rwForm.newExpiryDate}
                    onChange={(e) =>
                      setRwForm((prev) => ({ ...prev, newExpiryDate: e.target.value }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="form-row">
                <label>Inspection &amp; Certification Fee (GHS)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="form-input"
                  value={rwForm.cost}
                  onChange={(e) => setRwForm((prev) => ({ ...prev, cost: Number(e.target.value) }))}
                  required
                />
              </div>

              <div className="form-row">
                <label>Inspection Notes</label>
                <textarea
                  rows={2}
                  className="form-textarea"
                  value={rwForm.notes}
                  onChange={(e) => setRwForm((prev) => ({ ...prev, notes: e.target.value }))}
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setRwModalVehicle(null)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn btn-primary">
                  {submitting ? 'Renewing...' : 'Renew Certificate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* INSURANCE RENEWAL MODAL */}
      {insModalVehicle && (
        <div className="modal-overlay no-print" onClick={() => setInsModalVehicle(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldCheck style={{ width: '18px', height: '18px', color: 'var(--primary-gold)' }} />
                <h3>Renew Insurance Policy: {insModalVehicle.plateNumber}</h3>
              </div>
              <button
                type="button"
                onClick={() => setInsModalVehicle(null)}
                className="modal-close-btn"
              >
                <X style={{ height: '18px', width: '18px' }} />
              </button>
            </div>

            <form
              onSubmit={handleConfirmInsurance}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div className="form-row">
                <label>Insurance Company</label>
                <Select
                  value={insForm.company}
                  onValueChange={(val) => setInsForm((prev) => ({ ...prev, company: val }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose insurance partner" />
                  </SelectTrigger>
                  <SelectContent>
                    {cmsData.insuranceCompanies.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Policy Number</label>
                  <input
                    type="text"
                    className="form-input"
                    value={insForm.policyNumber}
                    onChange={(e) =>
                      setInsForm((prev) => ({ ...prev, policyNumber: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>New Policy Expiry Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={insForm.newExpiryDate}
                    onChange={(e) =>
                      setInsForm((prev) => ({ ...prev, newExpiryDate: e.target.value }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setInsModalVehicle(null)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn btn-primary">
                  {submitting ? 'Updating...' : 'Renew Insurance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COMPLETE MAINTENANCE MODAL */}
      {resolveModalLog && (
        <div className="modal-overlay no-print" onClick={() => setResolveModalLog(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Wrench style={{ width: '18px', height: '18px', color: 'var(--primary-gold)' }} />
                <h3>Complete Service: {resolveModalLog.serviceType}</h3>
              </div>
              <button
                type="button"
                onClick={() => setResolveModalLog(null)}
                className="modal-close-btn"
              >
                <X style={{ height: '18px', width: '18px' }} />
              </button>
            </div>

            <form
              onSubmit={handleConfirmResolveMaintenance}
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
                    value={resolveForm.odometerReading}
                    onChange={(e) =>
                      setResolveForm((prev) => ({
                        ...prev,
                        odometerReading: Number(e.target.value),
                      }))
                    }
                  />
                </div>
              </div>

              <div className="form-row">
                <label>Parts Replaced (comma-separated)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. Brakes, Oil Filter, AC Belt"
                  value={resolveForm.partsText}
                  onChange={(e) =>
                    setResolveForm((prev) => ({ ...prev, partsText: e.target.value }))
                  }
                />
              </div>

              <div className="form-row">
                <label>Other Work Done (optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Additional workshop findings or work completed"
                  value={resolveForm.otherWorkDone}
                  onChange={(e) =>
                    setResolveForm((prev) => ({ ...prev, otherWorkDone: e.target.value }))
                  }
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setResolveModalLog(null)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn btn-primary">
                  {submitting ? 'Completing...' : 'Mark Completed'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
