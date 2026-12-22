import { NextRequest, NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import { ensureFleetSchema } from '@/lib/ensureFleetSchema';
import { logFleetAudit, requireAuth } from '@/lib/auth';
import { canManageSettings } from '@/lib/rbac';
import type { Station } from '@/types/fleet';

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, canManageSettings);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));

    const [existing] = await pool.query<RowDataPacket[]>(
      'SELECT id, name, location, code FROM stations WHERE id = ? LIMIT 1',
      [id]
    );
    if (existing.length === 0) {
      return NextResponse.json({ message: 'Station not found.' }, { status: 404 });
    }

    const name = String(body?.name ?? existing[0].name).trim();
    const location = String(body?.location ?? existing[0].location).trim();
    const code = String(body?.code ?? existing[0].code).trim().toUpperCase();

    const [dupCode] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM stations WHERE LOWER(code) = LOWER(?) AND id <> ? LIMIT 1',
      [code, id]
    );
    if (dupCode.length > 0) {
      return NextResponse.json(
        { message: `Another station already uses depot code "${code}".` },
        { status: 409 }
      );
    }

    const station: Station = { id, name, location, code };
    await pool.query(
      'UPDATE stations SET name = ?, location = ?, code = ? WHERE id = ?',
      [station.name, station.location, station.code, id]
    );

    await logFleetAudit(
      auth.user,
      'UPDATE_STATION',
      'station',
      id,
      `Updated station ${station.name} (${station.code}).`
    );

    return NextResponse.json({ station });
  } catch (err) {
    console.error('PUT /api/stations/[id] error:', err);
    return NextResponse.json({ message: 'Failed to update station.' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, canManageSettings);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const { id } = await context.params;

    const [existing] = await pool.query<RowDataPacket[]>(
      'SELECT name FROM stations WHERE id = ? LIMIT 1',
      [id]
    );
    if (existing.length === 0) {
      return NextResponse.json({ message: 'Station not found.' }, { status: 404 });
    }

    const [[vRows], [dRows], [aRows]] = await Promise.all([
      pool.query<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM vehicles WHERE station_id = ?', [id]),
      pool.query<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM drivers WHERE station_id = ?', [id]),
      pool.query<RowDataPacket[]>(
        'SELECT COUNT(*) AS cnt FROM assignment_logs WHERE station_id = ?',
        [id]
      ),
    ]);

    const vCount = Number(vRows[0]?.cnt ?? 0);
    const dCount = Number(dRows[0]?.cnt ?? 0);
    const aCount = Number(aRows[0]?.cnt ?? 0);

    if (vCount > 0 || dCount > 0 || aCount > 0) {
      const reasons: string[] = [];
      if (vCount > 0) reasons.push(`${vCount} vehicle(s)`);
      if (dCount > 0) reasons.push(`${dCount} driver(s)`);
      if (aCount > 0) reasons.push(`${aCount} assignment log(s)`);
      return NextResponse.json(
        {
          message: `Cannot delete station "${existing[0].name}" because it is referenced by ${reasons.join(', ')}. Reassign them first.`,
        },
        { status: 409 }
      );
    }

    await pool.query('DELETE FROM stations WHERE id = ?', [id]);

    await logFleetAudit(
      auth.user,
      'DELETE_STATION',
      'station',
      id,
      `Retired station ${existing[0].name}.`
    );

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error('DELETE /api/stations/[id] error:', err);
    return NextResponse.json({ message: 'Failed to delete station.' }, { status: 500 });
  }
}
