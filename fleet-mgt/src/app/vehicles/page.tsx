'use client';

import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Search,
  Filter,
  Plus,
  MapPin,
  User,
  TrendingUp,
  AlertTriangle,
  Edit3,
  Trash2,
  X,
  Wrench,
  Clock,
  FileSpreadsheet,
  Download,
  Upload,
  ShieldCheck,
} from 'lucide-react';
import { useFleet } from '@/context/FleetContext';
import type { Vehicle, VehicleStatus } from '@/types/fleet';
import Link from 'next/link';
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
import { LogoSpinner } from '@/components/ui/logo-spinner';
import { useToast } from '@/components/ui/toast';
import { addYearsISO, daysFromToday, todayISO } from '@/lib/dates';
import { downloadCsv, parseCsv } from '@/lib/csv';
import { canOperateFleet } from '@/lib/rbac';

const VALID_STATUSES: VehicleStatus[] = ['Active', 'In Service', 'Maintenance', 'Out of Service'];

function VehiclesPageContent() {
  const toast = useToast();
  const searchParams = useSearchParams();
  const {
    currentUser,
    vehicles,
    stations,
    cmsData,
    systemSettings,
    maintenanceLogs,
    getVehicleCurrentOdometer,
    addVehicle,
    bulkImportVehicles,
    updateVehicle,
    deleteVehicle,
  } = useFleet();

  const canWrite = canOperateFleet(currentUser?.role);
  const today = todayISO();
  const nextYear = addYearsISO(today, 1);

  // Active Detail Panel
  const [selectedVehicleDetail, setSelectedVehicleDetail] = useState<Vehicle | null>(null);

  // Search, Filter & Pagination
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [vehicleStatusFilter, setVehicleStatusFilter] = useState<string>('All');
  const [vehicleStationFilter, setVehicleStationFilter] = useState<string>('All');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(9);

  // Sync URL params from Global Search
  useEffect(() => {
    const q = searchParams.get('q');
    const st = searchParams.get('station');
    if (q) setVehicleSearch(q);
    if (st) setVehicleStationFilter(st);
  }, [searchParams]);

  // Modals
  const [isAddVehicleOpen, setIsAddVehicleOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importCsvText, setImportCsvText] = useState('');
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [deletingVehicle, setDeletingVehicle] = useState<Vehicle | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const createEmptyForm = (): Partial<Vehicle> => ({
    plateNumber: '',
    chassisNumber: '',
    make: '',
    model: '',
    yearOfManufacture: new Date().getFullYear() - 1,
    yearOfPurchase: new Date().getFullYear(),
    designation: cmsData.vehicleDesignations[0] || 'Operational / Patrol Unit',
    status: 'Active',
    roadWorthyExpiry: nextYear,
    stationId: stations[0]?.id || 'accra',
    currentDriver: '',
    baseMileage: 0,
    fuelCapacity: 80,
    insuranceCompany: cmsData.insuranceCompanies[0] || 'Enterprise Insurance Co. Ltd',
    insurancePolicyNumber: '',
    insuranceExpiryDate: nextYear,
    lastServiceDate: today,
    lastServiceMileage: 0,
  });

  const [vehicleForm, setVehicleForm] = useState<Partial<Vehicle>>(createEmptyForm);

  const getPartReplacementCounts = (vehicleId: string) => {
    const counts: Record<string, number> = {};
    maintenanceLogs
      .filter((log) => log.vehicleId === vehicleId && log.status === 'Completed')
      .forEach((log) => {
        log.partsReplaced.forEach((part) => {
          const cleanPart = part.trim();
          if (cleanPart) counts[cleanPart] = (counts[cleanPart] || 0) + 1;
        });
      });
    return Object.entries(counts)
      .map(([partName, count]) => ({ partName, count }))
      .sort((a, b) => b.count - a.count);
  };

  const getPartReplacementHistory = (vehicleId: string) => {
    const list: {
      serviceDate: string;
      serviceType: string;
      partName: string;
      cost: number;
      notes: string;
    }[] = [];
    maintenanceLogs
      .filter((log) => log.vehicleId === vehicleId && log.status === 'Completed')
      .forEach((log) => {
        log.partsReplaced.forEach((part) => {
          if (part.trim()) {
            list.push({
              serviceDate: log.serviceDate,
              serviceType: log.serviceType,
              partName: part,
              cost: log.cost / (log.partsReplaced.length || 1),
              notes: log.notes,
            });
          }
        });
      });
    return list.sort((a, b) => b.serviceDate.localeCompare(a.serviceDate));
  };

  // Save Vehicle
  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleForm.plateNumber || !vehicleForm.make || !vehicleForm.model) return;
    setSubmitting(true);

    try {
      if (editingVehicle) {
        await updateVehicle({ ...editingVehicle, ...vehicleForm } as Vehicle);
        toast.success(`Updated vehicle ${vehicleForm.plateNumber}.`, 'Vehicle Updated');
        setEditingVehicle(null);
      } else {
        await addVehicle({
          ...vehicleForm,
          yearOfManufacture: Number(vehicleForm.yearOfManufacture) || new Date().getFullYear() - 1,
          yearOfPurchase: Number(vehicleForm.yearOfPurchase) || new Date().getFullYear(),
          baseMileage: Number(vehicleForm.baseMileage) || 0,
          fuelCapacity: Number(vehicleForm.fuelCapacity) || 80,
          lastServiceMileage: Number(vehicleForm.baseMileage) || 0,
        });
        toast.success(`Registered vehicle ${vehicleForm.plateNumber}.`, 'Vehicle Registered');
      }

      setIsAddVehicleOpen(false);
      setVehicleForm(createEmptyForm());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save vehicle.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditVehicleClick = (vehicle: Vehicle) => {
    setEditingVehicle(vehicle);
    setVehicleForm(vehicle);
    setIsAddVehicleOpen(true);
  };

  const handleConfirmDeleteVehicle = async () => {
    if (!deletingVehicle) return;
    setSubmitting(true);
    try {
      await deleteVehicle(deletingVehicle.id);
      if (selectedVehicleDetail?.id === deletingVehicle.id) {
        setSelectedVehicleDetail(null);
      }
      toast.success(`Vehicle ${deletingVehicle.plateNumber} retired from registry.`, 'Vehicle Retired');
      setDeletingVehicle(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete vehicle.');
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered & paginated list
  const filteredVehicles = useMemo(() => {
    const q = vehicleSearch.trim().toLowerCase();
    return vehicles.filter((v) => {
      const matchesSearch =
        !q ||
        v.plateNumber.toLowerCase().includes(q) ||
        (v.chassisNumber && v.chassisNumber.toLowerCase().includes(q)) ||
        v.make.toLowerCase().includes(q) ||
        v.model.toLowerCase().includes(q) ||
        (v.designation && v.designation.toLowerCase().includes(q)) ||
        v.currentDriver.toLowerCase().includes(q);
      const matchesStatus = vehicleStatusFilter === 'All' || v.status === vehicleStatusFilter;
      const matchesStation = vehicleStationFilter === 'All' || v.stationId === vehicleStationFilter;
      return matchesSearch && matchesStatus && matchesStation;
    });
  }, [vehicles, vehicleSearch, vehicleStatusFilter, vehicleStationFilter]);

  useEffect(() => {
    setPage(1);
  }, [vehicleSearch, vehicleStatusFilter, vehicleStationFilter]);

  const paginatedVehicles = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredVehicles.slice(start, start + pageSize);
  }, [filteredVehicles, page, pageSize]);

  // CSV Export (Blob + formula-injection neutralization + Road Worthy & Last Service Date)
  const handleExportExcel = () => {
    const rows: unknown[][] = [
      [
        'Plate Number',
        'Chassis Number',
        'Make',
        'Model',
        'Year of Manufacture',
        'Year of Purchase',
        'Designation',
        'Station Depot',
        'Current Driver',
        'Insurance Company',
        'Policy Number',
        'Insurance Expiry',
        'Status',
        'Base Mileage (km)',
        'Fuel Capacity (L)',
        'Road Worthy Expiry',
        'Last Service Date',
      ],
      ...filteredVehicles.map((v) => [
        v.plateNumber,
        v.chassisNumber || '',
        v.make,
        v.model,
        v.yearOfManufacture || '',
        v.yearOfPurchase || '',
        v.designation || '',
        stations.find((s) => s.id === v.stationId)?.name || v.stationId,
        v.currentDriver,
        v.insuranceCompany || '',
        v.insurancePolicyNumber || '',
        v.insuranceExpiryDate || '',
        v.status,
        v.baseMileage,
        v.fuelCapacity,
        v.roadWorthyExpiry || '',
        v.lastServiceDate || '',
      ]),
    ];

    downloadCsv(`DVLA_Fleet_Registry_${today}.csv`, rows);
    toast.success(`Exported ${filteredVehicles.length} vehicle(s) to CSV.`, 'Export Complete');
  };

  // RFC-4180 CSV Import with station matching & validation
  const handleProcessImportCsv = async () => {
    if (!importCsvText.trim()) return;

    const parsedRows = parseCsv(importCsvText);
    const toImport: Partial<Vehicle>[] = [];
    const seenPlates = new Set(vehicles.map((v) => v.plateNumber.toLowerCase()));
    let skippedInvalid = 0;

    parsedRows.forEach((parts, idx) => {
      if (idx === 0 && parts[0]?.toLowerCase().includes('plate')) return;
      const plate = (parts[0] || '').trim();
      const make = (parts[2] || '').trim();
      const model = (parts[3] || '').trim();
      if (!plate || !make || !model) {
        skippedInvalid++;
        return;
      }
      if (seenPlates.has(plate.toLowerCase())) {
        skippedInvalid++;
        return;
      }
      seenPlates.add(plate.toLowerCase());

      // Match Station column (parts[7]) by id, code, or name
      const rawStation = (parts[7] || '').trim().toLowerCase();
      const matchedStation = stations.find(
        (s) =>
          s.id.toLowerCase() === rawStation ||
          s.code.toLowerCase() === rawStation ||
          s.name.toLowerCase() === rawStation
      );

      const rawStatus = (parts[12] || '').trim().toLowerCase();
      const matchedStatus =
        VALID_STATUSES.find((s) => s.toLowerCase() === rawStatus) || 'Active';

      const yMfg = Number(parts[4]);
      const yPur = Number(parts[5]);
      const mileage = Number(parts[13]);
      const fuelCap = Number(parts[14]);

      toImport.push({
        plateNumber: plate,
        chassisNumber: parts[1] || `CHS-IMP-${idx + 1}`,
        make,
        model,
        yearOfManufacture:
          Number.isFinite(yMfg) && yMfg >= 1980 && yMfg <= 2100 ? yMfg : new Date().getFullYear() - 1,
        yearOfPurchase:
          Number.isFinite(yPur) && yPur >= 1980 && yPur <= 2100 ? yPur : new Date().getFullYear(),
        designation: parts[6] || cmsData.vehicleDesignations[0] || 'Operational / Patrol Unit',
        stationId: matchedStation?.id || stations[0]?.id || 'accra',
        currentDriver: parts[8] || 'Unassigned',
        insuranceCompany:
          parts[9] || cmsData.insuranceCompanies[0] || 'Enterprise Insurance Co. Ltd',
        insurancePolicyNumber: parts[10] || `POL-IMP-${idx + 1}`,
        insuranceExpiryDate: parts[11] || nextYear,
        status: matchedStatus,
        baseMileage: Number.isFinite(mileage) && mileage >= 0 ? mileage : 0,
        fuelCapacity: Number.isFinite(fuelCap) && fuelCap > 0 ? fuelCap : 80,
        roadWorthyExpiry: parts[15] || nextYear,
        lastServiceDate: parts[16] || today,
      });
    });

    if (toImport.length === 0) {
      toast.warning(
        'No valid new vehicle rows found. Check required columns (Plate, Make, Model) and duplicates.',
        'Nothing Imported'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await bulkImportVehicles(toImport);
      const totalSkipped = skippedInvalid + res.skippedCount;
      toast.success(
        `Imported ${res.importedCount} vehicle(s)${totalSkipped > 0 ? ` (${totalSkipped} duplicate/invalid rows skipped)` : ''}.`,
        'Import Complete'
      );
      setIsImportModalOpen(false);
      setImportCsvText('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) setImportCsvText(content);
    };
    reader.readAsText(file);
  };

  const rwThreshold = systemSettings.roadWorthyThreshold || 30;
  const insThreshold = systemSettings.insuranceThreshold || 30;

  return (
    <>
      <div className="view-container">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }} className="no-print">
          {/* TOOLBAR */}
          <div className="glass-panel toolbar">
            <div className="search-filter-group">
              <div className="search-input-wrapper">
                <Search className="search-icon" style={{ height: '16px', width: '16px' }} />
                <input
                  type="text"
                  placeholder="Search plate, chassis, model, driver..."
                  className="form-input"
                  value={vehicleSearch}
                  onChange={(e) => setVehicleSearch(e.target.value)}
                />
              </div>

              <div className="filter-select-wrapper">
                <Filter style={{ height: '14px', width: '14px' }} />
                <Select value={vehicleStatusFilter} onValueChange={setVehicleStatusFilter}>
                  <SelectTrigger style={{ fontSize: '0.75rem', width: '150px' }}>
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

              <Select value={vehicleStationFilter} onValueChange={setVehicleStationFilter}>
                <SelectTrigger style={{ fontSize: '0.75rem', width: '190px' }}>
                  <SelectValue placeholder="All Stations" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Stations</SelectItem>
                  {stations.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleExportExcel}
                className="btn btn-secondary"
                style={{ fontSize: '0.75rem', padding: '8px 12px' }}
                title="Export list to CSV"
              >
                <Download style={{ height: '14px', width: '14px' }} />
                <span>Export CSV</span>
              </button>

              {canWrite && (
                <>
                  <button
                    type="button"
                    onClick={() => setIsImportModalOpen(true)}
                    className="btn btn-secondary"
                    style={{ fontSize: '0.75rem', padding: '8px 12px' }}
                    title="Import CSV vehicle data"
                  >
                    <Upload style={{ height: '14px', width: '14px' }} />
                    <span>Import CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingVehicle(null);
                      setVehicleForm(createEmptyForm());
                      setIsAddVehicleOpen(true);
                    }}
                    className="btn btn-primary"
                    style={{ fontSize: '0.8rem', padding: '10px 16px' }}
                  >
                    <Plus style={{ height: '16px', width: '16px' }} />
                    <span>Register Vehicle</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* VEHICLE CARDS */}
          <div className="vehicles-grid">
            {paginatedVehicles.map((vehicle) => {
              const rwDays = daysFromToday(vehicle.roadWorthyExpiry);
              const isExpired = rwDays < 0;
              const isExpiringSoon = rwDays >= 0 && rwDays <= rwThreshold;
              const currentOdometer = getVehicleCurrentOdometer(vehicle.id);

              const insDays = daysFromToday(vehicle.insuranceExpiryDate);
              const isInsExpired = insDays < 0;
              const isInsExpiringSoon = insDays >= 0 && insDays <= insThreshold;

              return (
                <div
                  key={vehicle.id}
                  className="glass-panel glass-panel-hover vehicle-card"
                  onClick={() => setSelectedVehicleDetail(vehicle)}
                >
                  <div className="card-top-row">
                    <div className="card-title-block">
                      <span className="card-brand">
                        {vehicle.make} &bull; {vehicle.designation || 'Vehicle'}
                      </span>
                      <h4 className="card-plate">{vehicle.plateNumber}</h4>
                    </div>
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
                  </div>

                  <div className="card-details-list">
                    <p style={{ fontWeight: 600, color: 'var(--text-bright)', fontSize: '0.8rem' }}>
                      {vehicle.model} (Mfg: {vehicle.yearOfManufacture || 'N/A'} | Purchased:{' '}
                      {vehicle.yearOfPurchase || 'N/A'})
                    </p>

                    <div className="card-detail-item">
                      <MapPin style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
                      <span>
                        Station:{' '}
                        <strong>
                          {stations.find((s) => s.id === vehicle.stationId)?.name || vehicle.stationId}
                        </strong>
                      </span>
                    </div>

                    <div className="card-detail-item">
                      <User style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
                      <span>
                        Driver: <strong>{vehicle.currentDriver}</strong>
                      </span>
                    </div>

                    <div className="card-detail-item">
                      <ShieldCheck style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
                      <span>
                        Insurance: <strong>{vehicle.insuranceCompany || 'Enterprise Insurance'}</strong>
                      </span>
                    </div>

                    <div className="card-detail-item">
                      <TrendingUp style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
                      <span>
                        Current Mileage: <strong>{currentOdometer.toLocaleString()} km</strong>
                      </span>
                    </div>

                    <div
                      className={`rw-expiry-badge ${
                        isExpired ? 'expired' : isExpiringSoon ? 'warning' : 'ok'
                      }`}
                    >
                      <AlertTriangle style={{ height: '14px', width: '14px', flexShrink: 0 }} />
                      <div>
                        {isExpired ? (
                          <span>
                            Road Worthy: <strong>EXPIRED</strong> ({Math.abs(rwDays)}d ago)
                          </span>
                        ) : isExpiringSoon ? (
                          <span>
                            Road Worthy: <strong>Expires in {rwDays}d</strong>
                          </span>
                        ) : (
                          <span>Road Worthy: {vehicle.roadWorthyExpiry}</span>
                        )}
                      </div>
                    </div>

                    {(isInsExpired || isInsExpiringSoon) && (
                      <div className={`rw-expiry-badge ${isInsExpired ? 'expired' : 'warning'}`}>
                        <ShieldCheck style={{ height: '14px', width: '14px', flexShrink: 0 }} />
                        <div>
                          {isInsExpired ? (
                            <span>
                              Insurance: <strong>EXPIRED</strong> ({Math.abs(insDays)}d ago)
                            </span>
                          ) : (
                            <span>
                              Insurance: <strong>Expires in {insDays}d</strong>
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="card-footer">
                    <span className="card-vin-short" title={`Chassis: ${vehicle.chassisNumber}`}>
                      Chassis: {(vehicle.chassisNumber || '').substring(0, 10)}...
                    </span>

                    {canWrite && (
                      <div className="card-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleEditVehicleClick(vehicle)}
                          className="card-action-btn"
                          title="Edit specifications"
                        >
                          <Edit3 style={{ height: '14px', width: '14px' }} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingVehicle(vehicle)}
                          className="card-action-btn delete"
                          title="Retire unit"
                        >
                          <Trash2 style={{ height: '14px', width: '14px' }} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {filteredVehicles.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }} className="glass-panel">
              <p>No vehicles match the search criteria.</p>
            </div>
          ) : (
            <div className="glass-panel" style={{ padding: '14px 20px' }}>
              <Pagination
                totalItems={filteredVehicles.length}
                page={page}
                pageSize={pageSize}
                pageSizeOptions={[6, 9, 15, 30]}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
                itemLabel="vehicles"
              />
            </div>
          )}
        </div>
      </div>

      {/* VEHICLE DETAIL DRAWER */}
      {selectedVehicleDetail && (
        <div className="drawer-overlay no-print" onClick={() => setSelectedVehicleDetail(null)}>
          <div className="drawer-content" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-body">
              <div className="drawer-top">
                <div className="drawer-top-info">
                  <span>{selectedVehicleDetail.make} Profile</span>
                  <h3>{selectedVehicleDetail.plateNumber}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedVehicleDetail(null)}
                  className="modal-close-btn"
                >
                  <X style={{ height: '20px', width: '20px' }} />
                </button>
              </div>

              <div
                style={{
                  padding: '16px',
                  borderRadius: '12px',
                  background: 'var(--bg-inset)',
                  border: '1px solid var(--border-color)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  fontSize: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Status Matrix:</span>
                  <span
                    className={`badge ${
                      selectedVehicleDetail.status === 'Active'
                        ? 'badge-active'
                        : selectedVehicleDetail.status === 'In Service'
                        ? 'badge-service'
                        : selectedVehicleDetail.status === 'Maintenance'
                        ? 'badge-maintenance'
                        : 'badge-out'
                    }`}
                  >
                    {selectedVehicleDetail.status}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Chassis Number:</span>
                  <span style={{ fontFamily: 'monospace', color: 'var(--text-title)', fontWeight: 600 }}>
                    {selectedVehicleDetail.chassisNumber}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Designation:</span>
                  <span style={{ color: 'var(--text-title)' }}>
                    {selectedVehicleDetail.designation || 'Operational'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Manufacture / Purchase Year:</span>
                  <span style={{ color: 'var(--text-title)' }}>
                    {selectedVehicleDetail.yearOfManufacture} / {selectedVehicleDetail.yearOfPurchase}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Insurance Partner:</span>
                  <span style={{ color: 'var(--text-title)' }}>
                    {selectedVehicleDetail.insuranceCompany}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Policy Number:</span>
                  <span style={{ fontFamily: 'monospace', color: 'var(--text-title)' }}>
                    {selectedVehicleDetail.insurancePolicyNumber}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Insurance Expiration:</span>
                  <span style={{ color: 'var(--primary-gold)', fontWeight: 600 }}>
                    {selectedVehicleDetail.insuranceExpiryDate}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Current / Base Odometer:</span>
                  <span style={{ color: 'var(--text-title)' }}>
                    {getVehicleCurrentOdometer(selectedVehicleDetail.id).toLocaleString()} km (Base:{' '}
                    {selectedVehicleDetail.baseMileage.toLocaleString()} km)
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Fuel Tank Capacity:</span>
                  <span style={{ color: 'var(--text-title)' }}>
                    {selectedVehicleDetail.fuelCapacity} Liters
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Road Worthy Expiration:</span>
                  <span style={{ color: 'var(--primary-gold)', fontWeight: 600 }}>
                    {selectedVehicleDetail.roadWorthyExpiry}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Last Service Date / Mileage:</span>
                  <span style={{ color: 'var(--text-title)' }}>
                    {selectedVehicleDetail.lastServiceDate} (
                    {selectedVehicleDetail.lastServiceMileage.toLocaleString()} km)
                  </span>
                </div>
              </div>

              <div>
                <h5 className="drawer-section-title">
                  <Wrench style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
                  Individual Parts Replaced Counter
                </h5>
                {getPartReplacementCounts(selectedVehicleDetail.id).length === 0 ? (
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                    No parts replaced recorded in any completed maintenance task.
                  </p>
                ) : (
                  <div className="vehicle-parts-grid">
                    {getPartReplacementCounts(selectedVehicleDetail.id).map((part) => (
                      <div
                        key={part.partName}
                        style={{
                          padding: '10px 14px',
                          background: 'var(--bg-inset)',
                          borderRadius: '8px',
                          border: '1px solid var(--border-color)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '0.75rem',
                        }}
                      >
                        <span style={{ color: 'var(--text-muted)' }}>{part.partName}</span>
                        <strong style={{ color: 'var(--primary-gold)' }}>{part.count} change(s)</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h5 className="drawer-section-title">
                  <Clock style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
                  Parts Log History Timeline
                </h5>
                {getPartReplacementHistory(selectedVehicleDetail.id).length === 0 ? (
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                    No historical part updates recorded.
                  </p>
                ) : (
                  <div className="timeline-list">
                    {getPartReplacementHistory(selectedVehicleDetail.id).map((history, index) => (
                      <div key={index} className="timeline-item">
                        <div className="timeline-item-header">
                          <span className="part-title">{history.partName}</span>
                          <span>{history.serviceDate}</span>
                        </div>
                        <p className="timeline-item-desc">
                          Service: {history.serviceType} &bull; Est cost: {Math.round(history.cost)} GHS
                        </p>
                        {history.notes && <p className="timeline-item-notes">&ldquo;{history.notes}&rdquo;</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <Link
              href={`/reports?vId=${selectedVehicleDetail.id}`}
              className="btn btn-primary"
              style={{ width: '100%', marginTop: '24px', padding: '12px' }}
              onClick={() => setSelectedVehicleDetail(null)}
            >
              Generate Performance Report
            </Link>
          </div>
        </div>
      )}

      {/* IMPORT CSV MODAL */}
      {isImportModalOpen && (
        <div className="modal-overlay no-print" onClick={() => setIsImportModalOpen(false)}>
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '620px' }}
          >
            <div className="modal-header">
              <h3>
                <FileSpreadsheet style={{ height: '18px', width: '18px', display: 'inline', marginRight: '8px' }} />
                Import Vehicles from CSV
              </h3>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="modal-close-btn"
              >
                <X style={{ height: '18px', width: '18px' }} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                Select a CSV file or paste quoted/comma-separated vehicle rows. Station column matches
                depot ID, code, or name automatically.
                <br />
                <code>
                  PlateNumber, ChassisNumber, Make, Model, YearMfg, YearPurchased, Designation,
                  Station, Driver, InsuranceCompany, PolicyNumber, InsuranceExpiry, Status, Mileage,
                  TankCapacity, RoadWorthyExpiry, LastServiceDate
                </code>
              </p>

              <div className="form-row">
                <label>Upload File (.csv / .txt)</label>
                <input
                  type="file"
                  accept=".csv,.txt"
                  className="form-input"
                  onChange={handleFileUpload}
                  style={{ padding: '8px' }}
                />
              </div>

              <div className="form-row">
                <label>Or Paste Raw CSV Data</label>
                <textarea
                  className="form-input"
                  rows={6}
                  placeholder={`PlateNumber,ChassisNumber,Make,Model,YearMfg,YearPurchased,Designation,Station,Driver\nGP-909-24,CHS-9901-22,Toyota,LandCruiser,2023,2024,Executive Transport,Kumasi Regional Station,Kofi Mensah`}
                  value={importCsvText}
                  onChange={(e) => setImportCsvText(e.target.value)}
                  style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(false)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleProcessImportCsv}
                  className="btn btn-primary"
                >
                  {submitting ? 'Importing...' : 'Process Import'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT VEHICLE MODAL */}
      {isAddVehicleOpen && (
        <div className="modal-overlay no-print" onClick={() => setIsAddVehicleOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editingVehicle ? 'Modify Vehicle Register' : 'Register New Fleet Vehicle'}</h3>
              <button
                type="button"
                onClick={() => setIsAddVehicleOpen(false)}
                className="modal-close-btn"
              >
                <X style={{ height: '18px', width: '18px' }} />
              </button>
            </div>

            <form
              onSubmit={handleSaveVehicle}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div className="form-grid-2">
                <div className="form-row">
                  <label>Plate Number</label>
                  <input
                    type="text"
                    placeholder="e.g. GP-201-22"
                    className="form-input"
                    value={vehicleForm.plateNumber || ''}
                    onChange={(e) =>
                      setVehicleForm((prev) => ({ ...prev, plateNumber: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Chassis Number</label>
                  <input
                    type="text"
                    placeholder="e.g. AHTX12E99002130"
                    className="form-input"
                    value={vehicleForm.chassisNumber || ''}
                    onChange={(e) =>
                      setVehicleForm((prev) => ({ ...prev, chassisNumber: e.target.value }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Make / Brand</label>
                  <input
                    type="text"
                    placeholder="e.g. Toyota"
                    className="form-input"
                    value={vehicleForm.make || ''}
                    onChange={(e) => setVehicleForm((prev) => ({ ...prev, make: e.target.value }))}
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Model Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Hilux Double Cabin"
                    className="form-input"
                    value={vehicleForm.model || ''}
                    onChange={(e) => setVehicleForm((prev) => ({ ...prev, model: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="form-grid-3">
                <div className="form-row">
                  <label>Year of Manufacture</label>
                  <input
                    type="number"
                    min="1980"
                    max="2100"
                    className="form-input"
                    value={vehicleForm.yearOfManufacture ?? ''}
                    onChange={(e) =>
                      setVehicleForm((prev) => ({
                        ...prev,
                        yearOfManufacture: Number(e.target.value),
                      }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Year of Purchase</label>
                  <input
                    type="number"
                    min="1980"
                    max="2100"
                    className="form-input"
                    value={vehicleForm.yearOfPurchase ?? ''}
                    onChange={(e) =>
                      setVehicleForm((prev) => ({
                        ...prev,
                        yearOfPurchase: Number(e.target.value),
                      }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Vehicle Designation</label>
                  <Select
                    value={vehicleForm.designation || cmsData.vehicleDesignations[0]}
                    onValueChange={(val) =>
                      setVehicleForm((prev) => ({ ...prev, designation: val }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select designation" />
                    </SelectTrigger>
                    <SelectContent>
                      {cmsData.vehicleDesignations.map((des) => (
                        <SelectItem key={des} value={des}>
                          {des}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Insurance Company (DVLA Partner)</label>
                  <Select
                    value={vehicleForm.insuranceCompany || cmsData.insuranceCompanies[0]}
                    onValueChange={(val) =>
                      setVehicleForm((prev) => ({ ...prev, insuranceCompany: val }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select insurer" />
                    </SelectTrigger>
                    <SelectContent>
                      {cmsData.insuranceCompanies.map((ins) => (
                        <SelectItem key={ins} value={ins}>
                          {ins}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="form-row">
                  <label>Insurance Policy Number</label>
                  <input
                    type="text"
                    placeholder="e.g. POL-ENT-9021-2025"
                    className="form-input"
                    value={vehicleForm.insurancePolicyNumber || ''}
                    onChange={(e) =>
                      setVehicleForm((prev) => ({ ...prev, insurancePolicyNumber: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Insurance Expiry Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={vehicleForm.insuranceExpiryDate || ''}
                    onChange={(e) =>
                      setVehicleForm((prev) => ({ ...prev, insuranceExpiryDate: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Road Worthy Registered Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={
                      vehicleForm.roadWorthyExpiry
                        ? addYearsISO(vehicleForm.roadWorthyExpiry, -1)
                        : today
                    }
                    onChange={(e) => {
                      const reg = e.target.value;
                      if (reg) {
                        setVehicleForm((prev) => ({
                          ...prev,
                          roadWorthyExpiry: addYearsISO(reg, 1),
                        }));
                      }
                    }}
                    required
                  />
                </div>
              </div>

              <div className="form-grid-3">
                <div className="form-row">
                  <label>Status</label>
                  <Select
                    value={vehicleForm.status || 'Active'}
                    onValueChange={(val) =>
                      setVehicleForm((prev) => ({ ...prev, status: val as VehicleStatus }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Active">Active</SelectItem>
                      <SelectItem value="In Service">In Service</SelectItem>
                      <SelectItem value="Maintenance">Maintenance</SelectItem>
                      <SelectItem value="Out of Service">Out of Service</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="form-row">
                  <label>Initial Odometer (km)</label>
                  <input
                    type="number"
                    min="0"
                    className="form-input"
                    value={vehicleForm.baseMileage ?? 0}
                    onChange={(e) =>
                      setVehicleForm((prev) => ({ ...prev, baseMileage: Number(e.target.value) }))
                    }
                  />
                </div>
                <div className="form-row">
                  <label>Fuel Capacity (L)</label>
                  <input
                    type="number"
                    min="10"
                    className="form-input"
                    value={vehicleForm.fuelCapacity ?? 80}
                    onChange={(e) =>
                      setVehicleForm((prev) => ({ ...prev, fuelCapacity: Number(e.target.value) }))
                    }
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Assign Station</label>
                  <Select
                    value={vehicleForm.stationId || stations[0]?.id || 'accra'}
                    onValueChange={(val) => setVehicleForm((prev) => ({ ...prev, stationId: val }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select station" />
                    </SelectTrigger>
                    <SelectContent>
                      {stations.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="form-row">
                  <label>Assign Driver Name</label>
                  <DriverSelect
                    value={vehicleForm.currentDriver || ''}
                    onChange={(val) =>
                      setVehicleForm((prev) => ({ ...prev, currentDriver: val }))
                    }
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setIsAddVehicleOpen(false)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn btn-primary">
                  {submitting ? 'Saving...' : 'Save Registry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM RETIRE VEHICLE MODAL */}
      <ConfirmModal
        isOpen={Boolean(deletingVehicle)}
        title={`Retire Vehicle ${deletingVehicle?.plateNumber || ''}?`}
        description={`Are you sure you want to retire ${deletingVehicle?.plateNumber} (${deletingVehicle?.make} ${deletingVehicle?.model}) from the DVLA registry? Associated maintenance, fuel, trip, and assignment records for this unit will also be removed.`}
        confirmLabel="Retire Vehicle"
        variant="danger"
        loading={submitting}
        onConfirm={handleConfirmDeleteVehicle}
        onCancel={() => setDeletingVehicle(null)}
      />
    </>
  );
}

export default function VehiclesPage() {
  return (
    <Suspense
      fallback={
        <div className="glass-panel" style={{ display: 'flex', justifyContent: 'center', padding: '56px 24px' }}>
          <LogoSpinner size="md" label="Loading Fleet Registry..." />
        </div>
      }
    >
      <VehiclesPageContent />
    </Suspense>
  );
}
