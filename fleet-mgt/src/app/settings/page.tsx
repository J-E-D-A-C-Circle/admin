'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  User,
  MapPin,
  Sliders,
  RotateCcw,
  Play,
  Plus,
  Trash2,
  Edit3,
  X,
  Database,
  ShieldCheck,
  Award,
  Wrench,
  Layers,
  KeyRound,
  Users,
} from 'lucide-react';
import { useFleet } from '@/context/FleetContext';
import type { Station, CMSData, AuthUser } from '@/types/fleet';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ConfirmModal } from '@/components/ui/confirm-modal';
import { useToast } from '@/components/ui/toast';
import {
  canManageSettings,
  canManageUsers,
  canOperateFleet,
  FLEET_ROLES,
} from '@/lib/rbac';

export default function SettingsPage() {
  const toast = useToast();
  const {
    currentUser,
    vehicles,
    drivers,
    assignmentLogs,
    stations,
    systemSettings,
    cmsData,
    updateSettings,
    addStation,
    updateStation,
    deleteStation,
    addCMSItem,
    deleteCMSItem,
    resetDatabase,
    simulateFleetTravel,
  } = useFleet();

  const isSettingsAdmin = canManageSettings(currentUser?.role);
  const isSuperAdmin = canManageUsers(currentUser?.role);
  const canSimulate = canOperateFleet(currentUser?.role);

  // Profile Form State
  const [adminName, setAdminName] = useState(systemSettings.adminName);
  const [adminBranch, setAdminBranch] = useState(systemSettings.adminBranch);

  // Threshold Constants State
  const [roadWorthyThreshold, setRoadWorthyThreshold] = useState(systemSettings.roadWorthyThreshold);
  const [insuranceThreshold, setInsuranceThreshold] = useState(systemSettings.insuranceThreshold || 30);
  const [serviceReminderThreshold, setServiceReminderThreshold] = useState(
    systemSettings.serviceReminderThreshold || 14
  );
  const [serviceMonthsThreshold, setServiceMonthsThreshold] = useState(
    systemSettings.serviceMonthsThreshold || 3
  );
  const [serviceMileageThreshold, setServiceMileageThreshold] = useState(
    systemSettings.serviceMileageThreshold || 5000
  );
  const [fuelPricePerLiter, setFuelPricePerLiter] = useState(systemSettings.fuelPricePerLiter);

  // Re-sync local state whenever systemSettings updates (bootstrap / reset)
  useEffect(() => {
    setAdminName(systemSettings.adminName);
    setAdminBranch(systemSettings.adminBranch);
    setRoadWorthyThreshold(systemSettings.roadWorthyThreshold);
    setInsuranceThreshold(systemSettings.insuranceThreshold || 30);
    setServiceReminderThreshold(systemSettings.serviceReminderThreshold || 14);
    setServiceMonthsThreshold(systemSettings.serviceMonthsThreshold || 3);
    setServiceMileageThreshold(systemSettings.serviceMileageThreshold || 5000);
    setFuelPricePerLiter(systemSettings.fuelPricePerLiter);
  }, [systemSettings]);

  // Self-service Password Change State
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [pwSaving, setPwSaving] = useState(false);

  // CMS Management State
  const [activeCmsCategory, setActiveCmsCategory] = useState<keyof CMSData>('insuranceCompanies');
  const [newCmsItemText, setNewCmsItemText] = useState('');

  // Station Modal States
  const [isStationModalOpen, setIsStationModalOpen] = useState(false);
  const [editingStation, setEditingStation] = useState<Station | null>(null);
  const [deletingStation, setDeletingStation] = useState<Station | null>(null);
  const [stationForm, setStationForm] = useState({ name: '', location: '', code: '' });

  // Reset Confirmation Modal
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Super Admin User Management State
  const [usersList, setUsersList] = useState<AuthUser[]>([]);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AuthUser | null>(null);
  const [deletingUser, setDeletingUser] = useState<AuthUser | null>(null);
  const [userForm, setUserForm] = useState({
    username: '',
    name: '',
    email: '',
    role: 'Transport Officer',
    password: '',
  });

  const loadUsers = useCallback(async () => {
    if (!isSuperAdmin) return;
    try {
      const res = await fetch('/api/users', { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as { users: AuthUser[] };
        setUsersList(data.users || []);
      }
    } catch {
      // ignore
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  // Save Profile
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await updateSettings({ adminName, adminBranch });
      toast.success('Profile configurations updated successfully.', 'Profile Saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSubmitting(false);
    }
  };

  // Save Constants
  const handleSaveConstants = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await updateSettings({
        roadWorthyThreshold: Number(roadWorthyThreshold) || 30,
        insuranceThreshold: Number(insuranceThreshold) || 30,
        serviceReminderThreshold: Number(serviceReminderThreshold) || 14,
        serviceMonthsThreshold: Number(serviceMonthsThreshold) || 3,
        serviceMileageThreshold: Number(serviceMileageThreshold) || 5000,
        fuelPricePerLiter: Number(fuelPricePerLiter) || 15,
      });
      toast.success('System operational thresholds updated.', 'Thresholds Updated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save thresholds.');
    } finally {
      setSubmitting(false);
    }
  };

  // Self-service password change
  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error('New password and confirmation do not match.', 'Password Mismatch');
      return;
    }
    if (passwordForm.newPassword.length < 6) {
      toast.error('New password must be at least 6 characters.', 'Weak Password');
      return;
    }
    setPwSaving(true);
    try {
      const res = await fetch('/api/auth/password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: passwordForm.currentPassword,
          newPassword: passwordForm.newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Password update failed');
      toast.success('Your account password has been updated.', 'Password Changed');
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Password update failed.');
    } finally {
      setPwSaving(false);
    }
  };

  // Add CMS Item (only show success toast when API succeeds)
  const handleAddCmsItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCmsItemText.trim();
    if (!trimmed) return;
    if (cmsData[activeCmsCategory].some((i) => i.toLowerCase() === trimmed.toLowerCase())) {
      toast.warning(`"${trimmed}" already exists in this CMS list.`, 'Duplicate Option');
      return;
    }
    const ok = await addCMSItem(activeCmsCategory, trimmed);
    if (ok) {
      toast.success(`Added "${trimmed}" to CMS options.`, 'CMS Updated');
      setNewCmsItemText('');
    }
  };

  const handleDeleteCmsItem = async (item: string) => {
    if (cmsData[activeCmsCategory].length <= 1) {
      toast.warning(
        'Cannot remove the last remaining option in a required CMS category.',
        'Minimum Option Required'
      );
      return;
    }
    const ok = await deleteCMSItem(activeCmsCategory, item);
    if (ok) {
      toast.success(`Removed "${item}" from CMS options.`, 'CMS Updated');
    }
  };

  // Save Station (guards duplicate IDs/codes)
  const handleSaveStation = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = stationForm.name.trim();
    const location = stationForm.location.trim();
    const code = stationForm.code.trim().toUpperCase();
    if (!name || !location || !code) return;

    setSubmitting(true);
    try {
      if (editingStation) {
        await updateStation({
          ...editingStation,
          name,
          location,
          code,
        });
        toast.success(`Station "${name}" updated.`, 'Station Updated');
        setEditingStation(null);
      } else {
        const candidateId = name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        if (
          stations.some(
            (s) =>
              s.id.toLowerCase() === candidateId || s.code.toLowerCase() === code.toLowerCase()
          )
        ) {
          toast.warning(
            `A depot with name/ID "${candidateId}" or code "${code}" already exists.`,
            'Duplicate Depot'
          );
          return;
        }
        await addStation({ id: candidateId, name, location, code });
        toast.success(`Station "${name}" added.`, 'Station Added');
      }
      setIsStationModalOpen(false);
      setStationForm({ name: '', location: '', code: '' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save station.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestDeleteStation = (station: Station) => {
    const vCount = vehicles.filter((v) => v.stationId === station.id).length;
    const dCount = drivers.filter((d) => d.stationId === station.id).length;
    const aCount = assignmentLogs.filter((a) => a.stationId === station.id).length;
    if (vCount > 0 || dCount > 0 || aCount > 0) {
      const reasons: string[] = [];
      if (vCount > 0) reasons.push(`${vCount} vehicle(s)`);
      if (dCount > 0) reasons.push(`${dCount} driver(s)`);
      if (aCount > 0) reasons.push(`${aCount} assignment log(s)`);
      toast.warning(
        `Cannot delete "${station.name}" because it is referenced by ${reasons.join(', ')}. Reassign them first.`,
        'Station In Use'
      );
      return;
    }
    setDeletingStation(station);
  };

  const handleConfirmDeleteStation = async () => {
    if (!deletingStation) return;
    setSubmitting(true);
    try {
      await deleteStation(deletingStation.id);
      toast.success(`Depot "${deletingStation.name}" retired.`, 'Station Removed');
      setDeletingStation(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete station.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmResetDatabase = async () => {
    setSubmitting(true);
    try {
      await resetDatabase();
      setIsResetConfirmOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Database reset failed.');
    } finally {
      setSubmitting(false);
    }
  };

  // Super Admin User CRUD
  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingUser) {
        const res = await fetch(`/api/users/${editingUser.id}`, {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: userForm.name,
            email: userForm.email,
            role: userForm.role,
            password: userForm.password || undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || 'Failed to update user');
        toast.success(`Updated user "${editingUser.username}".`, 'User Updated');
      } else {
        const res = await fetch('/api/users', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(userForm),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || 'Failed to create user');
        toast.success(`Created user "${userForm.username}".`, 'User Created');
      }
      setIsUserModalOpen(false);
      setEditingUser(null);
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save user.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deletingUser) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/users/${deletingUser.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to delete user');
      toast.success(`Deleted user "${deletingUser.username}".`, 'User Deleted');
      setDeletingUser(null);
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete user.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="view-container">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }} className="no-print">
          {/* PROFILE & ALERTS SYSTEM GRIDS */}
          <div className="dashboard-split">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
              {/* Profile Config Form */}
              <div className="glass-panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <User style={{ height: '20px', width: '20px', color: 'var(--primary-gold)' }} />
                    <div>
                      <h4>Branch &amp; Registry Configuration</h4>
                      <p>Set system branch details displayed on official fleet headers</p>
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={handleSaveProfile}
                  style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
                >
                  <div className="form-row">
                    <label>Default Registry Officer</label>
                    <input
                      type="text"
                      className="form-input"
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      disabled={!isSettingsAdmin}
                      required
                    />
                  </div>
                  <div className="form-row">
                    <label>Office / Branch Location</label>
                    <input
                      type="text"
                      className="form-input"
                      value={adminBranch}
                      onChange={(e) => setAdminBranch(e.target.value)}
                      disabled={!isSettingsAdmin}
                      required
                    />
                  </div>
                  {isSettingsAdmin && (
                    <button
                      type="submit"
                      disabled={submitting}
                      className="btn btn-primary"
                      style={{ alignSelf: 'flex-end', fontSize: '0.75rem', padding: '8px 14px' }}
                    >
                      Save Branch Details
                    </button>
                  )}
                </form>
              </div>

              {/* Operations Rules Form */}
              <div className="glass-panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <Sliders style={{ height: '20px', width: '20px', color: 'var(--primary-gold)' }} />
                    <div>
                      <h4>System Threshold Rules</h4>
                      <p>Adjust alert parameters for Road Worthy, Insurance, and Servicing</p>
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={handleSaveConstants}
                  style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
                >
                  <div className="form-grid-3">
                    <div className="form-row">
                      <label>Road Worthy Notice (days)</label>
                      <input
                        type="number"
                        min="1"
                        className="form-input"
                        value={roadWorthyThreshold}
                        onChange={(e) => setRoadWorthyThreshold(Number(e.target.value))}
                        disabled={!isSettingsAdmin}
                        required
                      />
                    </div>
                    <div className="form-row">
                      <label>Insurance Notice (days)</label>
                      <input
                        type="number"
                        min="1"
                        className="form-input"
                        value={insuranceThreshold}
                        onChange={(e) => setInsuranceThreshold(Number(e.target.value))}
                        disabled={!isSettingsAdmin}
                        required
                      />
                    </div>
                    <div className="form-row">
                      <label>Service Reminder (days)</label>
                      <input
                        type="number"
                        min="1"
                        className="form-input"
                        value={serviceReminderThreshold}
                        onChange={(e) => setServiceReminderThreshold(Number(e.target.value))}
                        disabled={!isSettingsAdmin}
                        required
                      />
                    </div>
                  </div>

                  <div className="form-grid-3">
                    <div className="form-row">
                      <label>Servicing Interval (Months)</label>
                      <input
                        type="number"
                        min="1"
                        className="form-input"
                        value={serviceMonthsThreshold}
                        onChange={(e) => setServiceMonthsThreshold(Number(e.target.value))}
                        disabled={!isSettingsAdmin}
                        required
                      />
                    </div>
                    <div className="form-row">
                      <label>Servicing Mileage (km)</label>
                      <input
                        type="number"
                        min="500"
                        step="500"
                        className="form-input"
                        value={serviceMileageThreshold}
                        onChange={(e) => setServiceMileageThreshold(Number(e.target.value))}
                        disabled={!isSettingsAdmin}
                        required
                      />
                    </div>
                    <div className="form-row">
                      <label>Fuel Benchmark (GHS/L)</label>
                      <input
                        type="number"
                        min="0.1"
                        step="0.01"
                        className="form-input"
                        value={fuelPricePerLiter}
                        onChange={(e) => setFuelPricePerLiter(Number(e.target.value))}
                        disabled={!isSettingsAdmin}
                        required
                      />
                    </div>
                  </div>

                  {isSettingsAdmin && (
                    <button
                      type="submit"
                      disabled={submitting}
                      className="btn btn-primary"
                      style={{ alignSelf: 'flex-end', fontSize: '0.75rem', padding: '8px 14px' }}
                    >
                      Save Thresholds
                    </button>
                  )}
                </form>
              </div>
            </div>

            {/* Right: Account Security + Operations Tools */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              {/* Self-Service Password Update */}
              <div className="glass-panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <KeyRound style={{ height: '20px', width: '20px', color: 'var(--primary-gold)' }} />
                    <div>
                      <h4>Account Security</h4>
                      <p>Signed in as {currentUser?.username} ({currentUser?.role})</p>
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={handleChangeOwnPassword}
                  style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
                >
                  <div className="form-row">
                    <label>Current Password</label>
                    <input
                      type="password"
                      className="form-input"
                      value={passwordForm.currentPassword}
                      onChange={(e) =>
                        setPasswordForm((prev) => ({ ...prev, currentPassword: e.target.value }))
                      }
                      required
                    />
                  </div>
                  <div className="form-row">
                    <label>New Password (min 6 chars)</label>
                    <input
                      type="password"
                      className="form-input"
                      value={passwordForm.newPassword}
                      onChange={(e) =>
                        setPasswordForm((prev) => ({ ...prev, newPassword: e.target.value }))
                      }
                      required
                    />
                  </div>
                  <div className="form-row">
                    <label>Confirm New Password</label>
                    <input
                      type="password"
                      className="form-input"
                      value={passwordForm.confirmPassword}
                      onChange={(e) =>
                        setPasswordForm((prev) => ({ ...prev, confirmPassword: e.target.value }))
                      }
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={pwSaving}
                    className="btn btn-primary"
                    style={{ width: '100%', fontSize: '0.76rem' }}
                  >
                    {pwSaving ? 'Updating Password...' : 'Update My Password'}
                  </button>
                </form>
              </div>

              {/* Operational Simulation & Super Admin Reset */}
              <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="panel-header" style={{ marginBottom: 0 }}>
                  <div className="panel-title">
                    <RotateCcw style={{ height: '20px', width: '20px', color: 'var(--primary-gold)' }} />
                    <div>
                      <h4>System Utilities</h4>
                      <p>Travel simulation &amp; database restoration</p>
                    </div>
                  </div>
                </div>

                {canSimulate && (
                  <div
                    style={{
                      padding: '14px',
                      background: 'var(--bg-inset)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--primary-gold)' }}>
                      Fleet Distance Simulation
                    </span>
                    <p style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                      Appends simulated fuel &amp; mileage dispatches for active units into MySQL.
                    </p>
                    <button
                      type="button"
                      onClick={simulateFleetTravel}
                      className="btn btn-secondary"
                      style={{ fontSize: '0.75rem', width: '100%', padding: '9px 0' }}
                    >
                      <Play style={{ height: '12px', width: '12px' }} />
                      <span>Run Travel Simulation</span>
                    </button>
                  </div>
                )}

                {isSuperAdmin && (
                  <div
                    style={{
                      padding: '14px',
                      background: 'rgba(239, 68, 68, 0.04)',
                      border: '1px solid rgba(239, 68, 68, 0.16)',
                      borderRadius: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--danger)' }}>
                      System Factory Reset (Super Admin)
                    </span>
                    <p style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                      Restores vehicles, drivers, stations, logs, CMS, and thresholds to initial
                      DVLA seed records. User accounts are preserved.
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsResetConfirmOpen(true)}
                      className="btn btn-danger"
                      style={{ fontSize: '0.75rem', width: '100%', padding: '9px 0' }}
                    >
                      Reset System Database
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* CMS MANAGEMENT PANEL */}
          <div className="glass-panel">
            <div className="panel-header">
              <div className="panel-title">
                <Database style={{ height: '20px', width: '20px', color: 'var(--primary-gold)' }} />
                <div>
                  <h4>CMS Master Dropdown Management</h4>
                  <p>Configure options for Insurance Companies, Designations, License Classes, and Service Categories</p>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div
                style={{
                  display: 'flex',
                  gap: '10px',
                  flexWrap: 'wrap',
                  borderBottom: '1px solid var(--border-color)',
                  paddingBottom: '12px',
                }}
              >
                <button
                  type="button"
                  onClick={() => setActiveCmsCategory('insuranceCompanies')}
                  className={`btn ${activeCmsCategory === 'insuranceCompanies' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ fontSize: '0.75rem', padding: '6px 14px' }}
                >
                  <ShieldCheck style={{ height: '14px', width: '14px' }} />
                  Insurance Partners ({cmsData.insuranceCompanies.length})
                </button>

                <button
                  type="button"
                  onClick={() => setActiveCmsCategory('vehicleDesignations')}
                  className={`btn ${activeCmsCategory === 'vehicleDesignations' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ fontSize: '0.75rem', padding: '6px 14px' }}
                >
                  <Layers style={{ height: '14px', width: '14px' }} />
                  Vehicle Designations ({cmsData.vehicleDesignations.length})
                </button>

                <button
                  type="button"
                  onClick={() => setActiveCmsCategory('licenseClasses')}
                  className={`btn ${activeCmsCategory === 'licenseClasses' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ fontSize: '0.75rem', padding: '6px 14px' }}
                >
                  <Award style={{ height: '14px', width: '14px' }} />
                  Licence Classes ({cmsData.licenseClasses.length})
                </button>

                <button
                  type="button"
                  onClick={() => setActiveCmsCategory('serviceTypes')}
                  className={`btn ${activeCmsCategory === 'serviceTypes' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ fontSize: '0.75rem', padding: '6px 14px' }}
                >
                  <Wrench style={{ height: '14px', width: '14px' }} />
                  Service Categories ({cmsData.serviceTypes.length})
                </button>
              </div>

              {isSettingsAdmin && (
                <form onSubmit={handleAddCmsItem} style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                  <input
                    type="text"
                    className="form-input"
                    style={{ fontSize: '0.8rem', maxWidth: '400px' }}
                    placeholder={`Add new ${
                      activeCmsCategory === 'insuranceCompanies'
                        ? 'Insurance Company'
                        : activeCmsCategory === 'vehicleDesignations'
                        ? 'Vehicle Designation'
                        : activeCmsCategory === 'licenseClasses'
                        ? 'Licence Class'
                        : 'Service Category'
                    }...`}
                    value={newCmsItemText}
                    onChange={(e) => setNewCmsItemText(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary" style={{ fontSize: '0.75rem', padding: '8px 16px' }}>
                    <Plus style={{ height: '14px', width: '14px' }} />
                    <span>Add Option</span>
                  </button>
                </form>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '12px' }}>
                {cmsData[activeCmsCategory].map((item) => (
                  <div
                    key={item}
                    style={{
                      padding: '10px 14px',
                      background: 'var(--bg-inset)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '8px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '0.8rem',
                    }}
                  >
                    <span style={{ color: 'var(--text-bright)', fontWeight: 500 }}>{item}</span>
                    {isSettingsAdmin && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCmsItem(item)}
                        className="card-action-btn delete"
                        title="Remove option"
                      >
                        <Trash2 style={{ height: '13px', width: '13px' }} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* STATION REGISTRY MANAGEMENT PANEL */}
          <div className="glass-panel">
            <div className="panel-header">
              <div className="panel-title">
                <MapPin style={{ height: '20px', width: '20px', color: 'var(--primary-gold)' }} />
                <div>
                  <h4>Operational Stations / Depots</h4>
                  <p>Register and manage geographic stations across DVLA regions</p>
                </div>
              </div>
              {isSettingsAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingStation(null);
                    setStationForm({ name: '', location: '', code: '' });
                    setIsStationModalOpen(true);
                  }}
                  className="btn btn-primary"
                  style={{ fontSize: '0.75rem', padding: '8px 14px' }}
                >
                  <Plus style={{ height: '14px', width: '14px' }} />
                  <span>Add Station</span>
                </button>
              )}
            </div>

            <div className="table-container">
              <table className="custom-table" style={{ fontSize: '0.78rem' }}>
                <thead>
                  <tr>
                    <th>Depot Name</th>
                    <th>Depot Code</th>
                    <th>Geographic Region</th>
                    <th>Vehicles / Drivers</th>
                    {isSettingsAdmin && <th>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {stations.map((station) => {
                    const vCount = vehicles.filter((v) => v.stationId === station.id).length;
                    const dCount = drivers.filter((d) => d.stationId === station.id).length;
                    return (
                      <tr key={station.id}>
                        <td>
                          <strong style={{ color: 'var(--text-title)', fontSize: '0.82rem' }}>
                            {station.name}
                          </strong>
                        </td>
                        <td>
                          <span className="station-code">{station.code}</span>
                        </td>
                        <td style={{ color: 'var(--text-muted)' }}>{station.location}</td>
                        <td style={{ fontWeight: 600 }}>
                          {vCount} vehicle(s) &bull; {dCount} driver(s)
                        </td>
                        {isSettingsAdmin && (
                          <td>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingStation(station);
                                  setStationForm({
                                    name: station.name,
                                    location: station.location,
                                    code: station.code,
                                  });
                                  setIsStationModalOpen(true);
                                }}
                                className="card-action-btn"
                                title="Modify details"
                              >
                                <Edit3 style={{ height: '13px', width: '13px' }} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRequestDeleteStation(station)}
                                className="card-action-btn delete"
                                title="Retire depot"
                              >
                                <Trash2 style={{ height: '13px', width: '13px' }} />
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
          </div>

          {/* SUPER ADMIN: USER ADMINISTRATION PANEL */}
          {isSuperAdmin && (
            <div className="glass-panel">
              <div className="panel-header">
                <div className="panel-title">
                  <Users style={{ height: '20px', width: '20px', color: 'var(--primary-gold)' }} />
                  <div>
                    <h4>User &amp; Role Administration (Super Admin)</h4>
                    <p>Manage Fleet Management accounts and RBAC access levels</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingUser(null);
                    setUserForm({
                      username: '',
                      name: '',
                      email: '',
                      role: 'Transport Officer',
                      password: '',
                    });
                    setIsUserModalOpen(true);
                  }}
                  className="btn btn-primary"
                  style={{ fontSize: '0.75rem', padding: '8px 14px' }}
                >
                  <Plus style={{ height: '14px', width: '14px' }} />
                  <span>Add User</span>
                </button>
              </div>

              <div className="table-container">
                <table className="custom-table" style={{ fontSize: '0.78rem' }}>
                  <thead>
                    <tr>
                      <th>Username</th>
                      <th>Full Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usersList.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <strong style={{ color: 'var(--text-title)' }}>{u.username}</strong>
                        </td>
                        <td>{u.name}</td>
                        <td style={{ color: 'var(--text-muted)' }}>{u.email}</td>
                        <td>
                          <span
                            className={`badge ${
                              u.role === 'Super Admin'
                                ? 'badge-out'
                                : u.role === 'Fleet Manager'
                                ? 'badge-service'
                                : u.role === 'Fleet Auditor'
                                ? 'badge-maintenance'
                                : 'badge-active'
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '8px' }}>
                            <button
                              type="button"
                              className="card-action-btn"
                              title="Edit user"
                              onClick={() => {
                                setEditingUser(u);
                                setUserForm({
                                  username: u.username,
                                  name: u.name,
                                  email: u.email,
                                  role: u.role,
                                  password: '',
                                });
                                setIsUserModalOpen(true);
                              }}
                            >
                              <Edit3 style={{ height: '13px', width: '13px' }} />
                            </button>
                            {u.id !== currentUser?.id && (
                              <button
                                type="button"
                                className="card-action-btn delete"
                                title="Delete user"
                                onClick={() => setDeletingUser(u)}
                              >
                                <Trash2 style={{ height: '13px', width: '13px' }} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ADD / EDIT STATION MODAL */}
      {isStationModalOpen && (
        <div className="modal-overlay no-print" onClick={() => setIsStationModalOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editingStation ? 'Modify Station Info' : 'Add Depot Location'}</h3>
              <button
                type="button"
                onClick={() => setIsStationModalOpen(false)}
                className="modal-close-btn"
              >
                <X style={{ height: '18px', width: '18px' }} />
              </button>
            </div>

            <form
              onSubmit={handleSaveStation}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div className="form-row">
                <label>Station Name</label>
                <input
                  type="text"
                  placeholder="e.g. Cape Coast Depot"
                  className="form-input"
                  value={stationForm.name}
                  onChange={(e) => setStationForm((prev) => ({ ...prev, name: e.target.value }))}
                  required
                />
              </div>

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Region Location</label>
                  <input
                    type="text"
                    placeholder="e.g. Central Region"
                    className="form-input"
                    value={stationForm.location}
                    onChange={(e) =>
                      setStationForm((prev) => ({ ...prev, location: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Depot Code</label>
                  <input
                    type="text"
                    placeholder="e.g. CCT-05"
                    className="form-input"
                    value={stationForm.code}
                    onChange={(e) => setStationForm((prev) => ({ ...prev, code: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setIsStationModalOpen(false)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn btn-primary">
                  {submitting ? 'Saving...' : 'Save Station'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT USER MODAL */}
      {isUserModalOpen && (
        <div className="modal-overlay no-print" onClick={() => setIsUserModalOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editingUser ? `Edit User: ${editingUser.username}` : 'Create Fleet Account'}</h3>
              <button
                type="button"
                onClick={() => setIsUserModalOpen(false)}
                className="modal-close-btn"
              >
                <X style={{ height: '18px', width: '18px' }} />
              </button>
            </div>

            <form
              onSubmit={handleSaveUser}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              {!editingUser && (
                <div className="form-row">
                  <label>Username</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. officer_kumasi"
                    value={userForm.username}
                    onChange={(e) => setUserForm((prev) => ({ ...prev, username: e.target.value }))}
                    required
                  />
                </div>
              )}

              <div className="form-grid-2">
                <div className="form-row">
                  <label>Full Name</label>
                  <input
                    type="text"
                    className="form-input"
                    value={userForm.name}
                    onChange={(e) => setUserForm((prev) => ({ ...prev, name: e.target.value }))}
                    required
                  />
                </div>
                <div className="form-row">
                  <label>Role</label>
                  <Select
                    value={userForm.role}
                    onValueChange={(val) => setUserForm((prev) => ({ ...prev, role: val }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FLEET_ROLES.map((r) => (
                        <SelectItem key={r} value={r}>
                          {r}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="form-row">
                <label>Email Address</label>
                <input
                  type="email"
                  className="form-input"
                  value={userForm.email}
                  onChange={(e) => setUserForm((prev) => ({ ...prev, email: e.target.value }))}
                  required
                />
              </div>

              <div className="form-row">
                <label>
                  {editingUser
                    ? 'Reset Password (leave blank to keep current)'
                    : 'Initial Password (min 6 chars)'}
                </label>
                <input
                  type="password"
                  className="form-input"
                  value={userForm.password}
                  onChange={(e) => setUserForm((prev) => ({ ...prev, password: e.target.value }))}
                  required={!editingUser}
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setIsUserModalOpen(false)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn btn-primary">
                  {submitting ? 'Saving...' : editingUser ? 'Update Account' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRMATION MODALS */}
      <ConfirmModal
        isOpen={Boolean(deletingStation)}
        title={`Retire Station "${deletingStation?.name || ''}"?`}
        description={`Are you sure you want to retire depot "${deletingStation?.name}" (${deletingStation?.code})?`}
        confirmLabel="Retire Depot"
        variant="danger"
        loading={submitting}
        onConfirm={handleConfirmDeleteStation}
        onCancel={() => setDeletingStation(null)}
      />

      <ConfirmModal
        isOpen={isResetConfirmOpen}
        title="Confirm System Factory Reset"
        description="This will permanently erase custom vehicles, drivers, fuel logs, maintenance records, and trips, restoring the initial DVLA seed dataset. User accounts are preserved."
        confirmLabel="Reset Fleet Database"
        variant="danger"
        requireText="RESET"
        loading={submitting}
        onConfirm={handleConfirmResetDatabase}
        onCancel={() => setIsResetConfirmOpen(false)}
      />

      <ConfirmModal
        isOpen={Boolean(deletingUser)}
        title={`Delete Account "${deletingUser?.username || ''}"?`}
        description={`Are you sure you want to permanently remove "${deletingUser?.name}" (${deletingUser?.role})?`}
        confirmLabel="Delete Account"
        variant="danger"
        loading={submitting}
        onConfirm={handleConfirmDeleteUser}
        onCancel={() => setDeletingUser(null)}
      />
    </>
  );
}
