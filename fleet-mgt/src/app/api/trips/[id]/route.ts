import { NextRequest, NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import { ensureFleetSchema } from '@/lib/ensureFleetSchema';
import { logFleetAudit, requireAuth } from '@/lib/auth';
import { canOperateFleet } from '@/lib/rbac';
import { nowLocalDateTimeISO } from '@/lib/dates';
import type { TripLog, TripStatus } from '@/types/fleet';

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
      'SELECT * FROM trip_logs WHERE id = ? LIMIT 1',
      [id]
    );
    if (rows.length === 0) {
      return NextResponse.json({ message: 'Trip record not found.' }, { status: 404 });
    }
    const cur = rows[0];

    const isCompleteAction = body?.action === 'complete';
    const nextStatus: TripStatus = isCompleteAction
      ? 'Completed'
      : body?.status === 'Completed' || body?.status === 'In Progress'
      ? (body.status as TripStatus)
      : ((cur.status as TripStatus) || 'In Progress');

    const startOdometer = Math.round(Number(body?.startOdometer ?? cur.start_odometer));
    let endOdometer: number | undefined =
      body?.endOdometer !== undefined && body?.endOdometer !== null && body?.endOdometer !== ''
        ? Math.round(Number(body.endOdometer))
        : cur.end_odometer !== null && cur.end_odometer !== undefined
        ? Number(cur.end_odometer)
        : undefined;

    let distanceKm: number | undefined;
    let returnTime: string | undefined =
      body?.returnTime !== undefined
        ? String(body.returnTime || '').trim() || undefined
        : cur.return_time
        ? String(cur.return_time)
        : undefined;

    if (nextStatus === 'Completed') {
      if (endOdometer === undefined || !Number.isFinite(endOdometer) || endOdometer < startOdometer) {
        return NextResponse.json(
          { message: 'End odometer must be greater than or equal to start odometer.' },
          { status: 400 }
        );
      }
      distanceKm = endOdometer - startOdometer;
      if (!returnTime) returnTime = nowLocalDateTimeISO();
    } else {
      endOdometer = undefined;
      distanceKm = undefined;
      returnTime = undefined;
    }

    const updated: TripLog = {
      id,
      vehicleId: String(body?.vehicleId ?? cur.vehicle_id),
      driverName: String(body?.driverName ?? cur.driver_name).trim(),
      purpose: String(body?.purpose ?? cur.purpose).trim(),
      origin: String(body?.origin ?? cur.origin).trim(),
      destination: String(body?.destination ?? cur.destination).trim(),
      requestingDepartment: String(body?.requestingDepartment ?? cur.requesting_department).trim(),
      authorizingOfficer: String(body?.authorizingOfficer ?? cur.authorizing_officer).trim(),
      departureTime: String(body?.departureTime ?? cur.departure_time).trim(),
      returnTime,
      startOdometer,
      endOdometer,
      distanceKm,
      status: nextStatus,
      notes:
        body?.notes !== undefined
          ? String(body.notes || '').trim() || undefined
          : cur.notes
          ? String(cur.notes)
          : undefined,
    };

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        `UPDATE trip_logs SET
           vehicle_id = ?, driver_name = ?, purpose = ?, origin = ?, destination = ?,
           requesting_department = ?, authorizing_officer = ?, departure_time = ?,
           return_time = ?, start_odometer = ?, end_odometer = ?, distance_km = ?,
           status = ?, notes = ?
         WHERE id = ?`,
        [
          updated.vehicleId,
          updated.driverName,
          updated.purpose,
          updated.origin,
          updated.destination,
          updated.requestingDepartment,
          updated.authorizingOfficer,
          updated.departureTime,
          updated.returnTime || null,
          updated.startOdometer,
          updated.endOdometer ?? null,
          updated.distanceKm ?? null,
          updated.status,
          updated.notes || null,
          id,
        ]
      );

      if (updated.status === 'Completed') {
        // Return vehicle from 'In Service' to 'Active' if no other active trips exist
        const [otherActive] = await conn.query<RowDataPacket[]>(
          "SELECT COUNT(*) AS cnt FROM trip_logs WHERE vehicle_id = ? AND status = 'In Progress' AND id <> ?",
          [updated.vehicleId, id]
        );
        if (Number(otherActive[0]?.cnt ?? 0) === 0) {
          await conn.query(
            "UPDATE vehicles SET status = 'Active' WHERE id = ? AND status = 'In Service'",
            [updated.vehicleId]
          );
        }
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
      isCompleteAction ? 'COMPLETE_TRIP' : 'UPDATE_TRIP',
      'trip',
      id,
      `${isCompleteAction ? 'Completed' : 'Updated'} trip ${updated.origin} -> ${updated.destination} (${updated.distanceKm ?? 0} km).`
    );

    return NextResponse.json({ tripLog: updated });
  } catch (err) {
    console.error('PUT /api/trips/[id] error:', err);
    return NextResponse.json({ message: 'Failed to update trip record.' }, { status: 500 });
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
      'SELECT vehicle_id, origin, destination FROM trip_logs WHERE id = ? LIMIT 1',
      [id]
    );
    if (rows.length === 0) {
      return NextResponse.json({ message: 'Trip record not found.' }, { status: 404 });
    }

    await pool.query('DELETE FROM trip_logs WHERE id = ?', [id]);

    await logFleetAudit(
      auth.user,
      'DELETE_TRIP',
      'trip',
      id,
      `Deleted trip ${rows[0].origin} -> ${rows[0].destination}.`
    );

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error('DELETE /api/trips/[id] error:', err);
    return NextResponse.json({ message: 'Failed to delete trip record.' }, { status: 500 });
  }
}
