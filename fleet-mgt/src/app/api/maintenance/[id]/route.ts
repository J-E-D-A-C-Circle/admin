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
  const out: string[] = [];
  for (const p of arr) {
    const key = p.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(p);
    }
  }
  return out;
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

    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT * FROM maintenance_logs WHERE id = ? LIMIT 1',
      [id]
    );
    if (rows.length === 0) {
      return NextResponse.json({ message: 'Maintenance record not found.' }, { status: 404 });
    }
    const cur = rows[0];

    const isResolve = body?.action === 'resolve';
    const nextStatus: MaintenanceStatus = isResolve
      ? 'Completed'
      : VALID_MAINT_STATUSES.includes(body?.status)
      ? (body.status as MaintenanceStatus)
      : ((cur.status as MaintenanceStatus) || 'Pending');

    const odoInput = body?.odometerReading;
    const odometerReading =
      odoInput !== undefined
        ? odoInput !== null && odoInput !== '' && Number(odoInput) > 0
          ? Math.round(Number(odoInput))
          : undefined
        : cur.odometer_reading !== null && cur.odometer_reading !== undefined
        ? Number(cur.odometer_reading)
        : undefined;

    const updated: MaintenanceLog = {
      id,
      vehicleId: String(body?.vehicleId ?? cur.vehicle_id),
      serviceDate: isResolve
        ? normalizeISODate(body?.serviceDate, todayISO())
        : normalizeISODate(body?.serviceDate, normalizeISODate(cur.service_date)),
      serviceType: String(body?.serviceType ?? cur.service_type).trim(),
      cost: Math.max(0, Number(body?.cost ?? cur.cost) || 0),
      notes: String(body?.notes ?? cur.notes ?? '').trim(),
      status: nextStatus,
      partsReplaced:
        body?.partsReplaced !== undefined
          ? dedupeParts(body.partsReplaced)
          : mapPartsString(cur.parts_replaced),
      otherWorkDone:
        body?.otherWorkDone !== undefined
          ? String(body.otherWorkDone || '').trim() || undefined
          : cur.other_work_done
          ? String(cur.other_work_done)
          : undefined,
      odometerReading,
      vendorName:
        body?.vendorName !== undefined
          ? String(body.vendorName || '').trim() || undefined
          : cur.vendor_name
          ? String(cur.vendor_name)
          : undefined,
      invoiceRef:
        body?.invoiceRef !== undefined
          ? String(body.invoiceRef || '').trim() || undefined
          : cur.invoice_ref
          ? String(cur.invoice_ref)
          : undefined,
    };

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        `UPDATE maintenance_logs SET
           vehicle_id = ?, service_date = ?, service_type = ?, cost = ?, notes = ?,
           status = ?, parts_replaced = ?, other_work_done = ?, odometer_reading = ?,
           vendor_name = ?, invoice_ref = ?
         WHERE id = ?`,
        [
          updated.vehicleId,
          updated.serviceDate,
          updated.serviceType,
          updated.cost,
          updated.notes,
          updated.status,
          updated.partsReplaced.join(', '),
          updated.otherWorkDone || null,
          updated.odometerReading ?? null,
          updated.vendorName || null,
          updated.invoiceRef || null,
          id,
        ]
      );

      if (updated.status === 'Completed') {
        if (updated.odometerReading && updated.odometerReading > 0) {
          await conn.query(
            `UPDATE vehicles
             SET last_service_date = ?,
                 last_service_mileage = ?,
                 status = CASE WHEN status IN ('Maintenance', 'Out of Service') THEN 'Active' ELSE status END
             WHERE id = ?`,
            [updated.serviceDate, updated.odometerReading, updated.vehicleId]
          );
        } else {
          await conn.query(
            `UPDATE vehicles
             SET last_service_date = ?,
                 status = CASE WHEN status IN ('Maintenance', 'Out of Service') THEN 'Active' ELSE status END
             WHERE id = ?`,
            [updated.serviceDate, updated.vehicleId]
          );
        }
      } else if (updated.status === 'In Progress') {
        await conn.query(
          "UPDATE vehicles SET status = 'Maintenance' WHERE id = ? AND status = 'Active'",
          [updated.vehicleId]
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
      isResolve ? 'RESOLVE_MAINTENANCE' : 'UPDATE_MAINTENANCE',
      'maintenance',
      id,
      `${isResolve ? 'Completed' : 'Updated'} maintenance "${updated.serviceType}" (${updated.cost} GHS, ${updated.status}).`
    );

    return NextResponse.json({ maintenanceLog: updated });
  } catch (err) {
    console.error('PUT /api/maintenance/[id] error:', err);
    return NextResponse.json({ message: 'Failed to update maintenance record.' }, { status: 500 });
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
      'SELECT service_type FROM maintenance_logs WHERE id = ? LIMIT 1',
      [id]
    );
    if (rows.length === 0) {
      return NextResponse.json({ message: 'Maintenance record not found.' }, { status: 404 });
    }

    await pool.query('DELETE FROM maintenance_logs WHERE id = ?', [id]);

    await logFleetAudit(
      auth.user,
      'DELETE_MAINTENANCE',
      'maintenance',
      id,
      `Deleted maintenance log "${rows[0].service_type}".`
    );

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error('DELETE /api/maintenance/[id] error:', err);
    return NextResponse.json({ message: 'Failed to delete maintenance record.' }, { status: 500 });
  }
}
