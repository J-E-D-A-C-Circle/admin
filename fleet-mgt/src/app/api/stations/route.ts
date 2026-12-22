import { NextRequest, NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import { ensureFleetSchema } from '@/lib/ensureFleetSchema';
import { logFleetAudit, requireAuth } from '@/lib/auth';
import { canManageSettings } from '@/lib/rbac';
import type { Station } from '@/types/fleet';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT id, name, location, code FROM stations ORDER BY name ASC'
    );
    const stations: Station[] = rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      location: String(r.location),
      code: String(r.code),
    }));
    return NextResponse.json({ stations });
  } catch (err) {
    console.error('GET /api/stations error:', err);
    return NextResponse.json({ message: 'Failed to load stations.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, canManageSettings);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const body = await req.json().catch(() => ({}));
    const name = String(body?.name ?? '').trim();
    const location = String(body?.location ?? '').trim();
    const code = String(body?.code ?? '').trim().toUpperCase();

    if (!name || !location || !code) {
      return NextResponse.json(
        { message: 'Station name, location, and code are required.' },
        { status: 400 }
      );
    }

    const baseId =
      String(body?.id || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-') ||
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') ||
      `st-${Date.now()}`;

    const [dupRows] = await pool.query<RowDataPacket[]>(
      'SELECT id, code FROM stations WHERE id = ? OR LOWER(code) = LOWER(?) LIMIT 1',
      [baseId, code]
    );
    if (dupRows.length > 0) {
      return NextResponse.json(
        { message: `A station with ID "${baseId}" or code "${code}" already exists.` },
        { status: 409 }
      );
    }

    const station: Station = { id: baseId, name, location, code };
    await pool.query(
      'INSERT INTO stations (id, name, location, code) VALUES (?, ?, ?, ?)',
      [station.id, station.name, station.location, station.code]
    );

    await logFleetAudit(
      auth.user,
      'CREATE_STATION',
      'station',
      station.id,
      `Created station ${station.name} (${station.code}).`
    );

    return NextResponse.json({ station }, { status: 201 });
  } catch (err) {
    console.error('POST /api/stations error:', err);
    return NextResponse.json({ message: 'Failed to create station.' }, { status: 500 });
  }
}
