import { NextRequest, NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import { ensureFleetSchema, mapPartsString } from '@/lib/ensureFleetSchema';
import { logFleetAudit, requireAuth } from '@/lib/auth';
import { canOperateFleet } from '@/lib/rbac';
import { normalizeISODate, todayISO } from '@/lib/dates';
import type { MaintenanceLog, MaintenanceStatus } from '@/types/fleet';

const VALID_MAINT_STATUSES: MaintenanceStatus[] = [
  'Scheduled',
  'Pending',
  'In Progress',
  'Completed',
];

function dedupeParts(parts: unknown): string[] {
  const arr = mapPartsString(parts);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const p of arr) {
    const key = p.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(p);
    }
  }
  return result;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, vehicle_id, service_date, service_type, cost, notes, status, parts_replaced,
              other_work_done, odometer_reading, vendor_name, invoice_ref
       FROM maintenance_logs ORDER BY service_date DESC, id DESC`
    );
    const maintenanceLogs: MaintenanceLog[] = rows.map((r) => ({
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
    return NextResponse.json({ maintenanceLogs });
  } catch (err) {
    console.error('GET /api/maintenance error:', err);
    return NextResponse.json({ message: 'Failed to load maintenance logs.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, canOperateFleet);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const body = await req.json().catch(() => ({}));
    const vehicleId = String(body?.vehicleId ?? '').trim();
    const serviceType = String(body?.serviceType ?? '').trim();

    if (!vehicleId || !serviceType) {
      return NextResponse.json(
        { message: 'Vehicle and service type are required.' },
        { status: 400 }
      );
    }

    const status: MaintenanceStatus = VALID_MAINT_STATUSES.includes(body?.status)
      ? (body.status as MaintenanceStatus)
      : 'Pending';

    const odoRaw = body?.odometerReading;
    const odometerReading =
      odoRaw !== undefined && odoRaw !== null && odoRaw !== '' && Number(odoRaw) > 0
        ? Math.round(Number(odoRaw))
        : undefined;

    const log: MaintenanceLog = {
      id: body?.id ? String(body.id) : `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      vehicleId,
      serviceDate: normalizeISODate(body?.serviceDate, todayISO()),
      serviceType,
      cost: Math.max(0, Number(body?.cost) || 0),
      notes: String(body?.notes ?? '').trim(),
      status,
      partsReplaced: dedupeParts(body?.partsReplaced),
      otherWorkDone: String(body?.otherWorkDone ?? '').trim() || undefined,
      odometerReading,
      vendorName: String(body?.vendorName ?? '').trim() || undefined,
      invoiceRef: String(body?.invoiceRef ?? '').trim() || undefined,
    };

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        `INSERT INTO maintenance_logs (
           id, vehicle_id, service_date, service_type, cost, notes, status, parts_replaced,
           other_work_done, odometer_reading, vendor_name, invoice_ref
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          log.id,
          log.vehicleId,
          log.serviceDate,
          log.serviceType,
          log.cost,
          log.notes,
          log.status,
          log.partsReplaced.join(', '),
          log.otherWorkDone || null,
          log.odometerReading ?? null,
          log.vendorName || null,
          log.invoiceRef || null,
        ]
      );

      if (log.status === 'Completed') {
        if (log.odometerReading && log.odometerReading > 0) {
          await conn.query(
            `UPDATE vehicles
             SET last_service_date = ?,
                 last_service_mileage = ?,
                 status = CASE WHEN status IN ('Maintenance', 'Out of Service') THEN 'Active' ELSE status END
             WHERE id = ?`,
            [log.serviceDate, log.odometerReading, log.vehicleId]
          );
        } else {
          await conn.query(
            `UPDATE vehicles
             SET last_service_date = ?,
                 status = CASE WHEN status IN ('Maintenance', 'Out of Service') THEN 'Active' ELSE status END
             WHERE id = ?`,
            [log.serviceDate, log.vehicleId]
          );
        }
      } else if (log.status === 'In Progress') {
        await conn.query(
          "UPDATE vehicles SET status = 'Maintenance' WHERE id = ? AND status = 'Active'",
          [log.vehicleId]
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
      'CREATE_MAINTENANCE',
      'maintenance',
      log.id,
      `Logged ${log.status} maintenance "${log.serviceType}" (${log.cost} GHS) for vehicle ${log.vehicleId}.`
    );

    return NextResponse.json({ maintenanceLog: log }, { status: 201 });
  } catch (err) {
    console.error('POST /api/maintenance error:', err);
    return NextResponse.json({ message: 'Failed to create maintenance log.' }, { status: 500 });
  }
}
