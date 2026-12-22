import { NextRequest, NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import { ensureFleetSchema } from '@/lib/ensureFleetSchema';
import { logFleetAudit, requireAuth } from '@/lib/auth';
import { canOperateFleet } from '@/lib/rbac';
import { normalizeISODate, todayISO } from '@/lib/dates';
import type { Vehicle, VehicleStatus } from '@/types/fleet';

const VALID_STATUSES: VehicleStatus[] = [
  'Active',
  'In Service',
  'Maintenance',
  'Out of Service',
];

function mapVehicleRow(r: RowDataPacket): Vehicle {
  return {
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
  };
}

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

    const [existingRows] = await pool.query<RowDataPacket[]>(
      'SELECT * FROM vehicles WHERE id = ? LIMIT 1',
      [id]
    );
    if (existingRows.length === 0) {
      return NextResponse.json({ message: 'Vehicle not found.' }, { status: 404 });
    }
    const current = mapVehicleRow(existingRows[0]);
    const today = todayISO();

    // Specialized action: reassign
    if (body?.action === 'reassign') {
      const stationId = String(body.stationId || current.stationId).trim();
      const driver = String(body.currentDriver ?? 'Unassigned').trim() || 'Unassigned';

      await pool.query(
        'UPDATE vehicles SET station_id = ?, current_driver = ? WHERE id = ?',
        [stationId, driver, id]
      );

      await pool.query(
        `INSERT INTO assignment_logs (id, vehicle_id, date, driver_name, station_id, notes)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          id,
          today,
          driver,
          stationId,
          `Quick Dispatch. Reassigned from "${current.currentDriver}" to "${driver}" at station "${stationId}".`,
        ]
      );

      await logFleetAudit(
        auth.user,
        'REASSIGN_VEHICLE',
        'vehicle',
        id,
        `Reassigned ${current.plateNumber} to ${driver} (${stationId}).`
      );

      const [updatedRows] = await pool.query<RowDataPacket[]>(
        'SELECT * FROM vehicles WHERE id = ? LIMIT 1',
        [id]
      );
      return NextResponse.json({ vehicle: mapVehicleRow(updatedRows[0]) });
    }

    // Specialized action: renewRoadWorthy
    if (body?.action === 'renew_road_worthy') {
      const newDate = normalizeISODate(body.newExpiryDate);
      const regDate = normalizeISODate(body.registrationDate, today);
      const fee = Math.max(0, Number(body.cost ?? 250) || 250);
      const notes =
        String(body.notes || '').trim() ||
        `Official DVLA inspection performed. Certificate renewed. Registered on ${regDate}.`;

      if (!newDate) {
        return NextResponse.json({ message: 'Valid expiry date is required.' }, { status: 400 });
      }

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.query('UPDATE vehicles SET road_worthy_expiry = ? WHERE id = ?', [
          newDate,
          id,
        ]);
        const logId = `m-rw-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
        await conn.query(
          `INSERT INTO maintenance_logs (
             id, vehicle_id, service_date, service_type, cost, notes, status, parts_replaced
           ) VALUES (?, ?, ?, ?, ?, ?, 'Completed', '')`,
          [logId, id, regDate, 'Road Worthy Inspection & Certification', fee, notes]
        );
        await conn.commit();
      } catch (txErr) {
        await conn.rollback();
        throw txErr;
      } finally {
        conn.release();
      }

      await logFleetAudit(
        auth.user,
        'RENEW_ROAD_WORTHY',
        'vehicle',
        id,
        `Renewed Road Worthy for ${current.plateNumber} until ${newDate}.`
      );

      const [updatedRows] = await pool.query<RowDataPacket[]>(
        'SELECT * FROM vehicles WHERE id = ? LIMIT 1',
        [id]
      );
      return NextResponse.json({ vehicle: mapVehicleRow(updatedRows[0]) });
    }

    // Specialized action: renewInsurance
    if (body?.action === 'renew_insurance') {
      const newExpiryDate = normalizeISODate(body.newExpiryDate);
      const policyNumber =
        String(body.policyNumber || current.insurancePolicyNumber).trim();
      const company = String(body.company || current.insuranceCompany).trim();

      if (!newExpiryDate) {
        return NextResponse.json(
          { message: 'Valid insurance expiry date is required.' },
          { status: 400 }
        );
      }

      await pool.query(
        `UPDATE vehicles
         SET insurance_expiry_date = ?, insurance_policy_number = ?, insurance_company = ?
         WHERE id = ?`,
        [newExpiryDate, policyNumber, company, id]
      );

      await logFleetAudit(
        auth.user,
        'RENEW_INSURANCE',
        'vehicle',
        id,
        `Renewed insurance for ${current.plateNumber} (${company}, ${policyNumber}) until ${newExpiryDate}.`
      );

      const [updatedRows] = await pool.query<RowDataPacket[]>(
        'SELECT * FROM vehicles WHERE id = ? LIMIT 1',
        [id]
      );
      return NextResponse.json({ vehicle: mapVehicleRow(updatedRows[0]) });
    }

    // Full vehicle update
    const nextPlate = String(body?.plateNumber ?? current.plateNumber).trim();
    const [dupRows] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM vehicles WHERE LOWER(plate_number) = LOWER(?) AND id <> ? LIMIT 1',
      [nextPlate, id]
    );
    if (dupRows.length > 0) {
      return NextResponse.json(
        { message: `Another vehicle already uses plate number "${nextPlate}".` },
        { status: 409 }
      );
    }

    const nextStatus = VALID_STATUSES.includes(body?.status)
      ? (body.status as VehicleStatus)
      : current.status;
    const nextStation = String(body?.stationId ?? current.stationId).trim();
    const nextDriver =
      String(body?.currentDriver ?? current.currentDriver).trim() || 'Unassigned';

    const updated: Vehicle = {
      id,
      plateNumber: nextPlate,
      chassisNumber: String(body?.chassisNumber ?? current.chassisNumber).trim(),
      make: String(body?.make ?? current.make).trim(),
      model: String(body?.model ?? current.model).trim(),
      yearOfManufacture: Number(body?.yearOfManufacture ?? current.yearOfManufacture),
      yearOfPurchase: Number(body?.yearOfPurchase ?? current.yearOfPurchase),
      designation: String(body?.designation ?? current.designation).trim(),
      status: nextStatus,
      roadWorthyExpiry: normalizeISODate(body?.roadWorthyExpiry, current.roadWorthyExpiry),
      stationId: nextStation,
      currentDriver: nextDriver,
      baseMileage: Math.max(0, Number(body?.baseMileage ?? current.baseMileage)),
      fuelCapacity: Math.max(10, Number(body?.fuelCapacity ?? current.fuelCapacity)),
      insuranceCompany: String(body?.insuranceCompany ?? current.insuranceCompany).trim(),
      insurancePolicyNumber: String(
        body?.insurancePolicyNumber ?? current.insurancePolicyNumber
      ).trim(),
      insuranceExpiryDate: normalizeISODate(
        body?.insuranceExpiryDate,
        current.insuranceExpiryDate
      ),
      lastServiceDate: normalizeISODate(body?.lastServiceDate, current.lastServiceDate),
      lastServiceMileage: Math.max(
        0,
        Number(body?.lastServiceMileage ?? current.lastServiceMileage)
      ),
    };

    await pool.query(
      `UPDATE vehicles SET
         plate_number = ?, chassis_number = ?, make = ?, model = ?,
         year_of_manufacture = ?, year_of_purchase = ?, designation = ?, status = ?,
         road_worthy_expiry = ?, station_id = ?, current_driver = ?, base_mileage = ?,
         fuel_capacity = ?, insurance_company = ?, insurance_policy_number = ?,
         insurance_expiry_date = ?, last_service_date = ?, last_service_mileage = ?
       WHERE id = ?`,
      [
        updated.plateNumber,
        updated.chassisNumber,
        updated.make,
        updated.model,
        updated.yearOfManufacture,
        updated.yearOfPurchase,
        updated.designation,
        updated.status,
        updated.roadWorthyExpiry,
        updated.stationId,
        updated.currentDriver,
        updated.baseMileage,
        updated.fuelCapacity,
        updated.insuranceCompany,
        updated.insurancePolicyNumber,
        updated.insuranceExpiryDate,
        updated.lastServiceDate,
        updated.lastServiceMileage,
        id,
      ]
    );

    if (current.currentDriver !== updated.currentDriver || current.stationId !== updated.stationId) {
      await pool.query(
        `INSERT INTO assignment_logs (id, vehicle_id, date, driver_name, station_id, notes)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          id,
          today,
          updated.currentDriver,
          updated.stationId,
          `Profile updated. Changed operator from "${current.currentDriver}" to "${updated.currentDriver}".`,
        ]
      );
    }

    await logFleetAudit(
      auth.user,
      'UPDATE_VEHICLE',
      'vehicle',
      id,
      `Updated vehicle ${updated.plateNumber} (${updated.status}).`
    );

    return NextResponse.json({ vehicle: updated });
  } catch (err) {
    console.error('PUT /api/vehicles/[id] error:', err);
    return NextResponse.json({ message: 'Failed to update vehicle.' }, { status: 500 });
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
      'SELECT plate_number FROM vehicles WHERE id = ? LIMIT 1',
      [id]
    );
    if (rows.length === 0) {
      return NextResponse.json({ message: 'Vehicle not found.' }, { status: 404 });
    }
    const plate = String(rows[0].plate_number);

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query('DELETE FROM trip_logs WHERE vehicle_id = ?', [id]);
      await conn.query('DELETE FROM fuel_logs WHERE vehicle_id = ?', [id]);
      await conn.query('DELETE FROM maintenance_logs WHERE vehicle_id = ?', [id]);
      await conn.query('DELETE FROM assignment_logs WHERE vehicle_id = ?', [id]);
      await conn.query('DELETE FROM vehicles WHERE id = ?', [id]);
      await conn.commit();
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }

    await logFleetAudit(
      auth.user,
      'DELETE_VEHICLE',
      'vehicle',
      id,
      `Retired vehicle ${plate} and cleaned associated logs.`
    );

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error('DELETE /api/vehicles/[id] error:', err);
    return NextResponse.json({ message: 'Failed to delete vehicle.' }, { status: 500 });
  }
}
