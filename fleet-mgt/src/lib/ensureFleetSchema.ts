import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { pool } from '@/lib/db';
import {
  DEFAULT_CMS_DATA,
  DEFAULT_SYSTEM_SETTINGS,
  STATIONS,
  INITIAL_DRIVERS,
  INITIAL_VEHICLES,
  INITIAL_MAINTENANCE_LOGS,
  INITIAL_FUEL_LOGS,
  INITIAL_ASSIGNMENT_LOGS,
  INITIAL_TRIP_LOGS,
} from '@/data/mockFleetData';
import type {
  Station,
  Driver,
  Vehicle,
  MaintenanceLog,
  FuelLog,
  AssignmentLog,
  TripLog,
  CMSData,
  SystemSettings,
  FleetAuditLog,
  VehicleStatus,
  MaintenanceStatus,
  DriverStatus,
  TripStatus,
} from '@/types/fleet';
import { normalizeISODate } from '@/lib/dates';

const DEFAULT_PASSWORD_HASH =
  '$2a$10$HLKAF3hrbE3doKPN6NULEOdjXfn6o8QMSGDc9WezRIYFsy.dne7.m'; // password123

const globalForSchema = globalThis as unknown as {
  fleetSchemaPromise?: Promise<void>;
};

async function columnExists(
  conn: PoolConnection,
  table: string,
  column: string
): Promise<boolean> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return Number(rows[0]?.cnt ?? 0) > 0;
}

async function addColumnIfMissing(
  conn: PoolConnection,
  table: string,
  column: string,
  definition: string
): Promise<boolean> {
  const exists = await columnExists(conn, table, column);
  if (!exists) {
    await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    return true;
  }
  return false;
}

export async function seedInitialFleetData(conn: PoolConnection): Promise<void> {
  // 1. Stations
  for (const s of STATIONS) {
    await conn.query(
      `INSERT INTO stations (id, name, location, code)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), location = VALUES(location), code = VALUES(code)`,
      [s.id, s.name, s.location, s.code]
    );
  }

  // 2. Drivers
  for (const d of INITIAL_DRIVERS) {
    await conn.query(
      `INSERT INTO drivers (id, name, license_number, phone, email, license_class, station_id, license_expiry, medical_cert_expiry, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         license_number = VALUES(license_number),
         phone = VALUES(phone),
         email = VALUES(email),
         license_class = VALUES(license_class),
         station_id = VALUES(station_id),
         license_expiry = VALUES(license_expiry),
         medical_cert_expiry = VALUES(medical_cert_expiry),
         status = VALUES(status)`,
      [
        d.id,
        d.name,
        d.licenseNumber,
        d.phone,
        d.email,
        d.licenseClass,
        d.stationId,
        d.licenseExpiry || null,
        d.medicalCertExpiry || null,
        d.status || 'Active',
      ]
    );
  }

  // 3. Vehicles
  for (const v of INITIAL_VEHICLES) {
    await conn.query(
      `INSERT INTO vehicles (
         id, plate_number, chassis_number, make, model, year_of_manufacture, year_of_purchase,
         designation, status, road_worthy_expiry, station_id, current_driver, base_mileage,
         fuel_capacity, insurance_company, insurance_policy_number, insurance_expiry_date,
         last_service_date, last_service_mileage
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE plate_number = VALUES(plate_number)`,
      [
        v.id,
        v.plateNumber,
        v.chassisNumber,
        v.make,
        v.model,
        v.yearOfManufacture,
        v.yearOfPurchase,
        v.designation,
        v.status,
        v.roadWorthyExpiry,
        v.stationId,
        v.currentDriver,
        v.baseMileage,
        v.fuelCapacity,
        v.insuranceCompany,
        v.insurancePolicyNumber,
        v.insuranceExpiryDate,
        v.lastServiceDate,
        v.lastServiceMileage,
      ]
    );
  }

  // 4. Maintenance logs
  for (const m of INITIAL_MAINTENANCE_LOGS) {
    await conn.query(
      `INSERT INTO maintenance_logs (
         id, vehicle_id, service_date, service_type, cost, notes, status, parts_replaced,
         other_work_done, odometer_reading, vendor_name, invoice_ref
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE cost = VALUES(cost)`,
      [
        m.id,
        m.vehicleId,
        m.serviceDate,
        m.serviceType,
        m.cost,
        m.notes,
        m.status,
        m.partsReplaced.join(', '),
        m.otherWorkDone || null,
        m.odometerReading ?? null,
        m.vendorName || null,
        m.invoiceRef || null,
      ]
    );
  }

  // 5. Fuel logs
  for (const f of INITIAL_FUEL_LOGS) {
    await conn.query(
      `INSERT INTO fuel_logs (id, vehicle_id, date, liters, cost, odometer_reading)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE cost = VALUES(cost)`,
      [f.id, f.vehicleId, f.date, f.liters, f.cost, f.odometerReading]
    );
  }

  // 6. Assignment logs
  for (const a of INITIAL_ASSIGNMENT_LOGS) {
    await conn.query(
      `INSERT INTO assignment_logs (id, vehicle_id, date, driver_name, station_id, notes)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE driver_name = VALUES(driver_name)`,
      [a.id, a.vehicleId, a.date, a.driverName, a.stationId, a.notes || null]
    );
  }

  // 7. Trip logs
  for (const t of INITIAL_TRIP_LOGS) {
    await conn.query(
      `INSERT INTO trip_logs (
         id, vehicle_id, driver_name, purpose, origin, destination,
         requesting_department, authorizing_officer, departure_time, return_time,
         start_odometer, end_odometer, distance_km, status, notes
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE status = VALUES(status)`,
      [
        t.id,
        t.vehicleId,
        t.driverName,
        t.purpose,
        t.origin,
        t.destination,
        t.requestingDepartment,
        t.authorizingOfficer,
        t.departureTime,
        t.returnTime || null,
        t.startOdometer,
        t.endOdometer ?? null,
        t.distanceKm ?? null,
        t.status,
        t.notes || null,
      ]
    );
  }
}

export async function seedDefaultSettingsAndCms(conn: PoolConnection, forceReset = false): Promise<void> {
  if (forceReset) {
    await conn.query('DELETE FROM system_settings');
    await conn.query('DELETE FROM cms_items');
  }

  const [settingsCountRows] = await conn.query<RowDataPacket[]>(
    'SELECT COUNT(*) AS cnt FROM system_settings'
  );
  if (Number(settingsCountRows[0]?.cnt ?? 0) === 0) {
    await conn.query(
      `INSERT INTO system_settings (
         id, road_worthy_threshold, insurance_threshold, service_reminder_threshold,
         service_months_threshold, service_mileage_threshold, admin_name, admin_branch, fuel_price_per_liter
       ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        DEFAULT_SYSTEM_SETTINGS.roadWorthyThreshold,
        DEFAULT_SYSTEM_SETTINGS.insuranceThreshold,
        DEFAULT_SYSTEM_SETTINGS.serviceReminderThreshold,
        DEFAULT_SYSTEM_SETTINGS.serviceMonthsThreshold,
        DEFAULT_SYSTEM_SETTINGS.serviceMileageThreshold,
        DEFAULT_SYSTEM_SETTINGS.adminName,
        DEFAULT_SYSTEM_SETTINGS.adminBranch,
        DEFAULT_SYSTEM_SETTINGS.fuelPricePerLiter,
      ]
    );
  }

  const [cmsCountRows] = await conn.query<RowDataPacket[]>(
    'SELECT COUNT(*) AS cnt FROM cms_items'
  );
  if (Number(cmsCountRows[0]?.cnt ?? 0) === 0) {
    const categories: (keyof CMSData)[] = [
      'insuranceCompanies',
      'vehicleDesignations',
      'licenseClasses',
      'serviceTypes',
    ];
    for (const category of categories) {
      for (const value of DEFAULT_CMS_DATA[category]) {
        await conn.query(
          'INSERT IGNORE INTO cms_items (category, value) VALUES (?, ?)',
          [category, value]
        );
      }
    }
  }
}

async function runEnsureFleetSchema(): Promise<void> {
  const conn = await pool.getConnection();
  try {
    // 1. Core tables
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`users\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`username\` varchar(50) NOT NULL UNIQUE,
        \`email\` varchar(100) NOT NULL UNIQUE,
        \`password_hash\` varchar(255) NOT NULL,
        \`name\` varchar(150) NOT NULL,
        \`role\` varchar(50) NOT NULL DEFAULT 'Super Admin',
        \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`stations\` (
        \`id\` varchar(50) NOT NULL,
        \`name\` varchar(100) NOT NULL,
        \`location\` varchar(100) NOT NULL,
        \`code\` varchar(20) NOT NULL,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`drivers\` (
        \`id\` varchar(50) NOT NULL,
        \`name\` varchar(150) NOT NULL,
        \`license_number\` varchar(50) NOT NULL,
        \`phone\` varchar(30) NOT NULL,
        \`email\` varchar(100) NOT NULL,
        \`license_class\` varchar(20) NOT NULL,
        \`station_id\` varchar(50) NOT NULL,
        \`license_expiry\` date NULL,
        \`medical_cert_expiry\` date NULL,
        \`status\` varchar(30) NOT NULL DEFAULT 'Active',
        PRIMARY KEY (\`id\`),
        FOREIGN KEY (\`station_id\`) REFERENCES \`stations\`(\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`vehicles\` (
        \`id\` varchar(50) NOT NULL,
        \`plate_number\` varchar(50) NOT NULL,
        \`chassis_number\` varchar(100) NOT NULL,
        \`make\` varchar(100) NOT NULL,
        \`model\` varchar(100) NOT NULL,
        \`year_of_manufacture\` int NOT NULL,
        \`year_of_purchase\` int NOT NULL,
        \`designation\` varchar(100) NOT NULL,
        \`status\` enum('Active','In Service','Maintenance','Out of Service') NOT NULL DEFAULT 'Active',
        \`road_worthy_expiry\` date NOT NULL,
        \`station_id\` varchar(50) NOT NULL,
        \`current_driver\` varchar(150) NOT NULL,
        \`base_mileage\` int NOT NULL,
        \`fuel_capacity\` int NOT NULL,
        \`insurance_company\` varchar(150) NOT NULL,
        \`insurance_policy_number\` varchar(100) NOT NULL,
        \`insurance_expiry_date\` date NOT NULL,
        \`last_service_date\` date NOT NULL,
        \`last_service_mileage\` int NOT NULL,
        PRIMARY KEY (\`id\`),
        FOREIGN KEY (\`station_id\`) REFERENCES \`stations\`(\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`maintenance_logs\` (
        \`id\` varchar(50) NOT NULL,
        \`vehicle_id\` varchar(50) NOT NULL,
        \`service_date\` date NOT NULL,
        \`service_type\` varchar(100) NOT NULL,
        \`cost\` decimal(10,2) NOT NULL,
        \`notes\` text,
        \`status\` varchar(30) NOT NULL DEFAULT 'Pending',
        \`parts_replaced\` text,
        \`other_work_done\` text NULL,
        \`odometer_reading\` int NULL,
        \`vendor_name\` varchar(150) NULL,
        \`invoice_ref\` varchar(100) NULL,
        PRIMARY KEY (\`id\`),
        FOREIGN KEY (\`vehicle_id\`) REFERENCES \`vehicles\`(\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`fuel_logs\` (
        \`id\` varchar(50) NOT NULL,
        \`vehicle_id\` varchar(50) NOT NULL,
        \`date\` date NOT NULL,
        \`liters\` decimal(10,2) NOT NULL,
        \`cost\` decimal(10,2) NOT NULL,
        \`odometer_reading\` int NOT NULL,
        PRIMARY KEY (\`id\`),
        FOREIGN KEY (\`vehicle_id\`) REFERENCES \`vehicles\`(\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`assignment_logs\` (
        \`id\` varchar(50) NOT NULL,
        \`vehicle_id\` varchar(50) NOT NULL,
        \`date\` date NOT NULL,
        \`driver_name\` varchar(150) NOT NULL,
        \`station_id\` varchar(50) NOT NULL,
        \`notes\` text,
        PRIMARY KEY (\`id\`),
        FOREIGN KEY (\`vehicle_id\`) REFERENCES \`vehicles\`(\`id\`),
        FOREIGN KEY (\`station_id\`) REFERENCES \`stations\`(\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // 2. New tables for Phase 2 & Phase 4
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`cms_items\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`category\` varchar(50) NOT NULL,
        \`value\` varchar(200) NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_cms_cat_val\` (\`category\`, \`value\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`system_settings\` (
        \`id\` int NOT NULL DEFAULT 1,
        \`road_worthy_threshold\` int NOT NULL DEFAULT 30,
        \`insurance_threshold\` int NOT NULL DEFAULT 30,
        \`service_reminder_threshold\` int NOT NULL DEFAULT 14,
        \`service_months_threshold\` int NOT NULL DEFAULT 3,
        \`service_mileage_threshold\` int NOT NULL DEFAULT 5000,
        \`admin_name\` varchar(150) NOT NULL DEFAULT 'System Admin',
        \`admin_branch\` varchar(150) NOT NULL DEFAULT 'DVLA Headquarters',
        \`fuel_price_per_liter\` decimal(10,2) NOT NULL DEFAULT 15.00,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`trip_logs\` (
        \`id\` varchar(50) NOT NULL,
        \`vehicle_id\` varchar(50) NOT NULL,
        \`driver_name\` varchar(150) NOT NULL,
        \`purpose\` varchar(255) NOT NULL,
        \`origin\` varchar(150) NOT NULL,
        \`destination\` varchar(150) NOT NULL,
        \`requesting_department\` varchar(150) NOT NULL,
        \`authorizing_officer\` varchar(150) NOT NULL,
        \`departure_time\` varchar(40) NOT NULL,
        \`return_time\` varchar(40) NULL,
        \`start_odometer\` int NOT NULL,
        \`end_odometer\` int NULL,
        \`distance_km\` int NULL,
        \`status\` varchar(30) NOT NULL DEFAULT 'In Progress',
        \`notes\` text NULL,
        PRIMARY KEY (\`id\`),
        FOREIGN KEY (\`vehicle_id\`) REFERENCES \`vehicles\`(\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`fleet_audit_logs\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`actor_username\` varchar(100) NOT NULL,
        \`actor_role\` varchar(50) NOT NULL,
        \`action\` varchar(80) NOT NULL,
        \`entity_type\` varchar(60) NOT NULL,
        \`entity_id\` varchar(80) NOT NULL,
        \`summary\` text NOT NULL,
        \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // 3. Idempotent column upgrades for existing MySQL volumes
    const addedLicExpiry = await addColumnIfMissing(conn, 'drivers', 'license_expiry', 'DATE NULL');
    await addColumnIfMissing(conn, 'drivers', 'medical_cert_expiry', 'DATE NULL');
    await addColumnIfMissing(conn, 'drivers', 'status', "VARCHAR(30) NOT NULL DEFAULT 'Active'");

    await addColumnIfMissing(conn, 'maintenance_logs', 'other_work_done', 'TEXT NULL');
    await addColumnIfMissing(conn, 'maintenance_logs', 'odometer_reading', 'INT NULL');
    await addColumnIfMissing(conn, 'maintenance_logs', 'vendor_name', 'VARCHAR(150) NULL');
    await addColumnIfMissing(conn, 'maintenance_logs', 'invoice_ref', 'VARCHAR(100) NULL');

    // Expand maintenance_logs.status from legacy ENUM('Pending','Completed') to VARCHAR(30)
    const [statusColRows] = await conn.query<RowDataPacket[]>(
      `SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'maintenance_logs' AND COLUMN_NAME = 'status'`
    );
    if (String(statusColRows[0]?.DATA_TYPE ?? '').toLowerCase() === 'enum') {
      await conn.query(
        "ALTER TABLE `maintenance_logs` MODIFY COLUMN `status` VARCHAR(30) NOT NULL DEFAULT 'Pending'"
      );
    }

    // Backfill default expiry dates on seeded drivers ONLY if column was freshly migrated
    if (addedLicExpiry) {
      for (const d of INITIAL_DRIVERS) {
        await conn.query(
          `UPDATE drivers
           SET license_expiry = COALESCE(license_expiry, ?),
               medical_cert_expiry = COALESCE(medical_cert_expiry, ?)
           WHERE id = ?`,
          [d.licenseExpiry || null, d.medicalCertExpiry || null, d.id]
        );
      }
    }

    // 4. Safe seed users ONLY if users table is empty
    const [usersCountRows] = await conn.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS cnt FROM users'
    );
    if (Number(usersCountRows[0]?.cnt ?? 0) === 0) {
      await conn.query(
        `INSERT INTO users (username, email, password_hash, name, role) VALUES
         ('admin', 'admin@dvla.gov.gh', ?, 'DVLA Fleet Administrator', 'Super Admin'),
         ('fleet_manager', 'fleet.manager@dvla.gov.gh', ?, 'Fleet Manager', 'Fleet Manager'),
         ('transport_officer', 'transport.officer@dvla.gov.gh', ?, 'Transport Officer', 'Transport Officer'),
         ('fleet_auditor', 'fleet.auditor@dvla.gov.gh', ?, 'Fleet Auditor', 'Fleet Auditor')`,
        [DEFAULT_PASSWORD_HASH, DEFAULT_PASSWORD_HASH, DEFAULT_PASSWORD_HASH, DEFAULT_PASSWORD_HASH]
      );
    }

    // 5. Safe seed settings & CMS if empty
    await seedDefaultSettingsAndCms(conn, false);

    // 6. Safe seed fleet domain data ONLY if BOTH stations and vehicles are empty
    const [stationCountRows] = await conn.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS cnt FROM stations'
    );
    const [vehicleCountRows] = await conn.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS cnt FROM vehicles'
    );
    if (
      Number(stationCountRows[0]?.cnt ?? 0) === 0 &&
      Number(vehicleCountRows[0]?.cnt ?? 0) === 0
    ) {
      await seedInitialFleetData(conn);
    }
  } finally {
    conn.release();
  }
}

export async function ensureFleetSchema(): Promise<void> {
  if (!globalForSchema.fleetSchemaPromise) {
    globalForSchema.fleetSchemaPromise = runEnsureFleetSchema().catch((err) => {
      globalForSchema.fleetSchemaPromise = undefined;
      throw err;
    });
  }
  return globalForSchema.fleetSchemaPromise;
}

export interface FleetBootstrapPayload {
  stations: Station[];
  vehicles: Vehicle[];
  drivers: Driver[];
  maintenanceLogs: MaintenanceLog[];
  fuelLogs: FuelLog[];
  assignmentLogs: AssignmentLog[];
  tripLogs: TripLog[];
  cmsData: CMSData;
  systemSettings: SystemSettings;
  auditLogs: FleetAuditLog[];
}

export function mapPartsString(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((p) => String(p).trim()).filter(Boolean);
  }
  const str = String(raw).trim();
  if (!str) return [];
  if (str.startsWith('[')) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) {
        return parsed.map((p) => String(p).trim()).filter(Boolean);
      }
    } catch {
      // fall through to comma split
    }
  }
  return str
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
}

export async function fetchBootstrapPayload(): Promise<FleetBootstrapPayload> {
  await ensureFleetSchema();

  const [
    [stationRows],
    [driverRows],
    [vehicleRows],
    [maintRows],
    [fuelRows],
    [assignRows],
    [tripRows],
    [cmsRows],
    [settingsRows],
    [auditRows],
  ] = await Promise.all([
    pool.query<RowDataPacket[]>('SELECT id, name, location, code FROM stations ORDER BY name ASC'),
    pool.query<RowDataPacket[]>(
      'SELECT id, name, license_number, phone, email, license_class, station_id, license_expiry, medical_cert_expiry, status FROM drivers ORDER BY name ASC'
    ),
    pool.query<RowDataPacket[]>(
      `SELECT id, plate_number, chassis_number, make, model, year_of_manufacture, year_of_purchase,
              designation, status, road_worthy_expiry, station_id, current_driver, base_mileage,
              fuel_capacity, insurance_company, insurance_policy_number, insurance_expiry_date,
              last_service_date, last_service_mileage
       FROM vehicles ORDER BY plate_number ASC`
    ),
    pool.query<RowDataPacket[]>(
      `SELECT id, vehicle_id, service_date, service_type, cost, notes, status, parts_replaced,
              other_work_done, odometer_reading, vendor_name, invoice_ref
       FROM maintenance_logs ORDER BY service_date DESC, id DESC`
    ),
    pool.query<RowDataPacket[]>(
      `SELECT id, vehicle_id, date, liters, cost, odometer_reading
       FROM fuel_logs ORDER BY date DESC, odometer_reading DESC`
    ),
    pool.query<RowDataPacket[]>(
      `SELECT id, vehicle_id, date, driver_name, station_id, notes
       FROM assignment_logs ORDER BY date DESC, id DESC`
    ),
    pool.query<RowDataPacket[]>(
      `SELECT id, vehicle_id, driver_name, purpose, origin, destination,
              requesting_department, authorizing_officer, departure_time, return_time,
              start_odometer, end_odometer, distance_km, status, notes
       FROM trip_logs ORDER BY departure_time DESC, id DESC`
    ),
    pool.query<RowDataPacket[]>('SELECT category, value FROM cms_items ORDER BY id ASC'),
    pool.query<RowDataPacket[]>('SELECT * FROM system_settings WHERE id = 1 LIMIT 1'),
    pool.query<RowDataPacket[]>(
      `SELECT id, actor_username, actor_role, action, entity_type, entity_id, summary, created_at
       FROM fleet_audit_logs ORDER BY id DESC LIMIT 100`
    ),
  ]);

  const stations: Station[] = stationRows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    location: String(r.location),
    code: String(r.code),
  }));

  const drivers: Driver[] = driverRows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    licenseNumber: String(r.license_number),
    phone: String(r.phone),
    email: String(r.email || ''),
    licenseClass: String(r.license_class),
    stationId: String(r.station_id),
    licenseExpiry: r.license_expiry ? normalizeISODate(r.license_expiry) : undefined,
    medicalCertExpiry: r.medical_cert_expiry
      ? normalizeISODate(r.medical_cert_expiry)
      : undefined,
    status: (r.status as DriverStatus) || 'Active',
  }));

  const vehicles: Vehicle[] = vehicleRows.map((r) => ({
    id: String(r.id),
    plateNumber: String(r.plate_number),
    chassisNumber: String(r.chassis_number),
    make: String(r.make),
    model: String(r.model),
    yearOfManufacture: Number(r.year_of_manufacture),
    yearOfPurchase: Number(r.year_of_purchase),
    designation: String(r.designation),
    status: r.status as VehicleStatus,
    roadWorthyExpiry: normalizeISODate(r.road_worthy_expiry),
    stationId: String(r.station_id),
    currentDriver: String(r.current_driver),
    baseMileage: Number(r.base_mileage),
    fuelCapacity: Number(r.fuel_capacity),
    insuranceCompany: String(r.insurance_company),
    insurancePolicyNumber: String(r.insurance_policy_number),
    insuranceExpiryDate: normalizeISODate(r.insurance_expiry_date),
    lastServiceDate: normalizeISODate(r.last_service_date),
    lastServiceMileage: Number(r.last_service_mileage),
  }));

  const maintenanceLogs: MaintenanceLog[] = maintRows.map((r) => ({
    id: String(r.id),
    vehicleId: String(r.vehicle_id),
    serviceDate: normalizeISODate(r.service_date),
    serviceType: String(r.service_type),
    cost: Number(r.cost),
    notes: String(r.notes || ''),
    status: (r.status as MaintenanceStatus) || 'Pending',
    partsReplaced: mapPartsString(r.parts_replaced),
    otherWorkDone: r.other_work_done ? String(r.other_work_done) : undefined,
    odometerReading:
      r.odometer_reading !== null && r.odometer_reading !== undefined
        ? Number(r.odometer_reading)
        : undefined,
    vendorName: r.vendor_name ? String(r.vendor_name) : undefined,
    invoiceRef: r.invoice_ref ? String(r.invoice_ref) : undefined,
  }));

  const fuelLogs: FuelLog[] = fuelRows.map((r) => ({
    id: String(r.id),
    vehicleId: String(r.vehicle_id),
    date: normalizeISODate(r.date),
    liters: Number(r.liters),
    cost: Number(r.cost),
    odometerReading: Number(r.odometer_reading),
  }));

  const assignmentLogs: AssignmentLog[] = assignRows.map((r) => ({
    id: String(r.id),
    vehicleId: String(r.vehicle_id),
    date: normalizeISODate(r.date),
    driverName: String(r.driver_name),
    stationId: String(r.station_id),
    notes: r.notes ? String(r.notes) : undefined,
  }));

  const tripLogs: TripLog[] = tripRows.map((r) => ({
    id: String(r.id),
    vehicleId: String(r.vehicle_id),
    driverName: String(r.driver_name),
    purpose: String(r.purpose),
    origin: String(r.origin),
    destination: String(r.destination),
    requestingDepartment: String(r.requesting_department),
    authorizingOfficer: String(r.authorizing_officer),
    departureTime: String(r.departure_time),
    returnTime: r.return_time ? String(r.return_time) : undefined,
    startOdometer: Number(r.start_odometer),
    endOdometer:
      r.end_odometer !== null && r.end_odometer !== undefined
        ? Number(r.end_odometer)
        : undefined,
    distanceKm:
      r.distance_km !== null && r.distance_km !== undefined
        ? Number(r.distance_km)
        : undefined,
    status: (r.status as TripStatus) || 'In Progress',
    notes: r.notes ? String(r.notes) : undefined,
  }));

  const cmsData: CMSData = {
    insuranceCompanies: [],
    vehicleDesignations: [],
    licenseClasses: [],
    serviceTypes: [],
  };
  for (const r of cmsRows) {
    const cat = String(r.category) as keyof CMSData;
    if (cat in cmsData) {
      cmsData[cat].push(String(r.value));
    }
  }

  const sRow = settingsRows[0];
  const systemSettings: SystemSettings = sRow
    ? {
        roadWorthyThreshold: Number(sRow.road_worthy_threshold),
        insuranceThreshold: Number(sRow.insurance_threshold),
        serviceReminderThreshold: Number(sRow.service_reminder_threshold),
        serviceMonthsThreshold: Number(sRow.service_months_threshold),
        serviceMileageThreshold: Number(sRow.service_mileage_threshold),
        adminName: String(sRow.admin_name),
        adminBranch: String(sRow.admin_branch),
        fuelPricePerLiter: Number(sRow.fuel_price_per_liter),
      }
    : { ...DEFAULT_SYSTEM_SETTINGS };

  const auditLogs: FleetAuditLog[] = auditRows.map((r) => ({
    id: Number(r.id),
    actorUsername: String(r.actor_username),
    actorRole: String(r.actor_role),
    action: String(r.action),
    entityType: String(r.entity_type),
    entityId: String(r.entity_id),
    summary: String(r.summary),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
  }));

  return {
    stations,
    vehicles,
    drivers,
    maintenanceLogs,
    fuelLogs,
    assignmentLogs,
    tripLogs,
    cmsData,
    systemSettings,
    auditLogs,
  };
}
