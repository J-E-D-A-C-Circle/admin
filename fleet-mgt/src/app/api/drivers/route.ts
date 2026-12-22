import { NextRequest, NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import { ensureFleetSchema } from '@/lib/ensureFleetSchema';
import { logFleetAudit, requireAuth } from '@/lib/auth';
import { canOperateFleet } from '@/lib/rbac';
import { normalizeISODate } from '@/lib/dates';
import type { Driver, DriverStatus } from '@/types/fleet';

const VALID_DRIVER_STATUSES: DriverStatus[] = ['Active', 'On Leave', 'Suspended'];

function mapDriverRow(r: RowDataPacket): Driver {
  return {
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
  };
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, name, license_number, phone, email, license_class, station_id,
              license_expiry, medical_cert_expiry, status
       FROM drivers ORDER BY name ASC`
    );
    return NextResponse.json({ drivers: rows.map(mapDriverRow) });
  } catch (err) {
    console.error('GET /api/drivers error:', err);
    return NextResponse.json({ message: 'Failed to load drivers.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, canOperateFleet);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const body = await req.json().catch(() => ({}));
    const name = String(body?.name ?? '').trim();
    const licenseNumber = String(body?.licenseNumber ?? '').trim();
    const phone = String(body?.phone ?? '').trim();
    const stationId = String(body?.stationId ?? '').trim();

    if (!name || !licenseNumber || !phone || !stationId) {
      return NextResponse.json(
        { message: 'Name, license number, phone, and station are required.' },
        { status: 400 }
      );
    }

    const [dupRows] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM drivers WHERE LOWER(license_number) = LOWER(?) LIMIT 1',
      [licenseNumber]
    );
    if (dupRows.length > 0) {
      return NextResponse.json(
        { message: `Driver with license number "${licenseNumber}" already exists.` },
        { status: 409 }
      );
    }

    const status: DriverStatus = VALID_DRIVER_STATUSES.includes(body?.status)
      ? (body.status as DriverStatus)
      : 'Active';

    const driver: Driver = {
      id: body?.id ? String(body.id) : `d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      licenseNumber,
      phone,
      email: String(body?.email ?? '').trim() || 'N/A',
      licenseClass: String(body?.licenseClass ?? 'Class B').trim(),
      stationId,
      licenseExpiry: body?.licenseExpiry ? normalizeISODate(body.licenseExpiry) : undefined,
      medicalCertExpiry: body?.medicalCertExpiry
        ? normalizeISODate(body.medicalCertExpiry)
        : undefined,
      status,
    };

    await pool.query(
      `INSERT INTO drivers (
         id, name, license_number, phone, email, license_class, station_id,
         license_expiry, medical_cert_expiry, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        driver.id,
        driver.name,
        driver.licenseNumber,
        driver.phone,
        driver.email,
        driver.licenseClass,
        driver.stationId,
        driver.licenseExpiry || null,
        driver.medicalCertExpiry || null,
        driver.status || 'Active',
      ]
    );

    await logFleetAudit(
      auth.user,
      'CREATE_DRIVER',
      'driver',
      driver.id,
      `Registered driver ${driver.name} (${driver.licenseNumber}).`
    );

    return NextResponse.json({ driver }, { status: 201 });
  } catch (err) {
    console.error('POST /api/drivers error:', err);
    return NextResponse.json({ message: 'Failed to create driver.' }, { status: 500 });
  }
}
