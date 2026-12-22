'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  UserPlus,
  Search,
  RefreshCw,
  Loader2,
  X,
  AlertCircle,
  CheckCircle2,
  Shield,
  Pencil,
  KeyRound,
  UserX,
  UserCheck,
} from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LogoSpinner } from '@/components/ui/logo-spinner';
import { useToast } from '@/components/ui/toast';
import ConfirmModal from '@/components/ui/confirm-modal';

interface UserItem {
  id: number;
  username: string;
  email: string;
  name: string;
  roleId: number;
  roleName: string;
  regionId: number | null;
  regionName: string;
  stationId: number | null;
  stationName: string;
  status: string;
  createdAt: string;
}

interface RoleItem {
  id: number;
  name: string;
  description: string;
}

interface StationItem {
  id: number;
  name: string;
  code: string;
  regionId: number;
}

interface RegionItem {
  id: number;
  name: string;
  code: string;
}

const OFFICE_SCOPED_ROLES = new Set(['EMS_Admin_Officer', 'EMS_Manager']);

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('ems_token') || localStorage.getItem('dams_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

const inputCls =
  'w-full px-3 py-2 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-600 focus:bg-white transition';

export default function UsersView() {
  const toast = useToast();
  const [users, setUsers] = useState<UserItem[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [stations, setStations] = useState<StationItem[]>([]);
  const [regions, setRegions] = useState<RegionItem[]>([]);
  const [callerId, setCallerId] = useState<number | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Add User Modal
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [roleId, setRoleId] = useState<number | ''>('');
  const [regionId, setRegionId] = useState<number | ''>('');
  const [stationId, setStationId] = useState<number | ''>('');
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Edit User Modal
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRoleId, setEditRoleId] = useState<number | ''>('');
  const [editStationId, setEditStationId] = useState<number | ''>('');
  const [editRegionId, setEditRegionId] = useState<number | ''>('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Reset Password Modal
  const [resetUser, setResetUser] = useState<UserItem | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [savingReset, setSavingReset] = useState(false);

  // Suspend / Reactivate Confirm Modal
  const [statusTarget, setStatusTarget] = useState<UserItem | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/users', { headers: authHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || 'Failed to load user accounts');
      setUsers(data.users || []);
      setRoles(data.roles || []);
      setStations(data.stations || []);
      setRegions(data.regions || []);
      setCallerId(data.callerId ?? null);
      setIsSuperAdmin(!!data.isSuperAdmin);
    } catch (err: any) {
      setError(err.message || 'Failed to load user accounts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const flash = (msg: string) => {
    setNotice(msg);
    toast.success(msg, 'Staff Directory');
    window.setTimeout(() => setNotice(null), 3500);
  };

  const selectedAddRole = roles.find((r) => r.id === Number(roleId));
  const addRoleRequiresStation = selectedAddRole ? OFFICE_SCOPED_ROLES.has(selectedAddRole.name) : false;

  const selectedEditRole = roles.find((r) => r.id === Number(editRoleId));
  const editRoleRequiresStation = selectedEditRole ? OFFICE_SCOPED_ROLES.has(selectedEditRole.name) : false;

  const handleStationChange = (stId: number | '') => {
    setStationId(stId);
    if (stId !== '') {
      const st = stations.find((s) => s.id === Number(stId));
      if (st && st.regionId) {
        setRegionId(st.regionId);
      }
    }
  };

  const handleEditStationChange = (stId: number | '') => {
    setEditStationId(stId);
    if (stId !== '') {
      const st = stations.find((s) => s.id === Number(stId));
      if (st && st.regionId) {
        setEditRegionId(st.regionId);
      }
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleId) {
      setModalError('Please select an assigned system role.');
      toast.warning('Please select an assigned system role.', 'Role Required');
      return;
    }
    if (password.length < 8) {
      setModalError('Password must be at least 8 characters long.');
      toast.warning('Password must be at least 8 characters long.', 'Password Too Short');
      return;
    }
    if (addRoleRequiresStation && !stationId) {
      setModalError('A Station / Office assignment is required for Admin Officers and Station Managers.');
      toast.warning('Please assign a Station / Office for this role.', 'Station Required');
      return;
    }

    setModalError(null);
    setSaving(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          name: name.trim(),
          username: username.trim().toLowerCase(),
          email: email.trim().toLowerCase(),
          password,
          roleId: Number(roleId),
          regionId: regionId !== '' ? Number(regionId) : null,
          stationId: stationId !== '' ? Number(stationId) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || 'Failed to create user account');

      const createdName = name;
      setShowModal(false);
      setName('');
      setUsername('');
      setEmail('');
      setPassword('');
      setRoleId('');
      setRegionId('');
      setStationId('');
      flash(`User account for "${createdName}" created successfully.`);
      await loadData();
    } catch (err: any) {
      setModalError(err.message);
      toast.error(err.message || 'Failed to create user account', 'Account Creation Failed');
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (u: UserItem) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditEmail(u.email);
    setEditRoleId(u.roleId);
    setEditStationId(u.stationId ?? '');
    setEditRegionId(u.regionId ?? '');
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (editRoleRequiresStation && !editStationId) {
      setEditError('A Station / Office assignment is required for Admin Officers and Station Managers.');
      return;
    }

    setSavingEdit(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({
          name: editName.trim(),
          email: editEmail.trim().toLowerCase(),
          roleId: editRoleId ? Number(editRoleId) : undefined,
          stationId: editStationId !== '' ? Number(editStationId) : null,
          regionId: editRegionId !== '' ? Number(editRegionId) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || 'Failed to update account');

      setEditingUser(null);
      flash(data.message || 'Account updated successfully.');
      await loadData();
    } catch (err: any) {
      setEditError(err.message);
      toast.error(err.message || 'Failed to update account', 'Update Failed');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    if (resetPassword.length < 8) {
      setResetError('New password must be at least 8 characters long.');
      return;
    }
    if (resetPassword !== resetConfirm) {
      setResetError('Passwords do not match.');
      return;
    }

    setSavingReset(true);
    setResetError(null);
    try {
      const res = await fetch(`/api/admin/users/${resetUser.id}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ newPassword: resetPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || 'Failed to reset password');

      setResetUser(null);
      setResetPassword('');
      setResetConfirm('');
      flash(data.message || 'Password reset successfully.');
    } catch (err: any) {
      setResetError(err.message);
      toast.error(err.message || 'Password reset failed', 'Reset Failed');
    } finally {
      setSavingReset(false);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!statusTarget) return;
    setTogglingStatus(true);
    try {
      const willSuspend = statusTarget.status === 'ACTIVE';
      const res = await fetch(`/api/admin/users/${statusTarget.id}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ suspended: willSuspend }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || 'Status update failed');

      setStatusTarget(null);
      flash(data.message || (willSuspend ? 'User suspended.' : 'User reactivated.'));
      await loadData();
    } catch (err: any) {
      toast.error(err.message || 'Could not update account status.', 'Status Update Failed');
    } finally {
      setTogglingStatus(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.roleName && u.roleName.toLowerCase().includes(q)) ||
        (u.stationName && u.stationName.toLowerCase().includes(q))
    );
  }, [users, search]);

  const roleLabel = (roleName?: string) => {
    if (!roleName) return 'User';
    if (roleName === 'Super_Admin') return 'Super Admin';
    if (roleName === 'EMS_Director') return 'Director, Administration';
    if (roleName === 'EMS_Manager') return 'Station Manager';
    if (roleName === 'EMS_Admin_Officer') return 'Admin Officer';
    if (roleName === 'EMS_Finance_Audit') return 'Finance / Audit';
    if (roleName === 'EMS_IT_Admin') return 'IT Admin';
    return roleName.replace(/_/g, ' ');
  };

  const canModifyRow = (u: UserItem) => isSuperAdmin || u.roleName !== 'Super_Admin';

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="p-5 bg-white fintech-card flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-2xl bg-zinc-100 text-zinc-900 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-[15px] font-bold text-zinc-950 tracking-[-0.015em]">User Account Management</h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Create, update, reset credentials, and manage staff accounts across all DVLA stations
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff, username, role..."
              className="w-full sm:w-60 pl-9 pr-3.5 py-2 rounded-full bg-zinc-50/90 border border-zinc-200/80 text-xs font-medium text-zinc-900 placeholder-zinc-400 focus:outline-none focus:bg-white focus:border-zinc-900 transition"
            />
          </div>

          <button
            type="button"
            onClick={loadData}
            title="Refresh Users"
            className="w-9 h-9 rounded-full border border-zinc-200/80 bg-white hover:bg-zinc-50 text-zinc-500 hover:text-zinc-950 flex items-center justify-center cursor-pointer transition"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => {
              setModalError(null);
              setShowModal(true);
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-zinc-950 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer active:scale-[0.98] transition shadow-[0_8px_20px_-8px_rgba(9,9,11,0.45)]"
          >
            <UserPlus className="w-3.5 h-3.5" /> Add User Account
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {/* Users Table */}
      <div className="bg-white fintech-card rounded-2xl overflow-hidden border border-zinc-200/80 shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-50/70 border-b border-zinc-200 text-zinc-500 uppercase tracking-wider text-[10px] font-semibold">
              <tr>
                <th className="py-3 px-4">Staff Member</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Station / Office</th>
                <th className="py-3 px-4">Region</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center">
                    <LogoSpinner size="sm" label="Loading staff directory..." />
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-zinc-500">
                    No users found matching your search.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const editable = canModifyRow(u);
                  const isSelf = callerId !== null && u.id === callerId;
                  return (
                    <tr key={u.id} className="hover:bg-zinc-50/60 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-zinc-950 flex items-center gap-1.5">
                          <span>{u.name}</span>
                          {isSelf && (
                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-100 text-zinc-500 text-[9.5px] font-bold uppercase">
                              You
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400 font-mono">
                          @{u.username} &bull; {u.email}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 ring-1 ring-emerald-600/20">
                          <Shield className="w-2.5 h-2.5" />
                          {roleLabel(u.roleName)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-zinc-700 font-medium">{u.stationName}</td>
                      <td className="py-3 px-4 text-zinc-500 text-[11px]">{u.regionName}</td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            u.status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {editable ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(u)}
                              title="Edit Staff Account"
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 transition cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetUser(u);
                                setResetPassword('');
                                setResetConfirm('');
                                setResetError(null);
                              }}
                              title="Reset Password"
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-amber-700 hover:bg-amber-50 transition cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => setStatusTarget(u)}
                                title={u.status === 'ACTIVE' ? 'Suspend Account' : 'Reactivate Account'}
                                className={`p-1.5 rounded-lg transition cursor-pointer ${
                                  u.status === 'ACTIVE'
                                    ? 'text-zinc-500 hover:text-rose-600 hover:bg-rose-50'
                                    : 'text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50'
                                }`}
                              >
                                {u.status === 'ACTIVE' ? (
                                  <UserX className="w-3.5 h-3.5" />
                                ) : (
                                  <UserCheck className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-[10.5px] text-zinc-400">Protected</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add User Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-md">
          <form
            onSubmit={handleCreateUser}
            className="ems-modal-shell w-full max-w-lg bg-white rounded-[28px] shadow-2xl border border-zinc-200 p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-950">Add Staff Account</h3>
                  <p className="text-[11px] text-zinc-500">Authorize a new DVLA staff member on EMS</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">Full Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Samuel Osei Mensah"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">Username *</label>
                <input
                  required
                  minLength={3}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. sosei_admin"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">Work Email *</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. samuel.mensah@dvla.gov.gh"
                  className={inputCls}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                  Temporary Password * (min. 8 characters)
                </label>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter initial temporary password"
                  className={inputCls}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">System Role *</label>
                <Select
                  value={roleId ? String(roleId) : undefined}
                  onValueChange={(val) => setRoleId(val ? Number(val) : '')}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select assigned role..." />
                  </SelectTrigger>
                  <SelectContent>
                    {roles.map((r) => (
                      <SelectItem key={r.id} value={String(r.id)}>
                        {roleLabel(r.name)} &mdash; {r.description}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                  Station / Office {addRoleRequiresStation ? '*' : ''}
                </label>
                <Select
                  value={stationId ? String(stationId) : '__ALL__'}
                  onValueChange={(val) => handleStationChange(val === '__ALL__' ? '' : Number(val))}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="National HQ / All Stations" />
                  </SelectTrigger>
                  <SelectContent>
                    {!addRoleRequiresStation && (
                      <SelectItem value="__ALL__">National HQ / All Stations</SelectItem>
                    )}
                    {stations.map((st) => (
                      <SelectItem key={st.id} value={String(st.id)}>
                        {st.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">Region</label>
                <Select
                  value={regionId ? String(regionId) : '__ALL__'}
                  onValueChange={(val) => setRegionId(val === '__ALL__' ? '' : Number(val))}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="National / All Regions" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__ALL__">National / All Regions</SelectItem>
                    {regions.map((rg) => (
                      <SelectItem key={rg.id} value={String(rg.id)}>
                        {rg.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer transition shadow-xs"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{saving ? 'Creating...' : 'Create Staff Account'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-md">
          <form
            onSubmit={handleSaveEdit}
            className="ems-modal-shell w-full max-w-lg bg-white rounded-[28px] shadow-2xl border border-zinc-200 p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700">
                  <Pencil className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-950">Edit Staff Account</h3>
                  <p className="text-[11px] text-zinc-500 font-mono">@{editingUser.username}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">Full Name *</label>
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">Work Email *</label>
                <input
                  required
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">System Role *</label>
                <Select
                  value={editRoleId ? String(editRoleId) : undefined}
                  onValueChange={(val) => setEditRoleId(val ? Number(val) : '')}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select assigned role..." />
                  </SelectTrigger>
                  <SelectContent>
                    {roles.map((r) => (
                      <SelectItem key={r.id} value={String(r.id)}>
                        {roleLabel(r.name)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                  Station / Office {editRoleRequiresStation ? '*' : ''}
                </label>
                <Select
                  value={editStationId ? String(editStationId) : '__ALL__'}
                  onValueChange={(val) => handleEditStationChange(val === '__ALL__' ? '' : Number(val))}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="National HQ / All Stations" />
                  </SelectTrigger>
                  <SelectContent>
                    {!editRoleRequiresStation && (
                      <SelectItem value="__ALL__">National HQ / All Stations</SelectItem>
                    )}
                    {stations.map((st) => (
                      <SelectItem key={st.id} value={String(st.id)}>
                        {st.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">Region</label>
                <Select
                  value={editRegionId ? String(editRegionId) : '__ALL__'}
                  onValueChange={(val) => setEditRegionId(val === '__ALL__' ? '' : Number(val))}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="National / All Regions" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__ALL__">National / All Regions</SelectItem>
                    {regions.map((rg) => (
                      <SelectItem key={rg.id} value={String(rg.id)}>
                        {rg.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer transition shadow-xs"
              >
                {savingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{savingEdit ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-md">
          <form
            onSubmit={handleResetPassword}
            className="ems-modal-shell w-full max-w-md bg-white rounded-[28px] shadow-2xl border border-zinc-200 p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-amber-50 text-amber-700">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-950">Reset Staff Password</h3>
                  <p className="text-[11px] text-zinc-500">
                    {resetUser.name} (@{resetUser.username})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetUser(null)}
                className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resetError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{resetError}</span>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                  New Password * (min. 8 characters)
                </label>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="Enter new temporary password"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">Confirm New Password *</label>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={resetConfirm}
                  onChange={(e) => setResetConfirm(e.target.value)}
                  placeholder="Re-enter new password"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setResetUser(null)}
                className="px-4 py-2 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingReset}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer transition shadow-xs"
              >
                {savingReset && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{savingReset ? 'Resetting...' : 'Reset Password'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Suspend / Reactivate Confirmation Modal */}
      <ConfirmModal
        isOpen={!!statusTarget}
        title={statusTarget?.status === 'ACTIVE' ? 'Suspend Staff Account' : 'Reactivate Staff Account'}
        message={
          statusTarget?.status === 'ACTIVE'
            ? `Are you sure you want to suspend "${statusTarget?.name}" (@${statusTarget?.username})? They will immediately lose access to the EMS portal.`
            : `Restore EMS portal access for "${statusTarget?.name}" (@${statusTarget?.username})?`
        }
        confirmLabel={statusTarget?.status === 'ACTIVE' ? 'Suspend Account' : 'Reactivate Account'}
        isDestructive={statusTarget?.status === 'ACTIVE'}
        loading={togglingStatus}
        onConfirm={handleConfirmToggleStatus}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}
