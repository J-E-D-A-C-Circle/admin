import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db } from '@/db';
import { users, roles, stations, regions } from '@/db/schema';
import { eq, or } from 'drizzle-orm';
import { generateToken } from '@/lib/auth-helper';
import { logAudit } from '@/lib/audit-helper';
import { normalizeEmsRole } from '@/lib/ems-constants';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const usernameOrEmail = String(body?.usernameOrEmail || body?.username || body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');

    if (!usernameOrEmail || !password) {
      return NextResponse.json(
        { success: false, message: 'Username or email and password are required.' },
        { status: 400 }
      );
    }

    const [dbUser] = await db
      .select({
        id: users.id,
        username: users.username,
        passwordHash: users.passwordHash,
        name: users.name,
        email: users.email,
        roleId: users.roleId,
        roleName: roles.name,
        regionId: users.regionId,
        regionName: regions.name,
        stationId: users.stationId,
        stationName: stations.name,
        deletedAt: users.deletedAt,
      })
      .from(users)
      .leftJoin(roles, eq(users.roleId, roles.id))
      .leftJoin(regions, eq(users.regionId, regions.id))
      .leftJoin(stations, eq(users.stationId, stations.id))
      .where(or(eq(users.username, usernameOrEmail), eq(users.email, usernameOrEmail)))
      .limit(1);

    if (!dbUser) {
      return NextResponse.json(
        { success: false, message: 'Invalid username/email or password.' },
        { status: 401 }
      );
    }

    if (dbUser.deletedAt) {
      return NextResponse.json(
        { success: false, message: 'Your account has been suspended. Please contact your administrator.' },
        { status: 403 }
      );
    }

    const valid = await bcrypt.compare(password, dbUser.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { success: false, message: 'Invalid username/email or password.' },
        { status: 401 }
      );
    }

    const normalizedRole = normalizeEmsRole(dbUser.roleName);
    const authenticatedUser = {
      id: dbUser.id,
      userId: dbUser.id,
      username: dbUser.username,
      name: dbUser.name,
      email: dbUser.email,
      role: normalizedRole,
      roleName: dbUser.roleName,
      regionId: dbUser.regionId,
      regionName: dbUser.regionName || null,
      stationId: dbUser.stationId,
      stationName: dbUser.stationName || null,
    };

    const token = generateToken({
      sub: authenticatedUser.userId,
      username: authenticatedUser.username,
      role: authenticatedUser.role,
      regionId: authenticatedUser.regionId,
      stationId: authenticatedUser.stationId,
    });

    await logAudit('User Login', authenticatedUser.userId, req, `EMS Portal (${authenticatedUser.username})`);

    const response = NextResponse.json({
      success: true,
      message: 'Authentication successful',
      token,
      user: authenticatedUser,
    });

    response.cookies.set('ems_token', token, {
      httpOnly: true,
      secure: process.env.COOKIE_SECURE === 'true',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24, // 24 hours
    });

    return response;
  } catch (err) {
    console.error('[EMS] Login error:', err);
    return NextResponse.json(
      { success: false, message: 'Authentication service temporarily unavailable. Please try again.' },
      { status: 500 }
    );
  }
}
