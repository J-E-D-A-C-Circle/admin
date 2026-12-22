import { NextRequest, NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import { ensureFleetSchema } from '@/lib/ensureFleetSchema';
import { logFleetAudit, requireAuth } from '@/lib/auth';
import { canOperateFleet } from '@/lib/rbac';
import { normalizeISODate, todayISO } from '@/lib/dates';
import type { FuelLog } from '@/types/fleet';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT id, vehicle_id, date, liters, cost, odometer_reading FROM fuel_logs ORDER BY date DESC, odometer_reading DESC'
    );
    const fuelLogs: FuelLog[] = rows.map((r) => ({
      id: String(r.id),
      vehicleId: String(r.vehicle_id),
      date: normalizeISODate(r.date),
      liters: Number(r.liters),
      cost: Number(r.cost),
      odometerReading: Number(r.odometer_reading),
    }));
    return NextResponse.json({ fuelLogs });
  } catch (err) {
    console.error('GET /api/fuel error:', err);
    return NextResponse.json({ message: 'Failed to load fuel logs.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, canOperateFleet);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const body = await req.json().catch(() => ({}));
    const today = todayISO();

    // Travel simulation action
    if (body?.action === 'simulate') {
      const [vRows] = await pool.query<RowDataPacket[]>(
        "SELECT id, base_mileage FROM vehicles WHERE status IN ('Active', 'In Service')"
      );
      if (vRows.length === 0) {
        return NextResponse.json(
          { message: 'No active or in-service vehicles available for simulation.' },
          { status: 400 }
        );
      }

      const [settingsRows] = await pool.query<RowDataPacket[]>(
        'SELECT fuel_price_per_liter FROM system_settings WHERE id = 1 LIMIT 1'
      );
      const pricePerLiter = Number(settingsRows[0]?.fuel_price_per_liter ?? 15);

      const shuffled = [...vRows].sort(() => 0.5 - Math.random());
      const targets = shuffled.slice(0, Math.min(2, shuffled.length));
      const created: FuelLog[] = [];

      for (const v of targets) {
        const vId = String(v.id);
        const [fRows] = await pool.query<RowDataPacket[]>(
          'SELECT MAX(odometer_reading) AS max_odo FROM fuel_logs WHERE vehicle_id = ?',
          [vId]
        );
        const [tRows] = await pool.query<RowDataPacket[]>(
          'SELECT MAX(end_odometer) AS max_trip_odo FROM trip_logs WHERE vehicle_id = ?',
          [vId]
        );
        const currentOdo = Math.max(
          Number(v.base_mileage) || 0,
          Number(fRows[0]?.max_odo ?? 0),
          Number(tRows[0]?.max_trip_odo ?? 0)
        );
        const distance = Math.floor(Math.random() * 120) + 60;
        const newOdo = currentOdo + distance;
        const liters = Math.round(distance * 0.1 * 10) / 10;
        const cost = Math.round(liters * pricePerLiter * 100) / 100;

        const simLog: FuelLog = {
          id: `f-sim-${Date.now()}-${vId}-${Math.random().toString(36).slice(2, 5)}`,
          vehicleId: vId,
          date: today,
          liters,
          cost,
          odometerReading: newOdo,
        };
        await pool.query(
          `INSERT INTO fuel_logs (id, vehicle_id, date, liters, cost, odometer_reading)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [simLog.id, simLog.vehicleId, simLog.date, simLog.liters, simLog.cost, simLog.odometerReading]
        );
        created.push(simLog);
      }

      await logFleetAudit(
        auth.user,
        'SIMULATE_TRAVEL',
        'fuel',
        'simulation',
        `Simulated ${created.length} fleet travel fuel dispatch(es).`
      );

      return NextResponse.json({ fuelLogs: created }, { status: 201 });
    }

    const vehicleId = String(body?.vehicleId ?? '').trim();
    const date = normalizeISODate(body?.date, today);
    const liters = Number(body?.liters);
    const cost = Number(body?.cost);
    const odometerReading = Math.round(Number(body?.odometerReading));

    if (!vehicleId || !date || !Number.isFinite(liters) || liters <= 0) {
      return NextResponse.json(
        { message: 'Vehicle, valid date, and liters (> 0) are required.' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(cost) || cost < 0) {
      return NextResponse.json({ message: 'Valid fuel cost (>= 0) is required.' }, { status: 400 });
    }
    if (!Number.isFinite(odometerReading) || odometerReading <= 0) {
      return NextResponse.json(
        { message: 'Valid odometer reading (> 0) is required.' },
        { status: 400 }
      );
    }

    const [vRows] = await pool.query<RowDataPacket[]>(
      'SELECT id, base_mileage, fuel_capacity FROM vehicles WHERE id = ? LIMIT 1',
      [vehicleId]
    );
    if (vRows.length === 0) {
      return NextResponse.json({ message: 'Vehicle not found.' }, { status: 404 });
    }
    const baseMileage = Number(vRows[0].base_mileage);
    if (odometerReading < baseMileage) {
      return NextResponse.json(
        {
          message: `Odometer reading (${odometerReading.toLocaleString()} km) cannot be below vehicle base registry mileage (${baseMileage.toLocaleString()} km).`,
        },
        { status: 400 }
      );
    }

    // Allow backdated entries while enforcing chronological odometer consistency
    const [prevRows] = await pool.query<RowDataPacket[]>(
      `SELECT odometer_reading, date FROM fuel_logs
       WHERE vehicle_id = ? AND date < ?
       ORDER BY date DESC, odometer_reading DESC LIMIT 1`,
      [vehicleId, date]
    );
    if (prevRows.length > 0 && odometerReading < Number(prevRows[0].odometer_reading)) {
      return NextResponse.json(
        {
          message: `Odometer (${odometerReading.toLocaleString()} km) cannot be lower than earlier fill-up on ${normalizeISODate(prevRows[0].date)} (${Number(prevRows[0].odometer_reading).toLocaleString()} km).`,
        },
        { status: 400 }
      );
    }

    const [nextRows] = await pool.query<RowDataPacket[]>(
      `SELECT odometer_reading, date FROM fuel_logs
       WHERE vehicle_id = ? AND date > ?
       ORDER BY date ASC, odometer_reading ASC LIMIT 1`,
      [vehicleId, date]
    );
    if (nextRows.length > 0 && odometerReading > Number(nextRows[0].odometer_reading)) {
      return NextResponse.json(
        {
          message: `Backdated odometer (${odometerReading.toLocaleString()} km) cannot exceed later fill-up on ${normalizeISODate(nextRows[0].date)} (${Number(nextRows[0].odometer_reading).toLocaleString()} km).`,
        },
        { status: 400 }
      );
    }

    const fuelLog: FuelLog = {
      id: body?.id ? String(body.id) : `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      vehicleId,
      date,
      liters: Math.round(liters * 100) / 100,
      cost: Math.round(cost * 100) / 100,
      odometerReading,
    };

    await pool.query(
      `INSERT INTO fuel_logs (id, vehicle_id, date, liters, cost, odometer_reading)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [fuelLog.id, fuelLog.vehicleId, fuelLog.date, fuelLog.liters, fuelLog.cost, fuelLog.odometerReading]
    );

    await logFleetAudit(
      auth.user,
      'CREATE_FUEL_LOG',
      'fuel',
      fuelLog.id,
      `Logged ${fuelLog.liters}L (${fuelLog.cost} GHS) at ${fuelLog.odometerReading} km for vehicle ${vehicleId}.`
    );

    return NextResponse.json({ fuelLog }, { status: 201 });
  } catch (err) {
    console.error('POST /api/fuel error:', err);
    return NextResponse.json({ message: 'Failed to log fuel dispatch.' }, { status: 500 });
  }
}
