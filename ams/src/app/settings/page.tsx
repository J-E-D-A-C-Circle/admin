'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import {
  PERMISSION_DEFINITIONS,
  type PermissionKey,
} from '@/lib/permissions';
import {
  User,
  Users,
  Settings,
  ShieldCheck,
  UserPlus,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Lock,
  KeyRound,
  Trash2,
  X,
  Pencil,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import Link from 'next/link';
import { LogoSpinner } from '@/components/ui/logo-spinner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

type UserProfile = {
  id: number;
  username: string;
  name: string;
  email: string;
  roleId?: number;
  roleName?: string;
  role?: string;
  regionId?: number | null;
  regionName?: string | null;
  region?: string | null;
  stationId?: number | null;
  stationName?: string | null;
  station?: string | null;
  isActive?: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
};

const isStrongPassword = (pw: string) => pw.length >= 8 && /[A-Za-z]/.test(pw) && /\d/.test(pw);
const PASSWORD_POLICY_MSG = 'Password must be at least 8 characters and include at least one letter and one number.';

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<'profile' | 'users'>('profile');
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [lookups, setLookups] = useState<any>({});
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState<UserProfile | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetting, setResetting] = useState(false);

  // Edit user modal state
  const [editTarget, setEditTarget] = useState<UserProfile | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    username: '',
    email: '',
    roleId: '',
    regionId: '',
    stationId: '',
    password: '',
  });
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Self-service password change state
  const [selfPwForm, setSelfPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [savingSelfPw, setSavingSelfPw] = useState(false);

  // Confirm delete user modal state
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);

  // Per-account RBAC Permissions modal state
  const [rbacTarget, setRbacTarget] = useState<UserProfile | null>(null);
  const [rbacPermissions, setRbacPermissions] = useState<Record<string, boolean>>({});
  const [rbacDefaults, setRbacDefaults] = useState<Record<string, boolean>>({});
  const [rbacLoading, setRbacLoading] = useState(false);
  const [rbacSaving, setRbacSaving] = useState(false);
  const [rbacError, setRbacError] = useState('');

  const openRbacModal = async (user: UserProfile) => {
    setRbacTarget(user);
    setRbacLoading(true);
    setRbacError('');
    setErrorMsg('');
    try {
      const res = await api.getUserPermissions(user.id);
      setRbacPermissions(res.permissions || {});
      setRbacDefaults(res.defaults || {});
    } catch (err: unknown) {
      setRbacError(err instanceof Error ? err.message : 'Failed to load account permissions');
    } finally {
      setRbacLoading(false);
    }
  };

  // Register user form
  const [form, setForm] = useState({
    username: '',
    password: '',
    name: '',
    email: '',
    roleId: '',
    regionId: '',
    stationId: '',
  });

  const filteredStations = useMemo(() => {
    if (!form.regionId || !lookups.stations) return [];
    return lookups.stations.filter((s: any) => s.regionId === parseInt(form.regionId, 10));
  }, [form.regionId, lookups.stations]);

  const resolvedRegionName = useMemo(() => {
    if (!currentUser) return null;
    if (currentUser.regionName || currentUser.region) return currentUser.regionName || currentUser.region;
    if (currentUser.regionId && lookups.regions) {
      return lookups.regions.find((r: any) => Number(r.id) === Number(currentUser.regionId))?.name || null;
    }
    return null;
  }, [currentUser, lookups.regions]);

  const resolvedStationName = useMemo(() => {
    if (!currentUser) return null;
    if (currentUser.stationName || currentUser.station) return currentUser.stationName || currentUser.station;
    if (currentUser.stationId && lookups.stations) {
      return lookups.stations.find((s: any) => Number(s.id) === Number(currentUser.stationId))?.name || null;
    }
    return null;
  }, [currentUser, lookups.stations]);

  const currentUserId = currentUser?.userId ?? currentUser?.id;

  useEffect(() => {
    // Get logged-in user profile from client-side stored payload or local storage
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('dams_user');
      if (stored) {
        try {
          setCurrentUser(JSON.parse(stored));
        } catch (e) {
          console.error(e);
        }
      }
    }

    api.getLookups().then(setLookups).catch(console.error);
  }, []);

  useEffect(() => {
    if (activeTab === 'users' && (currentUser?.role === 'Super Admin' || currentUser?.role === 'Super_Admin')) {
      fetchUsers();
    }
  }, [activeTab, currentUser]);

  const fetchUsers = async () => {
    setLoadingUsers(true);
    try {
      const data = await api.getUsers();
      setUsersList(data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!isStrongPassword(form.password)) {
      setErrorMsg(PASSWORD_POLICY_MSG);
      return;
    }
    if (!form.roleId) {
      setErrorMsg('Please select a role for the new user.');
      return;
    }
    setSubmitting(true);

    try {
      await api.registerUser({
        username: form.username,
        password: form.password,
        name: form.name,
        email: form.email,
        roleId: parseInt(form.roleId),
        regionId: form.regionId ? parseInt(form.regionId) : null,
        stationId: form.stationId ? parseInt(form.stationId) : null,
      });

      setSuccessMsg('User registered successfully.');
      setForm({
        username: '',
        password: '',
        name: '',
        email: '',
        roleId: '',
        regionId: '',
        stationId: '',
      });
      fetchUsers();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to register user.');
    } finally {
      setSubmitting(false);
    }
  };

  const isSuperAdmin = currentUser?.role === 'Super Admin' || currentUser?.role === 'Super_Admin';

  const inputClass =
    'w-full px-3 py-2.5 bg-slate-950 border border-slate-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-lg text-slate-200 text-sm placeholder-slate-600 focus:outline-none';
  const selectClass =
    'w-full px-3 py-2.5 bg-slate-950 border border-slate-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-lg text-slate-300 text-sm focus:outline-none';
  const labelClass = 'block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5';

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-white">Settings</h1>
        <p className="text-sm text-slate-400">Manage your profile, system settings, and user permissions</p>
      </div>

      <div className="flex border-b border-slate-800 space-x-6">
        <button
          onClick={() => setActiveTab('profile')}
          className={`pb-3 text-sm font-semibold border-b-2 transition-all ${
            activeTab === 'profile'
              ? 'border-amber-500 text-amber-500'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span className="flex items-center gap-2">
            <User className="w-4 h-4" />
            My Profile
          </span>
        </button>

        {isSuperAdmin && (
          <button
            onClick={() => setActiveTab('users')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-all ${
              activeTab === 'users'
                ? 'border-amber-500 text-amber-500'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <span className="flex items-center gap-2">
              <Users className="w-4 h-4" />
              User Management
            </span>
          </button>
        )}
      </div>

      {activeTab === 'profile' && currentUser && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 p-6 bg-slate-900 border border-slate-800 rounded-xl space-y-6">
            <div>
              <h2 className="text-base font-bold text-white mb-4">Account Information</h2>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="block text-xs text-slate-500 uppercase font-semibold">Name</span>
                  <span className="text-sm font-medium text-slate-200">{currentUser.name}</span>
                </div>
                <div>
                  <span className="block text-xs text-slate-500 uppercase font-semibold">Username</span>
                  <span className="text-sm font-medium text-slate-200">{currentUser.username}</span>
                </div>
                <div>
                  <span className="block text-xs text-slate-500 uppercase font-semibold">Email</span>
                  <span className="text-sm font-medium text-slate-200">{currentUser.email || '—'}</span>
                </div>
                <div>
                  <span className="block text-xs text-slate-500 uppercase font-semibold">Role</span>
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-amber-400">
                    <ShieldCheck className="w-4 h-4" />
                    {currentUser.role}
                  </span>
                </div>
                {resolvedRegionName && (
                  <div>
                    <span className="block text-xs text-slate-500 uppercase font-semibold">Assigned Region</span>
                    <span className="text-sm font-medium text-slate-200">{resolvedRegionName}</span>
                  </div>
                )}
                {resolvedStationName && (
                  <div>
                    <span className="block text-xs text-slate-500 uppercase font-semibold">Assigned Station</span>
                    <span className="text-sm font-medium text-slate-200">{resolvedStationName}</span>
                  </div>
                )}
                {!resolvedRegionName && !resolvedStationName && (
                  <div>
                    <span className="block text-xs text-slate-500 uppercase font-semibold">Access Scope</span>
                    <span className="text-sm font-medium text-emerald-400">National Scope (All Regions &amp; Stations)</span>
                  </div>
                )}
              </div>
            </div>

            {isSuperAdmin && (
              <div className="border-t border-slate-800 pt-6 space-y-3">
                <h3 className="text-sm font-semibold text-white">Content Management System (CMS)</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Manage master lists across the platform (Categories, Subcategories, Regions, Stations, Departments, and Employee Registry).
                </p>
                <Link
                  href="/settings/lookups"
                  className="inline-flex items-center px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-lg transition-colors"
                >
                  Open CMS &rarr;
                </Link>
              </div>
            )}

            {/* Self-Service Password Change */}
            <div className="border-t border-slate-800 pt-6 space-y-4">
              <div className="flex items-center space-x-2">
                <KeyRound className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-semibold text-white">Change My Password</h3>
              </div>

              {profileError && (
                <div className="flex items-start space-x-2 p-3 bg-red-950/40 border border-red-900/50 text-red-200 rounded-lg text-xs">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-400" />
                  <span>{profileError}</span>
                </div>
              )}
              {profileSuccess && (
                <div className="flex items-center space-x-2 p-3 bg-emerald-950/40 border border-emerald-900/50 text-emerald-200 rounded-lg text-xs">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-400" />
                  <span>{profileSuccess}</span>
                </div>
              )}

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setProfileError('');
                  setProfileSuccess('');
                  if (!isStrongPassword(selfPwForm.newPassword)) {
                    setProfileError(PASSWORD_POLICY_MSG);
                    return;
                  }
                  if (selfPwForm.newPassword !== selfPwForm.confirmPassword) {
                    setProfileError('New passwords do not match.');
                    return;
                  }
                  setSavingSelfPw(true);
                  try {
                    const res = await api.changeOwnPassword({
                      currentPassword: selfPwForm.currentPassword,
                      newPassword: selfPwForm.newPassword,
                    });
                    setProfileSuccess(res.message || 'Password updated successfully.');
                    setSelfPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
                  } catch (err: any) {
                    setProfileError(err.message || 'Failed to update password');
                  } finally {
                    setSavingSelfPw(false);
                  }
                }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
              >
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 uppercase mb-1">Current Password</label>
                  <input
                    type="password"
                    required
                    value={selfPwForm.currentPassword}
                    onChange={(e) => setSelfPwForm((p) => ({ ...p, currentPassword: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-lg text-slate-200 text-xs focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 uppercase mb-1">New Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={selfPwForm.newPassword}
                    onChange={(e) => setSelfPwForm((p) => ({ ...p, newPassword: e.target.value }))}
                    placeholder="8+ chars, letter & number"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-lg text-slate-200 text-xs focus:outline-none"
                  />
                </div>
                <div className="flex gap-2">
                  <div className="flex-1">
                    <label className="block text-[11px] font-semibold text-slate-400 uppercase mb-1">Confirm</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={selfPwForm.confirmPassword}
                      onChange={(e) => setSelfPwForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-lg text-slate-200 text-xs focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingSelfPw}
                    className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg disabled:opacity-50 self-end whitespace-nowrap"
                  >
                    {savingSelfPw ? 'Saving...' : 'Update'}
                  </button>
                </div>
              </form>
            </div>
          </div>


          <div className="p-6 bg-slate-900 border border-slate-800 rounded-xl space-y-4 flex flex-col justify-between">
            <div>
              <h2 className="text-base font-bold text-white mb-2">Security Rules</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Your account is bound to system RBAC policy. Only Super Admins can manage other user accounts and assign administrative scopes (Region/Station filters).
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500 border-t border-slate-800 pt-4">
              <Lock className="w-4 h-4 text-amber-500" />
              <span>Security enforced via JWT signatures.</span>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'users' && isSuperAdmin && (
        <div className="space-y-6">
          {/* Retractable / Spread-Out User Registration Form */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowRegisterForm((prev) => !prev)}
              className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-slate-800/40 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">Register New User</div>
                  <div className="text-xs text-slate-400">
                    {showRegisterForm
                      ? 'Fill in user details below or collapse to focus on the user directory'
                      : 'Click to expand the user registration form'}
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold text-amber-400">
                {showRegisterForm ? (
                  <>
                    <span>Hide Form</span>
                    <ChevronUp className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    <span>Add User</span>
                    <ChevronDown className="w-4 h-4" />
                  </>
                )}
              </span>
            </button>

            {showRegisterForm && (
              <div className="px-6 pb-6 pt-4 border-t border-slate-800 space-y-4">
                {errorMsg && (
                  <div className="flex items-start space-x-2 p-3 bg-red-950/40 border border-red-900/50 text-red-200 rounded-lg text-xs">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}
                {successMsg && (
                  <div className="flex items-center space-x-2 p-3 bg-emerald-950/40 border border-emerald-900/50 text-emerald-200 rounded-lg text-xs">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{successMsg}</span>
                  </div>
                )}

                <form onSubmit={handleRegister} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className={labelClass}>Full Name *</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Kwame Mensah"
                        value={form.name}
                        onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Username *</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. kmensah"
                        value={form.username}
                        onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Email Address *</label>
                      <input
                        type="email"
                        required
                        placeholder="e.g. kwame@dvla.gov.gh"
                        value={form.email}
                        onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Password *</label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        placeholder="8+ chars, letter & number"
                        value={form.password}
                        onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                    <div>
                      <label className={labelClass}>Role *</label>
                      <Select
                        value={form.roleId}
                        onValueChange={(val) => setForm((p) => ({ ...p, roleId: val }))}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Select Role" />
                        </SelectTrigger>
                        <SelectContent>
                          {lookups.roles?.map((r: any) => (
                            <SelectItem key={r.id} value={String(r.id)}>
                              {r.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <label className={labelClass}>Scope Region</label>
                      <Select
                        value={form.regionId || 'national'}
                        onValueChange={(val) => setForm((p) => ({ ...p, regionId: val === 'national' ? '' : val, stationId: '' }))}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="All Regions (National Scope)" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="national">All Regions (National Scope)</SelectItem>
                          {lookups.regions?.map((r: any) => (
                            <SelectItem key={r.id} value={String(r.id)}>
                              {r.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <label className={labelClass}>Scope Station</label>
                      <Select
                        value={form.stationId || 'all_stations'}
                        onValueChange={(val) => setForm((p) => ({ ...p, stationId: val === 'all_stations' ? '' : val }))}
                        disabled={!form.regionId}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="All Stations in Region" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all_stations">All Stations in Region</SelectItem>
                          {filteredStations.map((s: any) => (
                            <SelectItem key={s.id} value={String(s.id)}>
                              {s.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-bold rounded-lg text-sm flex items-center justify-center space-x-2 transition-colors"
                      >
                        {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>{submitting ? 'Registering...' : 'Register User'}</span>
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            )}
          </div>

          {/* Full-Width Registered Users Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-400" />
                <span className="font-bold text-white text-sm">Registered Users</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 text-[11px] font-semibold">
                  {usersList.length}
                </span>
              </div>
            </div>
            {loadingUsers ? (
              <div className="p-10 text-center">
                <LogoSpinner size="sm" label="Loading registered users..." />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-900/60">
                      <th className="px-4 py-3 text-left font-semibold text-slate-400">Name</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-400">Role</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-400">Status</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-400">Region / Station</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-400">Email</th>
                      <th className="px-4 py-3 text-right font-semibold text-slate-400">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usersList.map((user) => (
                      <tr key={user.id} className="border-t border-slate-800/60 hover:bg-slate-800/50">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-200">{user.name}</div>
                          <div className="text-slate-500 font-mono text-[10px]">{user.username}</div>
                        </td>
                        <td className="px-4 py-3 text-amber-400 font-medium">{user.roleName || user.role}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                              user.isActive === false
                                ? 'bg-red-500/10 text-red-400 border border-red-500/20'
                                : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            }`}
                          >
                            {user.isActive === false ? 'Disabled' : 'Active'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-300">
                          {user.stationName || user.station || user.regionName || user.region || <span className="text-slate-500 italic">National Scope</span>}
                        </td>
                        <td className="px-4 py-3 text-slate-400">{user.email}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center space-x-2">
                            <button
                              type="button"
                              onClick={() => void openRbacModal(user)}
                              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-md bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-slate-950 border border-emerald-500/30 text-[11px] font-semibold transition-colors"
                            >
                              <ShieldCheck className="w-3 h-3" />
                              <span>RBAC</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditTarget(user);
                                setEditForm({
                                  name: user.name || '',
                                  username: user.username || '',
                                  email: user.email || '',
                                  roleId: user.roleId ? String(user.roleId) : '',
                                  regionId: user.regionId ? String(user.regionId) : '',
                                  stationId: user.stationId ? String(user.stationId) : '',
                                  password: '',
                                });
                                setEditError('');
                                setErrorMsg('');
                              }}
                              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-md bg-sky-500/10 hover:bg-sky-500 text-sky-400 hover:text-slate-950 border border-sky-500/30 text-[11px] font-semibold transition-colors"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(user);
                                setNewPassword('');
                                setConfirmPassword('');
                                setResetError('');
                                setErrorMsg('');
                              }}
                              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-md bg-amber-500/10 hover:bg-amber-500 text-amber-400 hover:text-slate-950 border border-amber-500/30 text-[11px] font-semibold transition-colors"
                            >
                              <KeyRound className="w-3 h-3" />
                              <span>Reset Password</span>
                            </button>
                            {Number(currentUserId) !== Number(user.id) && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    setErrorMsg('');
                                    const nextActive = user.isActive === false;
                                    const res = await api.updateUser(user.id, { isActive: nextActive });
                                    setSuccessMsg(res.message);
                                    const updated = await api.getUsers();
                                    setUsersList(updated);
                                  } catch (err: any) {
                                    setErrorMsg(err.message || 'Failed to update status');
                                  }
                                }}
                                className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                                  user.isActive === false
                                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500 hover:text-slate-950'
                                    : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-amber-500/20 hover:text-amber-300'
                                }`}
                              >
                                {user.isActive === false ? 'Enable' : 'Disable'}
                              </button>
                            )}
                            {Number(currentUserId) !== Number(user.id) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setErrorMsg('');
                                  setDeleteTarget(user);
                                }}
                                title="Delete User"
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-400 hover:bg-red-950/30 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Admin Password Reset Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-800">
              <div>
                <h3 className="text-base font-bold text-white flex items-center space-x-2">
                  <KeyRound className="w-4 h-4 text-amber-400" />
                  <span>Reset User Password</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {resetTarget.name} (<span className="font-mono">{resetTarget.username}</span>)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setResetError('');
                if (!isStrongPassword(newPassword)) {
                  setResetError(PASSWORD_POLICY_MSG);
                  return;
                }
                if (newPassword !== confirmPassword) {
                  setResetError('Passwords do not match.');
                  return;
                }
                setResetting(true);
                try {
                  const res = await api.updateUser(resetTarget.id, { password: newPassword });
                  setSuccessMsg(res.message);
                  setResetTarget(null);
                  setNewPassword('');
                  setConfirmPassword('');
                  setResetError('');
                } catch (err: any) {
                  setResetError(err.message || 'Failed to reset password');
                } finally {
                  setResetting(false);
                }
              }}
              className="p-5 space-y-4"
            >
              {resetError && (
                <div className="flex items-start space-x-2 p-3 bg-red-950/40 border border-red-900/50 text-red-200 rounded-lg text-xs">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-400" />
                  <span>{resetError}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  New Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="8+ chars, letter & number"
                  className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-lg text-slate-200 text-sm focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Confirm New Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-lg text-slate-200 text-sm focus:outline-none"
                />
              </div>
              <div className="pt-2 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resetting}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-50 inline-flex items-center space-x-1.5"
                >
                  {resetting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save New Password</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Edit User Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-800">
              <div>
                <h3 className="text-base font-bold text-white flex items-center space-x-2">
                  <Pencil className="w-4 h-4 text-sky-400" />
                  <span>Edit User Account</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Update profile, role, scope, or password for <span className="font-mono">{editTarget.username}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditError('');
                if (editForm.password && !isStrongPassword(editForm.password)) {
                  setEditError(PASSWORD_POLICY_MSG);
                  return;
                }
                setSavingEdit(true);
                try {
                  const payload: any = {
                    name: editForm.name.trim(),
                    username: editForm.username.trim(),
                    email: editForm.email.trim(),
                    regionId: editForm.regionId ? parseInt(editForm.regionId, 10) : null,
                    stationId: editForm.stationId ? parseInt(editForm.stationId, 10) : null,
                  };
                  if (editForm.roleId) payload.roleId = parseInt(editForm.roleId, 10);
                  if (editForm.password) payload.password = editForm.password;

                  const res = await api.updateUser(editTarget.id, payload);
                  setSuccessMsg(res.message);
                  setEditTarget(null);
                  setEditError('');
                  const updated = await api.getUsers();
                  setUsersList(updated);
                } catch (err: any) {
                  setEditError(err.message || 'Failed to update user account');
                } finally {
                  setSavingEdit(false);
                }
              }}
              className="p-5 space-y-4"
            >
              {editError && (
                <div className="flex items-start space-x-2 p-3 bg-red-950/40 border border-red-900/50 text-red-200 rounded-lg text-xs">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-400" />
                  <span>{editError}</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editForm.name}
                    onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-lg text-slate-200 text-sm focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Username *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={editForm.username}
                    onChange={(e) => setEditForm((p) => ({ ...p, username: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-lg text-slate-200 text-sm font-mono focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={editForm.email}
                    onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-lg text-slate-200 text-sm focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Role *
                  </label>
                  <Select
                    value={editForm.roleId}
                    onValueChange={(val) => setEditForm((p) => ({ ...p, roleId: val }))}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select role" />
                    </SelectTrigger>
                    <SelectContent>
                      {lookups.roles?.map((r: any) => (
                        <SelectItem key={r.id} value={String(r.id)}>{r.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Region (Optional)
                  </label>
                  <Select
                    value={editForm.regionId || 'none'}
                    onValueChange={(val) =>
                      setEditForm((p) => ({
                        ...p,
                        regionId: val === 'none' ? '' : val,
                        stationId: '',
                      }))
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="National Scope" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">National Scope</SelectItem>
                      {lookups.regions?.map((r: any) => (
                        <SelectItem key={r.id} value={String(r.id)}>{r.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Station (Optional)
                  </label>
                  <Select
                    value={editForm.stationId || 'none'}
                    onValueChange={(val) =>
                      setEditForm((p) => ({ ...p, stationId: val === 'none' ? '' : val }))
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="All Stations" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">All Stations</SelectItem>
                      {lookups.stations
                        ?.filter((s: any) => !editForm.regionId || String(s.regionId) === editForm.regionId)
                        .map((s: any) => (
                          <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  New Password (Optional — leave blank to keep current)
                </label>
                <input
                  type="password"
                  minLength={8}
                  value={editForm.password}
                  onChange={(e) => setEditForm((p) => ({ ...p, password: e.target.value }))}
                  placeholder="8+ chars, letter & number (leave blank to keep current)"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-lg text-slate-200 text-sm focus:outline-none"
                />
              </div>

              <div className="pt-2 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 disabled:opacity-50 inline-flex items-center space-x-1.5"
                >
                  {savingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Confirm Delete User Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-800">
              <h3 className="text-base font-bold text-white flex items-center space-x-2">
                <Trash2 className="w-4 h-4 text-red-400" />
                <span>Delete User Account</span>
              </h3>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-300">
                Are you sure you want to delete{' '}
                <span className="font-semibold text-white">{deleteTarget.name}</span>{' '}
                (<span className="font-mono text-amber-400">{deleteTarget.username}</span>)?
                If this user has historical audit/transfer records, disable the account instead.
              </p>
              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingUser}
                  onClick={async () => {
                    setDeletingUser(true);
                    setErrorMsg('');
                    try {
                      const res = await api.deleteUser(deleteTarget.id);
                      setSuccessMsg(res.message);
                      setDeleteTarget(null);
                      const updated = await api.getUsers();
                      setUsersList(updated);
                    } catch (err: any) {
                      setErrorMsg(err.message || 'Failed to delete user');
                      setDeleteTarget(null);
                    } finally {
                      setDeletingUser(false);
                    }
                  }}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-500 text-white disabled:opacity-50 inline-flex items-center space-x-1.5"
                >
                  {deletingUser && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Confirm Delete</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Account RBAC Permissions Modal */}
      {rbacTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/40">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Account RBAC Permissions</h3>
                  <p className="text-xs text-slate-400">
                    {rbacTarget.name} (<span className="font-mono text-slate-300">@{rbacTarget.username}</span>) • Role:{' '}
                    <span className="text-amber-400 font-semibold">{rbacTarget.roleName || rbacTarget.role}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRbacTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {rbacError && (
                <div className="flex items-start space-x-2 p-3 bg-red-950/40 border border-red-900/50 text-red-200 rounded-lg text-xs">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-400" />
                  <span>{rbacError}</span>
                </div>
              )}

              {rbacLoading ? (
                <div className="py-10 text-center">
                  <LogoSpinner size="sm" label="Loading account permissions..." />
                </div>
              ) : (
                (['Assets', 'Operations', 'Administration'] as const).map((groupName) => {
                  const groupItems = PERMISSION_DEFINITIONS.filter((p) => p.group === groupName);
                  return (
                    <div key={groupName} className="space-y-2.5">
                      <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 pb-1.5">
                        {groupName}
                      </h4>
                      <div className="space-y-2">
                        {groupItems.map((perm) => {
                          const enabled = Boolean(rbacPermissions[perm.key]);
                          const defaultVal = Boolean(rbacDefaults[perm.key]);
                          const isCustom = enabled !== defaultVal;
                          const isSelfLockout =
                            currentUser?.userId === rbacTarget.id && perm.key === 'users.manage';

                          return (
                            <label
                              key={perm.key}
                              className={`flex items-center justify-between gap-4 p-3 rounded-lg border transition-colors ${
                                enabled
                                  ? 'bg-slate-950/70 border-slate-800'
                                  : 'bg-slate-950/30 border-slate-800/60 opacity-80'
                              } ${isSelfLockout ? 'cursor-not-allowed' : 'cursor-pointer hover:border-slate-700'}`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-white">{perm.label}</span>
                                  {isCustom && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[9px] font-bold uppercase">
                                      Custom
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-400 mt-0.5">{perm.description}</p>
                              </div>

                              <button
                                type="button"
                                role="switch"
                                aria-checked={enabled}
                                disabled={isSelfLockout}
                                onClick={() => {
                                  if (isSelfLockout) return;
                                  setRbacPermissions((prev) => ({
                                    ...prev,
                                    [perm.key as PermissionKey]: !enabled,
                                  }));
                                }}
                                className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none ${
                                  enabled ? 'bg-emerald-500' : 'bg-slate-700'
                                } ${isSelfLockout ? 'opacity-50 cursor-not-allowed' : ''}`}
                              >
                                <span
                                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                                    enabled ? 'translate-x-5' : 'translate-x-0'
                                  }`}
                                />
                              </button>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-800 bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={rbacLoading || rbacSaving}
                onClick={async () => {
                  setRbacSaving(true);
                  setRbacError('');
                  try {
                    const res = await api.updateUserPermissions(rbacTarget.id, { resetToDefaults: true });
                    setRbacPermissions(res.permissions || {});
                    setSuccessMsg(`Reset RBAC permissions for ${rbacTarget.name} to role defaults.`);
                  } catch (err: unknown) {
                    setRbacError(err instanceof Error ? err.message : 'Failed to reset permissions');
                  } finally {
                    setRbacSaving(false);
                  }
                }}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-300 border border-slate-700 hover:bg-slate-800 disabled:opacity-50"
              >
                Reset to Role Defaults
              </button>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setRbacTarget(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={rbacLoading || rbacSaving}
                  onClick={async () => {
                    setRbacSaving(true);
                    setRbacError('');
                    try {
                      await api.updateUserPermissions(rbacTarget.id, { permissions: rbacPermissions });
                      setSuccessMsg(`Updated RBAC permissions for ${rbacTarget.name}. Changes take effect immediately.`);
                      setRbacTarget(null);
                    } catch (err: unknown) {
                      setRbacError(err instanceof Error ? err.message : 'Failed to save permissions');
                    } finally {
                      setRbacSaving(false);
                    }
                  }}
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 disabled:opacity-50 inline-flex items-center space-x-1.5"
                >
                  {rbacSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Permissions</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
