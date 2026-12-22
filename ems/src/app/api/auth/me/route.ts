import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth, unauthorizedResponse } from '@/lib/auth-helper';
import { db } from '@/db';
import * as s from '@/db/schema';
import { eq } from 'drizzle-orm';
import { normalizeEmsRole } from '@/lib/ems-constants';

export async function GET(req: NextRequest) {
  try {
    const auth = verifyAuth(req);
    if (!auth) return unauthorizedResponse();

    const [u] = await db
      .select({
        id: s.users.id,
        username: s.users.username,
        name: s.users.name,
        email: s.users.email,
        roleName: s.roles.name,
        regionId: s.users.regionId,
        regionName: s.regions.name,
        stationId: s.users.stationId,
        stationName: s.stations.name,
        deletedAt: s.users.deletedAt,
      })
      .from(s.users)
      .leftJoin(s.roles, eq(s.users.roleId, s.roles.id))
      .leftJoin(s.regions, eq(s.users.regionId, s.regions.id))
      .leftJoin(s.stations, eq(s.users.stationId, s.stations.id))
      .where(eq(s.users.id, auth.sub))
      .limit(1);

    if (!u || u.deletedAt !== null) {
      const res = NextResponse.json(
        { success: false, message: 'Session is invalid or account has been suspended.' },
        { status: 401 }
      );
      res.cookies.set('ems_token', '', { httpOnly: true, path: '/', maxAge: 0 });
      return res;
    }

    const normalizedRole = normalizeEmsRole(u.roleName);

    return NextResponse.json({
      success: true,
      user: {
        id: u.id,
        userId: u.id,
        username: u.username,
        name: u.name,
        email: u.email,
        role: normalizedRole,
        roleName: u.roleName,
        regionId: u.regionId,
        regionName: u.regionName || null,
        stationId: u.stationId,
        stationName: u.stationName || null,
      },
    });
  } catch (err) {
    console.error('[EMS] /api/auth/me error:', err);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
