import { sql } from 'drizzle-orm';
import {
  mysqlTable,
  int,
  varchar,
  text,
  date,
  datetime,
  boolean,
  mysqlEnum,
  decimal,
  primaryKey,
} from 'drizzle-orm/mysql-core';

export const roles = mysqlTable('roles', {
  id: int('id').primaryKey().autoincrement(),
  name: varchar('name', { length: 50 }).notNull().unique(),
  description: varchar('description', { length: 255 }),
});

export const regions = mysqlTable('regions', {
  id: int('id').primaryKey().autoincrement(),
  name: varchar('name', { length: 100 }).notNull().unique(),
  code: varchar('code', { length: 10 }).notNull().unique(),
});

export const stations = mysqlTable('stations', {
  id: int('id').primaryKey().autoincrement(),
  name: varchar('name', { length: 100 }).notNull().unique(),
  regionId: int('region_id').notNull().references(() => regions.id),
  code: varchar('code', { length: 20 }),
  city: varchar('city', { length: 150 }),
  latitude: decimal('latitude', { precision: 10, scale: 6 }),
  longitude: decimal('longitude', { precision: 10, scale: 6 }),
  address: varchar('address', { length: 255 }),
  phone: varchar('phone', { length: 50 }),
});

export const departments = mysqlTable('departments', {
  id: int('id').primaryKey().autoincrement(),
  name: varchar('name', { length: 100 }).notNull().unique(),
});

export const employees = mysqlTable('employees', {
  id: int('id').primaryKey().autoincrement(),
  employeeId: varchar('employee_id', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 150 }).notNull(),
  position: varchar('position', { length: 100 }).notNull(),
  departmentId: int('department_id').notNull().references(() => departments.id),
  stationId: int('station_id').notNull().references(() => stations.id),
});

export const users = mysqlTable('users', {
  id: int('id').primaryKey().autoincrement(),
  username: varchar('username', { length: 50 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  name: varchar('name', { length: 150 }).notNull(),
  email: varchar('email', { length: 100 }).notNull().unique(),
  roleId: int('role_id').notNull().references(() => roles.id),
  regionId: int('region_id').references(() => regions.id),
  stationId: int('station_id').references(() => stations.id),
  isActive: boolean('is_active').default(true).notNull(),
  lastLoginAt: datetime('last_login_at'),
  createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const assetCategories = mysqlTable('asset_categories', {
  id: int('id').primaryKey().autoincrement(),
  name: varchar('name', { length: 100 }).notNull().unique(),
  code: varchar('code', { length: 10 }).notNull().unique(),
});

export const assetSubcategories = mysqlTable('asset_subcategories', {
  id: int('id').primaryKey().autoincrement(),
  categoryId: int('category_id').notNull().references(() => assetCategories.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 100 }).notNull(),
  code: varchar('code', { length: 10 }).notNull().unique(),
});

export const assets = mysqlTable('assets', {
  assetId: varchar('asset_id', { length: 50 }).primaryKey(),
  oldAssetId: varchar('old_asset_id', { length: 100 }),
  name: varchar('name', { length: 255 }).notNull(),
  categoryId: int('category_id').notNull().references(() => assetCategories.id),
  subcategoryId: int('subcategory_id').notNull().references(() => assetSubcategories.id),
  brand: varchar('brand', { length: 100 }),
  model: varchar('model', { length: 100 }),
  serialNumber: varchar('serial_number', { length: 100 }).notNull().unique(),
  licensePlate: varchar('license_plate', { length: 50 }),
  engineNumber: varchar('engine_number', { length: 100 }),
  purchaseValue: decimal('purchase_value', { precision: 14, scale: 2 }),
  description: text('description'),
  regionId: int('region_id').notNull().references(() => regions.id),
  stationId: int('station_id').notNull().references(() => stations.id),
  departmentId: int('department_id').notNull().references(() => departments.id),
  subLocation: varchar('sub_location', { length: 120 }),
  assignedEmployeeId: int('assigned_employee_id').references(() => employees.id),
  status: mysqlEnum('status', ['Active', 'Under_Maintenance', 'Damaged', 'Obsolete', 'Auctioned']).default('Active').notNull(),
  acquisitionDate: datetime('acquisition_date').notNull(),
  warrantyExpiry: date('warranty_expiry', { mode: 'string' }),
  insuranceExpiry: date('insurance_expiry', { mode: 'string' }),
  roadworthyExpiry: date('roadworthy_expiry', { mode: 'string' }),
  calibrationDueDate: date('calibration_due_date', { mode: 'string' }),
  createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: datetime('updated_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
  lastVerificationDate: datetime('last_verification_date'),
});

export const assetTransfers = mysqlTable('asset_transfers', {
  id: int('id').primaryKey().autoincrement(),
  assetId: varchar('asset_id', { length: 50 }).notNull().references(() => assets.assetId, { onDelete: 'cascade' }),
  fromRegionId: int('from_region_id').notNull().references(() => regions.id),
  toRegionId: int('to_region_id').notNull().references(() => regions.id),
  fromStationId: int('from_station_id').notNull().references(() => stations.id),
  toStationId: int('to_station_id').notNull().references(() => stations.id),
  fromDepartmentId: int('from_department_id').notNull().references(() => departments.id),
  toDepartmentId: int('to_department_id').notNull().references(() => departments.id),
  previousEmployeeId: int('previous_employee_id').references(() => employees.id),
  newEmployeeId: int('new_employee_id').references(() => employees.id),
  transferDate: datetime('transfer_date').default(sql`CURRENT_TIMESTAMP`).notNull(),
  reason: text('reason').notNull(),
  transferredByUserId: int('transferred_by_user_id').notNull().references(() => users.id),
  status: mysqlEnum('status', ['Pending', 'Approved', 'Rejected']).default('Pending').notNull(),
  approvedByUserId: int('approved_by_user_id').references(() => users.id),
  approvalDate: datetime('approval_date'),
  signatureUrl: varchar('signature_url', { length: 255 }),
});

export const assetVerifications = mysqlTable('asset_verifications', {
  id: int('id').primaryKey().autoincrement(),
  assetId: varchar('asset_id', { length: 50 }).notNull().references(() => assets.assetId, { onDelete: 'cascade' }),
  verificationDate: datetime('verification_date').default(sql`CURRENT_TIMESTAMP`).notNull(),
  verifiedByUserId: int('verified_by_user_id').notNull().references(() => users.id),
  verificationType: mysqlEnum('verification_type', ['Quarterly', 'Half_Yearly', 'Annual']).notNull(),
  status: mysqlEnum('verification_status', ['Verified', 'Missing', 'Damaged']).notNull(),
  comments: text('comments'),
  latitude: varchar('latitude', { length: 50 }),
  longitude: varchar('longitude', { length: 50 }),
  verifiedAtStationId: int('verified_at_station_id').references(() => stations.id),
  photoUrl: varchar('photo_url', { length: 255 }),
});

export const assetHistory = mysqlTable('asset_history', {
  id: int('id').primaryKey().autoincrement(),
  assetId: varchar('asset_id', { length: 50 }).notNull().references(() => assets.assetId, { onDelete: 'cascade' }),
  actionType: mysqlEnum('action_type', ['Created', 'Updated', 'StationChange', 'DepartmentChange', 'EmployeeReassignment', 'StatusChange', 'Obsolete', 'MaintenanceLogged']).notNull(),
  description: text('description').notNull(),
  createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
  userId: int('user_id').notNull().references(() => users.id),
});

export const auditLogs = mysqlTable('audit_logs', {
  id: int('id').primaryKey().autoincrement(),
  action: varchar('action', { length: 255 }).notNull(),
  userId: int('user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
  ipAddress: varchar('ip_address', { length: 45 }).notNull(),
  affectedRecord: varchar('affected_record', { length: 255 }),
});

export const notifications = mysqlTable('notifications', {
  id: int('id').primaryKey().autoincrement(),
  type: mysqlEnum('type', ['NewAsset', 'AssetUpdated', 'AssetMissing', 'AssetTransferred', 'VerificationDue', 'VerificationOverdue', 'ComplianceExpiring']).notNull(),
  message: text('message').notNull(),
  assetId: varchar('asset_id', { length: 50 }).references(() => assets.assetId, { onDelete: 'set null' }),
  isRead: boolean('is_read').default(false).notNull(),
  createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const notificationReads = mysqlTable(
  'notification_reads',
  {
    notificationId: int('notification_id').notNull().references(() => notifications.id, { onDelete: 'cascade' }),
    userId: int('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    readAt: datetime('read_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.notificationId, table.userId] }),
  })
);

export const disposals = mysqlTable('disposals', {
  id: int('id').primaryKey().autoincrement(),
  assetId: varchar('asset_id', { length: 50 }).notNull().references(() => assets.assetId, { onDelete: 'cascade' }),
  disposalMethod: mysqlEnum('disposal_method', ['Auction', 'Scrapped', 'Donated', 'Written_Off']).notNull(),
  authorisedByUserId: int('authorised_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  disposalDate: datetime('disposal_date').notNull(),
  realisedValue: decimal('realised_value', { precision: 14, scale: 2 }),
  notes: text('notes'),
  createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const maintenanceSchedules = mysqlTable('maintenance_schedules', {
  id: int('id').primaryKey().autoincrement(),
  assetId: varchar('asset_id', { length: 50 }).notNull().references(() => assets.assetId, { onDelete: 'cascade' }),
  serviceType: mysqlEnum('service_type', ['Routine', 'Major', 'Emergency']).notNull(),
  serviceDate: datetime('service_date').notNull(),
  nextServiceDueDate: datetime('next_service_due_date'),
  odometerReading: int('odometer_reading'),
  vendorName: varchar('vendor_name', { length: 150 }),
  repairCostGhs: decimal('repair_cost_ghs', { precision: 14, scale: 2 }),
  serviceNotes: text('service_notes'),
  recordedByUserId: int('recorded_by_user_id').notNull().references(() => users.id),
  createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const assetAttachments = mysqlTable('asset_attachments', {
  id: int('id').primaryKey().autoincrement(),
  assetId: varchar('asset_id', { length: 50 }).notNull().references(() => assets.assetId, { onDelete: 'cascade' }),
  fileName: varchar('file_name', { length: 255 }).notNull(),
  docType: mysqlEnum('doc_type', ['Photo', 'Invoice', 'Warranty', 'Other']).default('Photo').notNull(),
  fileUrl: varchar('file_url', { length: 500 }).notNull(),
  mimeType: varchar('mime_type', { length: 100 }),
  uploadedByUserId: int('uploaded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const auditCampaigns = mysqlTable('audit_campaigns', {
  id: int('id').primaryKey().autoincrement(),
  title: varchar('title', { length: 200 }).notNull(),
  stationId: int('station_id').references(() => stations.id, { onDelete: 'set null' }),
  categoryId: int('category_id').references(() => assetCategories.id, { onDelete: 'set null' }),
  status: mysqlEnum('status', ['Active', 'Completed']).default('Active').notNull(),
  createdByUserId: int('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  startedAt: datetime('started_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
  completedAt: datetime('completed_at'),
});

export const auditCampaignItems = mysqlTable('audit_campaign_items', {
  id: int('id').primaryKey().autoincrement(),
  campaignId: int('campaign_id').notNull().references(() => auditCampaigns.id, { onDelete: 'cascade' }),
  assetId: varchar('asset_id', { length: 50 }).notNull().references(() => assets.assetId, { onDelete: 'cascade' }),
  status: mysqlEnum('status', ['Pending', 'Verified', 'Missing', 'Damaged']).default('Pending').notNull(),
  scannedAt: datetime('scanned_at'),
  scannedByUserId: int('scanned_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  notes: text('notes'),
});

export const subLocations = mysqlTable('sub_locations', {
  id: int('id').primaryKey().autoincrement(),
  name: varchar('name', { length: 120 }).notNull(),
  stationId: int('station_id').notNull().references(() => stations.id, { onDelete: 'cascade' }),
  departmentId: int('department_id').notNull().references(() => departments.id, { onDelete: 'cascade' }),
  createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const userPermissions = mysqlTable(
  'user_permissions',
  {
    userId: int('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    permissionKey: varchar('permission_key', { length: 64 }).notNull(),
    allowed: boolean('allowed').notNull(),
    updatedAt: datetime('updated_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.userId, table.permissionKey] }),
  })
);
