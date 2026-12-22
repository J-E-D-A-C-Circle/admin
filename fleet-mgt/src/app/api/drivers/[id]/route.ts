import { NextRequest, NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import { ensureFleetSchema } from '@/lib/ensureFleetSchema';
import { logFleetAudit, requireAuth } from '@/lib/auth';
import { canOperateFleet } from '@/lib/rbac';
import { normalizeISODate } from '@/lib/dates';
import type { Driver, DriverStatus } from '@/types/fleet';

const VALID_DRIVER_STATUSES: DriverStatus[] = ['Active', 'On Leave', 'Suspended'];

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, canOperateFleet);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));

    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT * FROM drivers WHERE id = ? LIMIT 1',
      [id]
    );
    if (rows.length === 0) {
      return NextResponse.json({ message: 'Driver not found.' }, { status: 404 });
    }
    const existing = rows[0];
    const oldName = String(existing.name);

    const updated: Driver = {
      id,
      name: String(body?.name ?? existing.name).trim(),
      licenseNumber: String(body?.licenseNumber ?? existing.license_number).trim(),
      phone: String(body?.phone ?? existing.phone).trim(),
      email: String(body?.email ?? existing.email ?? '').trim() || 'N/A',
      licenseClass: String(body?.licenseClass ?? existing.license_class).trim(),
      stationId: String(body?.stationId ?? existing.station_id).trim(),
      licenseExpiry:
        body?.licenseExpiry !== undefined
          ? normalizeISODate(body.licenseExpiry) || undefined
          : existing.license_expiry
          ? normalizeISODate(existing.license_expiry)
          : undefined,
      medicalCertExpiry:
        body?.medicalCertExpiry !== undefined
          ? normalizeISODate(body.medicalCertExpiry) || undefined
          : existing.medical_cert_expiry
          ? normalizeISODate(existing.medical_cert_expiry)
          : undefined,
      status: VALID_DRIVER_STATUSES.includes(body?.status)
        ? (body.status as DriverStatus)
        : ((existing.status as DriverStatus) || 'Active'),
    };

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        `UPDATE drivers SET
           name = ?, license_number = ?, phone = ?, email = ?, license_class = ?,
           station_id = ?, license_expiry = ?, medical_cert_expiry = ?, status = ?
         WHERE id = ?`,
        [
          updated.name,
          updated.licenseNumber,
          updated.phone,
          updated.email,
          updated.licenseClass,
          updated.stationId,
          updated.licenseExpiry || null,
          updated.medicalCertExpiry || null,
          updated.status || 'Active',
          id,
        ]
      );

      if (oldName !== updated.name) {
        await conn.query(
          'UPDATE vehicles SET current_driver = ? WHERE current_driver = ?',
          [updated.name, oldName]
        );
      }

      await conn.commit();
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }

    await logFleetAudit(
      auth.user,
      'UPDATE_DRIVER',
      'driver',
      id,
      `Updated driver ${updated.name} (${updated.licenseNumber}).`
    );

    return NextResponse.json({ driver: updated });
  } catch (err) {
    console.error('PUT /api/drivers/[id] error:', err);
    return NextResponse.json({ message: 'Failed to update driver.' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, canOperateFleet);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const { id } = await context.params;

    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT name FROM drivers WHERE id = ? LIMIT 1',
      [id]
    );
    if (rows.length === 0) {
      return NextResponse.json({ message: 'Driver not found.' }, { status: 404 });
    }
    const driverName = String(rows[0].name);

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        "UPDATE vehicles SET current_driver = 'Unassigned' WHERE current_driver = ?",
        [driverName]
      );
      await conn.query('DELETE FROM drivers WHERE id = ?', [id]);
      await conn.commit();
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }

    await logFleetAudit(
      auth.user,
      'DELETE_DRIVER',
      'driver',
      id,
      `Removed driver ${driverName} and unassigned linked vehicles.`
    );

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error('DELETE /api/drivers/[id] error:', err);
    return NextResponse.json({ message: 'Failed to delete driver.' }, { status: 500 });
  }
}
