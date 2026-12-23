export type PermissionKey =
  | 'assets.view'
  | 'assets.create'
  | 'assets.edit'
  | 'assets.delete'
  | 'assets.dispose'
  | 'transfers.manage'
  | 'verifications.manage'
  | 'reports.view'
  | 'lookups.manage'
  | 'users.manage'
  | 'audit.view';

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  description: string;
  group: 'Assets' | 'Operations' | 'Administration';
}

export const PERMISSION_DEFINITIONS: PermissionDefinition[] = [
  {
    key: 'assets.view',
    label: 'View Asset Registry',
    description: 'Browse, search, and inspect asset records.',
    group: 'Assets',
  },
  {
    key: 'assets.create',
    label: 'Register & Import Assets',
    description: 'Register new assets and run bulk CSV imports.',
    group: 'Assets',
  },
  {
    key: 'assets.edit',
    label: 'Edit Assets & Maintenance',
    description: 'Update asset specs, status, maintenance logs, and attachments.',
    group: 'Assets',
  },
  {
    key: 'assets.dispose',
    label: 'Dispose / Auction Assets',
    description: 'Mark assets as Obsolete, Auctioned, Scrapped, or Donated.',
    group: 'Assets',
  },
  {
    key: 'assets.delete',
    label: 'Delete Assets',
    description: 'Permanently delete asset records from the database.',
    group: 'Assets',
  },
  {
    key: 'transfers.manage',
    label: 'Manage Transfers',
    description: 'Execute single and bulk asset transfers between stations.',
    group: 'Operations',
  },
  {
    key: 'verifications.manage',
    label: 'Record Verifications',
    description: 'Log asset verifications and run audit campaigns.',
    group: 'Operations',
  },
  {
    key: 'reports.view',
    label: 'Reports & Signatory Sheets',
    description: 'Generate, export, and print reports and signatory PDFs.',
    group: 'Operations',
  },
  {
    key: 'lookups.manage',
    label: 'Manage CMS / Lookups',
    description: 'Add or edit categories, regions, stations, departments, and employees.',
    group: 'Administration',
  },
  {
    key: 'audit.view',
    label: 'View Audit Logs',
    description: 'Inspect system-wide activity and security audit logs.',
    group: 'Administration',
  },
  {
    key: 'users.manage',
    label: 'Manage Users & RBAC',
    description: 'Create/edit user accounts, reset passwords, and edit account permissions.',
    group: 'Administration',
  },
];

export const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSION_DEFINITIONS.map((p) => p.key);

export type PermissionMap = Record<PermissionKey, boolean>;

export function getDefaultPermissionsForRole(roleName: string | null | undefined): PermissionMap {
  const role = (roleName || '').trim();

  if (role === 'Super Admin') {
    return {
      'assets.view': true,
      'assets.create': true,
      'assets.edit': true,
      'assets.delete': true,
      'assets.dispose': true,
      'transfers.manage': true,
      'verifications.manage': true,
      'reports.view': true,
      'lookups.manage': true,
      'users.manage': true,
      'audit.view': true,
    };
  }

  if (role === 'Asset Officer' || role === 'Admin Officer') {
    return {
      'assets.view': true,
      'assets.create': true,
      'assets.edit': true,
      'assets.delete': false,
      'assets.dispose': false,
      'transfers.manage': true,
      'verifications.manage': true,
      'reports.view': true,
      'lookups.manage': false,
      'users.manage': false,
      'audit.view': false,
    };
  }

  if (role === 'Auditor') {
    return {
      'assets.view': true,
      'assets.create': false,
      'assets.edit': false,
      'assets.delete': false,
      'assets.dispose': false,
      'transfers.manage': false,
      'verifications.manage': true,
      'reports.view': true,
      'lookups.manage': false,
      'users.manage': false,
      'audit.view': true,
    };
  }

  // Fallback for any other role
  return {
    'assets.view': true,
    'assets.create': false,
    'assets.edit': false,
    'assets.delete': false,
    'assets.dispose': false,
    'transfers.manage': false,
    'verifications.manage': false,
    'reports.view': true,
    'lookups.manage': false,
    'users.manage': false,
    'audit.view': false,
  };
}

export function resolveEffectivePermissions(
  roleName: string | null | undefined,
  overrides: Array<{ permissionKey: string; allowed: boolean }>,
): PermissionMap {
  const effective = { ...getDefaultPermissionsForRole(roleName) };
  for (const ov of overrides) {
    if (ALL_PERMISSION_KEYS.includes(ov.permissionKey as PermissionKey)) {
      effective[ov.permissionKey as PermissionKey] = Boolean(ov.allowed);
    }
  }
  return effective;
}
