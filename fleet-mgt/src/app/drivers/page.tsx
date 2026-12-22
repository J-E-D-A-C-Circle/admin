'use client';

import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Search,
  Filter,
  Plus,
  Phone,
  Mail,
  FileText,
  Edit3,
  Trash2,
  X,
  Car,
  MapPin,
  ShieldAlert,
  HeartPulse,
} from 'lucide-react';
import { useFleet } from '@/context/FleetContext';
import type { Driver, DriverStatus } from '@/types/fleet';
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
import { canOperateFleet } from '@/lib/rbac';

function DriversPageContent() {
  const toast = useToast();
  const searchParams = useSearchParams();
  const {
    currentUser,
    drivers,
    vehicles,
    stations,
    cmsData,
    addDriver,
    updateDriver,
    deleteDriver,
  } = useFleet();

  const canWrite = canOperateFleet(currentUser?.role);
  const today = todayISO();

  const [driverSearch, setDriverSearch] = useState('');
  const [stationFilter, setStationFilter] = useState<string>('All');
  const [licenseClassFilter, setLicenseClassFilter] = useState<string>('All');
  const [complianceFilter, setComplianceFilter] = useState<string>('All');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(9);

  useEffect(() => {
    const q = searchParams.get('q');
    if (q) setDriverSearch(q);
  }, [searchParams]);

  const [isAddDriverOpen, setIsAddDriverOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [deletingDriver, setDeletingDriver] = useState<Driver | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const createEmptyDriverForm = (): Partial<Driver> => ({
    name: '',
    licenseNumber: '',
    phone: '',
    email: '',
    licenseClass: cmsData.licenseClasses[1] || 'Class B',
    stationId: stations[0]?.id || 'accra',
    licenseExpiry: addYearsISO(today, 2),
    medicalCertExpiry: addYearsISO(today, 1),
    status: 'Active',
  });

  const [driverForm, setDriverForm] = useState<Partial<Driver>>(createEmptyDriverForm);

  const handleSaveDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driverForm.name || !driverForm.licenseNumber || !driverForm.phone) return;
    setSubmitting(true);

    try {
      if (editingDriver) {
        await updateDriver({
          ...editingDriver,
          ...driverForm,
        } as Driver);
        toast.success(`Updated driver profile for ${driverForm.name}.`, 'Driver Updated');
        setEditingDriver(null);
      } else {
        await addDriver(driverForm);
        toast.success(`Driver ${driverForm.name} registered successfully.`, 'Driver Registered');
      }
      setIsAddDriverOpen(false);
      setDriverForm(createEmptyDriverForm());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save driver.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditDriverClick = (driver: Driver) => {
    setEditingDriver(driver);
    setDriverForm({
      ...driver,
      status: driver.status || 'Active',
    });
    setIsAddDriverOpen(true);
  };

  const handleConfirmDeleteDriver = async () => {
    if (!deletingDriver) return;
    setSubmitting(true);
    try {
      await deleteDriver(deletingDriver.id);
      toast.success(`Driver ${deletingDriver.name} removed from roster.`, 'Driver Removed');
      setDeletingDriver(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete driver.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredDrivers = useMemo(() => {
    const q = driverSearch.trim().toLowerCase();
    return drivers.filter((d) => {
      const matchesSearch =
        !q ||
        d.name.toLowerCase().includes(q) ||
        d.licenseNumber.toLowerCase().includes(q) ||
        d.phone.includes(q) ||
        d.email.toLowerCase().includes(q);
      const matchesStation = stationFilter === 'All' || d.stationId === stationFilter;
      const matchesClass = licenseClassFilter === 'All' || d.licenseClass === licenseClassFilter;

      const licDays = d.licenseExpiry ? daysFromToday(d.licenseExpiry) : 999;
      const medDays = d.medicalCertExpiry ? daysFromToday(d.medicalCertExpiry) : 999;
      const minDays = Math.min(licDays, medDays);

      const matchesCompliance =
        complianceFilter === 'All' ||
        (complianceFilter === 'Expired' && minDays < 0) ||
        (complianceFilter === 'ExpiringSoon' && minDays >= 0 && minDays <= 30) ||
        (complianceFilter === 'Valid' && minDays > 30);

      return matchesSearch && matchesStation && matchesClass && matchesCompliance;
    });
  }, [drivers, driverSearch, stationFilter, licenseClassFilter, complianceFilter]);

  useEffect(() => {
    setPage(1);
  }, [driverSearch, stationFilter, licenseClassFilter, complianceFilter]);

  const paginatedDrivers = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredDrivers.slice(start, start + pageSize);
  }, [filteredDrivers, page, pageSize]);

  const getAssignedVehicle = (driverName: string) =>
    vehicles.find((v) => v.currentDriver.trim().toLowerCase() === driverName.trim().toLowerCase());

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
                  placeholder="Search driver name, license, phone..."
                  className="form-input"
                  value={driverSearch}
                  onChange={(e) => setDriverSearch(e.target.value)}
                />
              </div>

              <div className="filter-select-wrapper">
                <Filter style={{ height: '14px', width: '14px' }} />
                <Select value={stationFilter} onValueChange={setStationFilter}>
                  <SelectTrigger style={{ fontSize: '0.75rem', width: '170px' }}>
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

              <Select value={licenseClassFilter} onValueChange={setLicenseClassFilter}>
                <SelectTrigger style={{ fontSize: '0.75rem', width: '135px' }}>
                  <SelectValue placeholder="All Classes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Classes</SelectItem>
                  {cmsData.licenseClasses.map((lc) => (
                    <SelectItem key={lc} value={lc}>
                      {lc}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={complianceFilter} onValueChange={setComplianceFilter}>
                <SelectTrigger style={{ fontSize: '0.75rem', width: '155px' }}>
                  <SelectValue placeholder="All Compliance" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Compliance</SelectItem>
                  <SelectItem value="Expired">Expired Docs</SelectItem>
                  <SelectItem value="ExpiringSoon">Expiring &le; 30d</SelectItem>
                  <SelectItem value="Valid">Valid</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {canWrite && (
              <button
                type="button"
                onClick={() => {
                  setEditingDriver(null);
                  setDriverForm(createEmptyDriverForm());
                  setIsAddDriverOpen(true);
                }}
                className="btn btn-primary"
                style={{ fontSize: '0.8rem', padding: '10px 16px' }}
              >
                <Plus style={{ height: '16px', width: '16px' }} />
                <span>Register Driver</span>
              </button>
            )}
          </div>

          {/* DRIVER CARDS */}
          <div className="vehicles-grid">
            {paginatedDrivers.map((driver) => {
              const assignedVehicle = getAssignedVehicle(driver.name);
              const driverStation = stations.find((s) => s.id === driver.stationId);
              const licDays = driver.licenseExpiry ? daysFromToday(driver.licenseExpiry) : null;
              const medDays = driver.medicalCertExpiry
                ? daysFromToday(driver.medicalCertExpiry)
                : null;

              return (
                <div
                  key={driver.id}
                  className="glass-panel glass-panel-hover vehicle-card"
                  style={{ minHeight: '240px', cursor: 'default' }}
                >
                  <div className="card-top-row">
                    <div className="card-title-block">
                      <span className="card-brand">
                        Driver Operator &bull; {driver.status || 'Active'}
                      </span>
                      <h4 className="card-plate" style={{ fontSize: '1.15rem' }}>
                        {driver.name}
                      </h4>
                    </div>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        padding: '4px 10px',
                        borderRadius: '6px',
                        background: 'rgba(var(--primary-gold-rgb), 0.14)',
                        color: 'var(--primary-gold)',
                        border: '1px solid rgba(var(--primary-gold-rgb), 0.28)',
                      }}
                    >
                      {driver.licenseClass || 'Class B'}
                    </span>
                  </div>

                  <div className="card-details-list">
                    <div className="card-detail-item">
                      <FileText style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
                      <span>
                        Lic: <strong>{driver.licenseNumber}</strong>
                      </span>
                    </div>

                    <div className="card-detail-item">
                      <MapPin style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
                      <span>
                        Station: <strong>{driverStation ? driverStation.name : driver.stationId}</strong>
                      </span>
                    </div>

                    <div className="card-detail-item">
                      <Phone style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
                      <span>
                        Phone: <strong>{driver.phone}</strong>
                      </span>
                    </div>

                    <div className="card-detail-item">
                      <Mail style={{ height: '14px', width: '14px', color: 'var(--primary-gold)' }} />
                      <span>
                        Email: <strong style={{ textTransform: 'none' }}>{driver.email}</strong>
                      </span>
                    </div>

                    {/* License Expiry Badge */}
                    {driver.licenseExpiry && licDays !== null && (
                      <div
                        className={`rw-expiry-badge ${
                          licDays < 0 ? 'expired' : licDays <= 30 ? 'warning' : 'ok'
                        }`}
                      >
                        <ShieldAlert style={{ height: '14px', width: '14px', flexShrink: 0 }} />
                        <div>
                          {licDays < 0 ? (
                            <span>
                              License: <strong>EXPIRED</strong> ({Math.abs(licDays)}d ago)
                            </span>
                          ) : licDays <= 30 ? (
                            <span>
                              License: <strong>Expires in {licDays}d</strong> ({driver.licenseExpiry})
                            </span>
                          ) : (
                            <span>License Exp: {driver.licenseExpiry}</span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Medical Certificate Expiry Badge */}
                    {driver.medicalCertExpiry && medDays !== null && (
                      <div
                        className={`rw-expiry-badge ${
                          medDays < 0 ? 'expired' : medDays <= 30 ? 'warning' : 'ok'
                        }`}
                        style={{ marginTop: '4px' }}
                      >
                        <HeartPulse style={{ height: '14px', width: '14px', flexShrink: 0 }} />
                        <div>
                          {medDays < 0 ? (
                            <span>
                              Medical Cert: <strong>EXPIRED</strong> ({Math.abs(medDays)}d ago)
                            </span>
                          ) : medDays <= 30 ? (
                            <span>
                              Medical Cert: <strong>Expires in {medDays}d</strong>
                            </span>
                          ) : (
                            <span>Medical Cert: {driver.medicalCertExpiry}</span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Assigned Vehicle */}
                    <div
                      className={`rw-expiry-badge ${assignedVehicle ? 'ok' : 'warning'}`}
                      style={{ marginTop: '4px' }}
                    >
                      <Car style={{ height: '14px', width: '14px', flexShrink: 0 }} />
                      <div>
                        {assignedVehicle ? (
                          <span>
                            Assigned: <strong>{assignedVehicle.plateNumber}</strong> (
                            {assignedVehicle.make} {assignedVehicle.model})
                          </span>
                        ) : (
                          <span>
                            Status: <strong>No Vehicle Assigned</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="card-footer">
                    <span className="card-vin-short" style={{ fontSize: '0.65rem' }}>
                      ID: {driver.id}
                    </span>

                    {canWrite && (
                      <div className="card-actions">
                        <button
                          type="button"
                          onClick={() => handleEditDriverClick(driver)}
                          className="card-action-btn"
                          title="Edit driver profile"
                        >
                          <Edit3 style={{ height: '14px', width: '14px' }} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingDriver(driver)}
                          className="card-action-btn delete"
                          title="Remove driver"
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

          {filteredDrivers.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }} className="glass-panel">
              <p>No drivers match the search criteria.</p>
            </div>
          ) : (
            <div className="glass-panel" style={{ padding: '14px 20px' }}>
              <Pagination
                totalItems={filteredDrivers.length}
                page={page}
                pageSize={pageSize}
                pageSizeOptions={[6, 9, 15, 30]}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
                itemLabel="drivers"
              />
            </div>
          )}
        </div>
      </div>

      {/* ADD / EDIT DRIVER MODAL */}
      {isAddDriverOpen && (
        <div className="modal-overlay no-print" onClick={() => setIsAddDriverOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editingDriver ? 'Modify Driver Profile' : 'Register New Driver'}</h3>
              <button
                type="button"
                onClick={() => setIsAddDriverOpen(false)}
                className="modal-close-btn"
              >
                <X style={{ height: '18px', width: '18px' }} />
              </button>
            </div>

            <form
              onSubmit={handleSaveDriver}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div className="form-grid-2">
                <div className="form-row">
                  <label>Full Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Emmanuel Osei"
                    className="form-input"
                    value={driverForm.name || ''}
                    onChange={(e) => setDriverForm((prev) => ({ ...prev, name: e.target.value }))}
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Duty Status</label>
                  <Select
                    value={driverForm.status || 'Active'}
                    onValueChange={(val) =>
                      setDriverForm((prev) => ({ ...prev, status: val as DriverStatus }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Active">Active</SelectItem>
                      <SelectItem value="On Leave">On Leave</SelectItem>
                      <SelectItem value="Suspended">Suspended</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-row">
                  <label>License Number</label>
                  <input
                    type="text"
                    placeholder="e.g. DL-2022091"
                    className="form-input"
                    value={driverForm.licenseNumber || ''}
                    onChange={(e) =>
                      setDriverForm((prev) => ({ ...prev, licenseNumber: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Phone Number</label>
                  <input
                    type="text"
                    placeholder="e.g. 0244112233"
                    className="form-input"
                    value={driverForm.phone || ''}
                    onChange={(e) => setDriverForm((prev) => ({ ...prev, phone: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Class of Licence</label>
                  <Select
                    value={driverForm.licenseClass || cmsData.licenseClasses[1] || 'Class B'}
                    onValueChange={(val) =>
                      setDriverForm((prev) => ({ ...prev, licenseClass: val }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select licence class" />
                    </SelectTrigger>
                    <SelectContent>
                      {cmsData.licenseClasses.map((lc) => (
                        <SelectItem key={lc} value={lc}>
                          {lc}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="form-row">
                  <label>Station Depot</label>
                  <Select
                    value={driverForm.stationId || stations[0]?.id || 'accra'}
                    onValueChange={(val) => setDriverForm((prev) => ({ ...prev, stationId: val }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select station depot" />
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
              </div>

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Driver License Expiry Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={driverForm.licenseExpiry || ''}
                    onChange={(e) =>
                      setDriverForm((prev) => ({ ...prev, licenseExpiry: e.target.value }))
                    }
                  />
                </div>
                <div className="form-row">
                  <label>Medical Certificate Expiry Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={driverForm.medicalCertExpiry || ''}
                    onChange={(e) =>
                      setDriverForm((prev) => ({ ...prev, medicalCertExpiry: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="form-row">
                <label>Email Address</label>
                <input
                  type="email"
                  placeholder="e.g. driver@dvla.gov.gh"
                  className="form-input"
                  value={driverForm.email === 'N/A' ? '' : driverForm.email || ''}
                  onChange={(e) => setDriverForm((prev) => ({ ...prev, email: e.target.value }))}
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setIsAddDriverOpen(false)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn btn-primary">
                  {submitting ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deletingDriver)}
        title={`Remove Driver ${deletingDriver?.name || ''}?`}
        description={`Are you sure you want to remove driver ${deletingDriver?.name} from the DVLA roster? Any vehicles assigned to them will be set to "Unassigned".`}
        confirmLabel="Remove Driver"
        variant="danger"
        loading={submitting}
        onConfirm={handleConfirmDeleteDriver}
        onCancel={() => setDeletingDriver(null)}
      />
    </>
  );
}

export default function DriversPage() {
  return (
    <Suspense
      fallback={
        <div className="glass-panel" style={{ display: 'flex', justifyContent: 'center', padding: '56px 24px' }}>
          <LogoSpinner size="md" label="Loading Driver Roster..." />
        </div>
      }
    >
      <DriversPageContent />
    </Suspense>
  );
}
