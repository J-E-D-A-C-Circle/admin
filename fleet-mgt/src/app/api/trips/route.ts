import { NextRequest, NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import { ensureFleetSchema } from '@/lib/ensureFleetSchema';
import { logFleetAudit, requireAuth } from '@/lib/auth';
import { canOperateFleet } from '@/lib/rbac';
import { nowLocalDateTimeISO } from '@/lib/dates';
import type { TripLog, TripStatus } from '@/types/fleet';

function mapTripRow(r: RowDataPacket): TripLog {
  return {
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
  };
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, vehicle_id, driver_name, purpose, origin, destination,
              requesting_department, authorizing_officer, departure_time, return_time,
              start_odometer, end_odometer, distance_km, status, notes
       FROM trip_logs ORDER BY departure_time DESC, id DESC`
    );
    return NextResponse.json({ tripLogs: rows.map(mapTripRow) });
  } catch (err) {
    console.error('GET /api/trips error:', err);
    return NextResponse.json({ message: 'Failed to load trip logs.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, canOperateFleet);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const body = await req.json().catch(() => ({}));

    const vehicleId = String(body?.vehicleId ?? '').trim();
    const driverName = String(body?.driverName ?? '').trim();
    const purpose = String(body?.purpose ?? '').trim();
    const origin = String(body?.origin ?? '').trim();
    const destination = String(body?.destination ?? '').trim();
    const requestingDepartment = String(body?.requestingDepartment ?? '').trim();
    const authorizingOfficer = String(body?.authorizingOfficer ?? '').trim();
    const departureTime = String(body?.departureTime ?? '').trim() || nowLocalDateTimeISO();
    const startOdometer = Math.round(Number(body?.startOdometer));

    if (
      !vehicleId ||
      !driverName ||
      !purpose ||
      !origin ||
      !destination ||
      !requestingDepartment ||
      !authorizingOfficer
    ) {
      return NextResponse.json(
        { message: 'Please complete all required dispatch trip fields.' },
        { status: 400 }
      );
    }

    if (!Number.isFinite(startOdometer) || startOdometer < 0) {
      return NextResponse.json(
        { message: 'Valid starting odometer reading is required.' },
        { status: 400 }
      );
    }

    const status: TripStatus = body?.status === 'Completed' ? 'Completed' : 'In Progress';
    let endOdometer: number | undefined;
    let distanceKm: number | undefined;
    let returnTime: string | undefined;

    if (status === 'Completed') {
      endOdometer = Math.round(Number(body?.endOdometer));
      if (!Number.isFinite(endOdometer) || endOdometer < startOdometer) {
        return NextResponse.json(
          { message: 'End odometer must be greater than or equal to start odometer.' },
          { status: 400 }
        );
      }
      distanceKm = endOdometer - startOdometer;
      returnTime = String(body?.returnTime ?? '').trim() || nowLocalDateTimeISO();
    }

    const trip: TripLog = {
      id: body?.id ? String(body.id) : `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      vehicleId,
      driverName,
      purpose,
      origin,
      destination,
      requestingDepartment,
      authorizingOfficer,
      departureTime,
      returnTime,
      startOdometer,
      endOdometer,
      distanceKm,
      status,
      notes: String(body?.notes ?? '').trim() || undefined,
    };

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        `INSERT INTO trip_logs (
           id, vehicle_id, driver_name, purpose, origin, destination,
           requesting_department, authorizing_officer, departure_time, return_time,
           start_odometer, end_odometer, distance_km, status, notes
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          trip.id,
          trip.vehicleId,
          trip.driverName,
          trip.purpose,
          trip.origin,
          trip.destination,
          trip.requestingDepartment,
          trip.authorizingOfficer,
          trip.departureTime,
          trip.returnTime || null,
          trip.startOdometer,
          trip.endOdometer ?? null,
          trip.distanceKm ?? null,
          trip.status,
          trip.notes || null,
        ]
      );

      if (trip.status === 'In Progress') {
        await conn.query(
          "UPDATE vehicles SET status = 'In Service' WHERE id = ? AND status = 'Active'",
          [trip.vehicleId]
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
      'CREATE_TRIP',
      'trip',
      trip.id,
      `Dispatched trip (${trip.origin} -> ${trip.destination}) for vehicle ${trip.vehicleId} with ${trip.driverName}.`
    );

    return NextResponse.json({ tripLog: trip }, { status: 201 });
  } catch (err) {
    console.error('POST /api/trips error:', err);
    return NextResponse.json({ message: 'Failed to create trip dispatch.' }, { status: 500 });
  }
}
