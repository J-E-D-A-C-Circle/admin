import { NextRequest, NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import { ensureFleetSchema } from '@/lib/ensureFleetSchema';
import { logFleetAudit, requireAuth } from '@/lib/auth';
import { canOperateFleet } from '@/lib/rbac';
import { addYearsISO, normalizeISODate, todayISO } from '@/lib/dates';
import type { Vehicle, VehicleStatus } from '@/types/fleet';

const VALID_STATUSES: VehicleStatus[] = [
  'Active',
  'In Service',
  'Maintenance',
  'Out of Service',
];

function sanitizeStatus(raw: unknown): VehicleStatus {
  const s = String(raw || '').trim();
  return (VALID_STATUSES.find((v) => v.toLowerCase() === s.toLowerCase()) ||
    'Active') as VehicleStatus;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, plate_number, chassis_number, make, model, year_of_manufacture, year_of_purchase,
              designation, status, road_worthy_expiry, station_id, current_driver, base_mileage,
              fuel_capacity, insurance_company, insurance_policy_number, insurance_expiry_date,
              last_service_date, last_service_mileage
       FROM vehicles ORDER BY plate_number ASC`
    );

    const vehicles: Vehicle[] = rows.map((r) => ({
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

    return NextResponse.json({ vehicles });
  } catch (err) {
    console.error('GET /api/vehicles error:', err);
    return NextResponse.json({ message: 'Failed to load vehicles.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, canOperateFleet);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const body = await req.json().catch(() => ({}));
    const today = todayISO();
    const nextYear = addYearsISO(today, 1);

    // Handle bulk import
    if (body?.action === 'bulk_import' && Array.isArray(body?.vehicles)) {
      const items = body.vehicles as Partial<Vehicle>[];
      if (items.length === 0) {
        return NextResponse.json({ message: 'No vehicle records provided.' }, { status: 400 });
      }

      const conn = await pool.getConnection();
      const inserted: Vehicle[] = [];
      const skipped: { plateNumber: string; reason: string }[] = [];

      try {
        await conn.beginTransaction();

        const [stationRows] = await conn.query<RowDataPacket[]>('SELECT id FROM stations');
        const validStationIds = new Set(stationRows.map((s) => String(s.id)));
        const fallbackStationId = stationRows[0]?.id ? String(stationRows[0].id) : 'accra';

        const [existingPlateRows] = await conn.query<RowDataPacket[]>(
          'SELECT LOWER(plate_number) AS plate FROM vehicles'
        );
        const existingPlates = new Set(existingPlateRows.map((p) => String(p.plate)));

        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          const plate = String(item.plateNumber || '').trim();
          const make = String(item.make || '').trim();
          const model = String(item.model || '').trim();

          if (!plate || !make || !model) {
            skipped.push({
              plateNumber: plate || `Row ${i + 1}`,
              reason: 'Missing plate number, make, or model',
            });
            continue;
          }
          if (existingPlates.has(plate.toLowerCase())) {
            skipped.push({ plateNumber: plate, reason: 'Duplicate plate number' });
            continue;
          }

          const stationId =
            item.stationId && validStationIds.has(String(item.stationId))
              ? String(item.stationId)
              : fallbackStationId;

          const baseMileage = Math.max(0, Number(item.baseMileage) || 0);
          const v: Vehicle = {
            id: item.id || `v-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            plateNumber: plate,
            chassisNumber:
              String(item.chassisNumber || '').trim() ||
              `CHS-${Date.now().toString().slice(-6)}-${i}`,
            make,
            model,
            yearOfManufacture: Number(item.yearOfManufacture) || new Date().getFullYear() - 1,
            yearOfPurchase: Number(item.yearOfPurchase) || new Date().getFullYear(),
            designation: String(item.designation || 'Operational / Patrol Unit').trim(),
            status: sanitizeStatus(item.status),
            roadWorthyExpiry: normalizeISODate(item.roadWorthyExpiry, nextYear),
            stationId,
            currentDriver: String(item.currentDriver || 'Unassigned').trim() || 'Unassigned',
            baseMileage,
            fuelCapacity: Math.max(10, Number(item.fuelCapacity) || 80),
            insuranceCompany:
              String(item.insuranceCompany || 'Enterprise Insurance Co. Ltd').trim(),
            insurancePolicyNumber:
              String(item.insurancePolicyNumber || `POL-IMP-${Date.now().toString().slice(-4)}-${i}`).trim(),
            insuranceExpiryDate: normalizeISODate(item.insuranceExpiryDate, nextYear),
            lastServiceDate: normalizeISODate(item.lastServiceDate, today),
            lastServiceMileage: Math.max(0, Number(item.lastServiceMileage ?? baseMileage) || baseMileage),
          };

          await conn.query(
            `INSERT INTO vehicles (
               id, plate_number, chassis_number, make, model, year_of_manufacture, year_of_purchase,
               designation, status, road_worthy_expiry, station_id, current_driver, base_mileage,
               fuel_capacity, insurance_company, insurance_policy_number, insurance_expiry_date,
               last_service_date, last_service_mileage
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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

          await conn.query(
            `INSERT INTO assignment_logs (id, vehicle_id, date, driver_name, station_id, notes)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              `a-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
              v.id,
              today,
              v.currentDriver,
              v.stationId,
              'Bulk CSV vehicle import into DVLA registry.',
            ]
          );

          existingPlates.add(plate.toLowerCase());
          inserted.push(v);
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
        'BULK_IMPORT_VEHICLES',
        'vehicle',
        'batch',
        `Imported ${inserted.length} vehicle(s) via CSV (${skipped.length} skipped).`
      );

      return NextResponse.json(
        {
          vehicles: inserted,
          importedCount: inserted.length,
          skippedCount: skipped.length,
          skipped,
        },
        { status: 201 }
      );
    }

    // Single vehicle creation
    const plateNumber = String(body?.plateNumber ?? '').trim();
    const make = String(body?.make ?? '').trim();
    const model = String(body?.model ?? '').trim();
    const stationId = String(body?.stationId ?? '').trim();

    if (!plateNumber || !make || !model || !stationId) {
      return NextResponse.json(
        { message: 'Plate number, make, model, and station are required.' },
        { status: 400 }
      );
    }

    const [dupRows] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM vehicles WHERE LOWER(plate_number) = LOWER(?) LIMIT 1',
      [plateNumber]
    );
    if (dupRows.length > 0) {
      return NextResponse.json(
        { message: `A vehicle with plate number "${plateNumber}" already exists.` },
        { status: 409 }
      );
    }

    const [stRows] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM stations WHERE id = ? LIMIT 1',
      [stationId]
    );
    if (stRows.length === 0) {
      return NextResponse.json({ message: 'Selected station does not exist.' }, { status: 400 });
    }

    const baseMileage = Math.max(0, Number(body?.baseMileage) || 0);
    const vehicle: Vehicle = {
      id: body?.id ? String(body.id) : `v-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      plateNumber,
      chassisNumber:
        String(body?.chassisNumber ?? '').trim() ||
        `CHS-${Math.random().toString(36).slice(2, 11).toUpperCase()}`,
      make,
      model,
      yearOfManufacture: Number(body?.yearOfManufacture) || new Date().getFullYear() - 1,
      yearOfPurchase: Number(body?.yearOfPurchase) || new Date().getFullYear(),
      designation: String(body?.designation ?? 'Operational / Patrol Unit').trim(),
      status: sanitizeStatus(body?.status),
      roadWorthyExpiry: normalizeISODate(body?.roadWorthyExpiry, nextYear),
      stationId,
      currentDriver: String(body?.currentDriver ?? 'Unassigned').trim() || 'Unassigned',
      baseMileage,
      fuelCapacity: Math.max(10, Number(body?.fuelCapacity) || 80),
      insuranceCompany: String(body?.insuranceCompany ?? 'Enterprise Insurance Co. Ltd').trim(),
      insurancePolicyNumber: String(body?.insurancePolicyNumber ?? 'POL-ENT-0001').trim(),
      insuranceExpiryDate: normalizeISODate(body?.insuranceExpiryDate, nextYear),
      lastServiceDate: normalizeISODate(body?.lastServiceDate, today),
      lastServiceMileage: Math.max(0, Number(body?.lastServiceMileage ?? baseMileage) || baseMileage),
    };

    const assignmentId = `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await pool.query(
      `INSERT INTO vehicles (
         id, plate_number, chassis_number, make, model, year_of_manufacture, year_of_purchase,
         designation, status, road_worthy_expiry, station_id, current_driver, base_mileage,
         fuel_capacity, insurance_company, insurance_policy_number, insurance_expiry_date,
         last_service_date, last_service_mileage
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        vehicle.id,
        vehicle.plateNumber,
        vehicle.chassisNumber,
        vehicle.make,
        vehicle.model,
        vehicle.yearOfManufacture,
        vehicle.yearOfPurchase,
        vehicle.designation,
        vehicle.status,
        vehicle.roadWorthyExpiry,
        vehicle.stationId,
        vehicle.currentDriver,
        vehicle.baseMileage,
        vehicle.fuelCapacity,
        vehicle.insuranceCompany,
        vehicle.insurancePolicyNumber,
        vehicle.insuranceExpiryDate,
        vehicle.lastServiceDate,
        vehicle.lastServiceMileage,
      ]
    );

    await pool.query(
      `INSERT INTO assignment_logs (id, vehicle_id, date, driver_name, station_id, notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        assignmentId,
        vehicle.id,
        today,
        vehicle.currentDriver,
        vehicle.stationId,
        'Initial vehicle registration in system.',
      ]
    );

    await logFleetAudit(
      auth.user,
      'CREATE_VEHICLE',
      'vehicle',
      vehicle.id,
      `Registered vehicle ${vehicle.plateNumber} (${vehicle.make} ${vehicle.model}).`
    );

    return NextResponse.json({ vehicle }, { status: 201 });
  } catch (err) {
    console.error('POST /api/vehicles error:', err);
    return NextResponse.json({ message: 'Failed to create vehicle.' }, { status: 500 });
  }
}
