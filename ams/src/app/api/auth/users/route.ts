import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { users, roles, regions, stations } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { verifyAuth, hasPermission, forbiddenResponse, unauthorizedResponse } from '@/lib/auth-helper';
import { ensureSchema } from '@/lib/ensureSchema';

export async function GET(req: NextRequest) {
  try {
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();
    if (!(await hasPermission(caller, 'users.manage'))) return forbiddenResponse('Permission denied: your account cannot view user accounts');
    await ensureSchema();

    const allUsers = await db
      .select({
        id: users.id,
        username: users.username,
        name: users.name,
        email: users.email,
        roleId: users.roleId,
        roleName: roles.name,
        regionId: users.regionId,
        regionName: regions.name,
        stationId: users.stationId,
        stationName: stations.name,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .leftJoin(roles, eq(users.roleId, roles.id))
      .leftJoin(regions, eq(users.regionId, regions.id))
      .leftJoin(stations, eq(users.stationId, stations.id))
      .orderBy(users.createdAt);

    return NextResponse.json(allUsers);
  } catch (err: any) {
    console.error('Fetch users error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}
