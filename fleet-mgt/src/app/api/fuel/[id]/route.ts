import { NextRequest, NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import { ensureFleetSchema } from '@/lib/ensureFleetSchema';
import { logFleetAudit, requireAuth } from '@/lib/auth';
import { canOperateFleet } from '@/lib/rbac';
import { normalizeISODate } from '@/lib/dates';
import type { FuelLog } from '@/types/fleet';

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
      'SELECT * FROM fuel_logs WHERE id = ? LIMIT 1',
      [id]
    );
    if (rows.length === 0) {
      return NextResponse.json({ message: 'Fuel log not found.' }, { status: 404 });
    }
    const cur = rows[0];

    const updated: FuelLog = {
      id,
      vehicleId: String(body?.vehicleId ?? cur.vehicle_id),
      date: normalizeISODate(body?.date, normalizeISODate(cur.date)),
      liters: Math.round(Number(body?.liters ?? cur.liters) * 100) / 100,
      cost: Math.round(Number(body?.cost ?? cur.cost) * 100) / 100,
      odometerReading: Math.round(Number(body?.odometerReading ?? cur.odometer_reading)),
    };

    if (updated.liters <= 0 || updated.cost < 0 || updated.odometerReading <= 0) {
      return NextResponse.json(
        { message: 'Liters (> 0), cost (>= 0), and odometer (> 0) must be valid.' },
        { status: 400 }
      );
    }

    await pool.query(
      `UPDATE fuel_logs
       SET vehicle_id = ?, date = ?, liters = ?, cost = ?, odometer_reading = ?
       WHERE id = ?`,
      [
        updated.vehicleId,
        updated.date,
        updated.liters,
        updated.cost,
        updated.odometerReading,
        id,
      ]
    );

    await logFleetAudit(
      auth.user,
      'UPDATE_FUEL_LOG',
      'fuel',
      id,
      `Updated fuel log (${updated.liters}L, ${updated.cost} GHS, ${updated.odometerReading} km).`
    );

    return NextResponse.json({ fuelLog: updated });
  } catch (err) {
    console.error('PUT /api/fuel/[id] error:', err);
    return NextResponse.json({ message: 'Failed to update fuel log.' }, { status: 500 });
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
      'SELECT vehicle_id, liters, cost FROM fuel_logs WHERE id = ? LIMIT 1',
      [id]
    );
    if (rows.length === 0) {
      return NextResponse.json({ message: 'Fuel log not found.' }, { status: 404 });
    }

    await pool.query('DELETE FROM fuel_logs WHERE id = ?', [id]);

    await logFleetAudit(
      auth.user,
      'DELETE_FUEL_LOG',
      'fuel',
      id,
      `Deleted fuel log (${rows[0].liters}L, ${rows[0].cost} GHS) for vehicle ${rows[0].vehicle_id}.`
    );

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error('DELETE /api/fuel/[id] error:', err);
    return NextResponse.json({ message: 'Failed to delete fuel log.' }, { status: 500 });
  }
}
