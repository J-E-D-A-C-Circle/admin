import type { UserRole } from '@/types/fleet';

export const FLEET_ROLES: UserRole[] = [
  'Super Admin',
  'Fleet Manager',
  'Transport Officer',
  'Fleet Auditor',
];

export function isReadOnlyRole(role?: string | null): boolean {
  return role === 'Fleet Auditor';
}

export function canOperateFleet(role?: string | null): boolean {
  return (
    role === 'Super Admin' ||
    role === 'Fleet Manager' ||
    role === 'Transport Officer'
  );
}

export function canManageSettings(role?: string | null): boolean {
  return role === 'Super Admin' || role === 'Fleet Manager';
}

export function canManageUsers(role?: string | null): boolean {
  return role === 'Super Admin';
}
