import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db } from '@/db';
import * as s from '@/db/schema';
import { and, eq, desc, isNull, ne } from 'drizzle-orm';
import { verifyAuth, unauthorizedResponse, forbiddenResponse } from '@/lib/auth-helper';
import { emsPerms, EMS_ROLES, normalizeEmsRole } from '@/lib/ems-constants';
import { logAudit } from '@/lib/audit-helper';
import { isDuplicateError, isDuplicateOn } from '@/lib/ems-server';

const OFFICE_SCOPED_DB_ROLES = new Set(['EMS_Admin_Officer', 'EMS_Manager']);
const USERNAME_RE = /^[a-z0-9._-]{3,50}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(req: NextRequest) {
  try {
    const caller = verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    const perms = emsPerms(caller.role);
    if (!perms.canManageUsers) {
      return forbiddenResponse('Only the EMS Director, IT Admin, or Super Admin can view and manage user accounts.');
    }

    const isSuperAdmin = normalizeEmsRole(caller.role) === EMS_ROLES.SUPER;

    const rows = await db
      .select({
        id: s.users.id,
        username: s.users.username,
        email: s.users.email,
        name: s.users.name,
        roleId: s.users.roleId,
        roleName: s.roles.name,
        regionId: s.users.regionId,
        regionName: s.regions.name,
        stationId: s.users.stationId,
        stationName: s.stations.name,
        createdAt: s.users.createdAt,
        deletedAt: s.users.deletedAt,
      })
      .from(s.users)
      .leftJoin(s.roles, eq(s.users.roleId, s.roles.id))
      .leftJoin(s.regions, eq(s.users.regionId, s.regions.id))
      .leftJoin(s.stations, eq(s.users.stationId, s.stations.id))
      .orderBy(desc(s.users.id));

    const usersList = rows.map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      name: u.name,
      roleId: u.roleId,
      roleName: u.roleName,
      regionId: u.regionId,
      regionName: u.regionName || 'All Regions',
      stationId: u.stationId,
      stationName: u.stationName || 'All Stations / HQ',
      status: u.deletedAt ? 'SUSPENDED' : 'ACTIVE',
      createdAt: u.createdAt,
    }));

    const roleConds = [ne(s.roles.name, 'EMS_IT_Admin')];
    if (!isSuperAdmin) {
      roleConds.push(ne(s.roles.name, 'Super_Admin'));
    }

    const rolesList = await db
      .select({
        id: s.roles.id,
        name: s.roles.name,
        description: s.roles.description,
      })
      .from(s.roles)
      .where(and(...roleConds))
      .orderBy(s.roles.id);

    const stationsList = await db
      .select({
        id: s.stations.id,
        name: s.stations.name,
        code: s.stations.code,
        regionId: s.stations.regionId,
      })
      .from(s.stations)
      .where(isNull(s.stations.deletedAt))
      .orderBy(s.stations.name);

    const regionsList = await db
      .select({
        id: s.regions.id,
        name: s.regions.name,
        code: s.regions.code,
      })
      .from(s.regions)
      .orderBy(s.regions.name);

    return NextResponse.json({
      success: true,
      users: usersList,
      roles: rolesList,
      stations: stationsList,
      regions: regionsList,
      callerId: caller.sub,
      isSuperAdmin,
    });
  } catch (err) {
    console.error('[EMS] Admin Users GET Error:', err);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    const perms = emsPerms(caller.role);
    if (!perms.canManageUsers) {
      return forbiddenResponse('Only the EMS Director, IT Admin, or Super Admin can create user accounts.');
    }

    const body = await req.json().catch(() => ({}));
    const rawName = String(body?.name ?? '').trim();
    const cleanUsername = String(body?.username ?? '').trim().toLowerCase();
    const cleanEmail = String(body?.email ?? '').trim().toLowerCase();
    const rawPassword = String(body?.password ?? '');
    const parsedRoleId = Number(body?.roleId);
    let parsedStationId = body?.stationId !== null && body?.stationId !== undefined && body?.stationId !== ''
      ? Number(body.stationId)
      : null;
    let parsedRegionId = body?.regionId !== null && body?.regionId !== undefined && body?.regionId !== ''
      ? Number(body.regionId)
      : null;

    if (!rawName || rawName.length < 2 || rawName.length > 150) {
      return NextResponse.json({ success: false, message: 'Full name must be between 2 and 150 characters.' }, { status: 400 });
    }
    if (!USERNAME_RE.test(cleanUsername)) {
      return NextResponse.json(
        { success: false, message: 'Username must be 3-50 characters and contain only letters, numbers, dots, underscores, or hyphens.' },
        { status: 400 }
      );
    }
    if (!EMAIL_RE.test(cleanEmail) || cleanEmail.length > 100) {
      return NextResponse.json({ success: false, message: 'Please provide a valid work email address.' }, { status: 400 });
    }
    if (rawPassword.length < 8) {
      return NextResponse.json({ success: false, message: 'Password must be at least 8 characters long.' }, { status: 400 });
    }
    if (!Number.isInteger(parsedRoleId) || parsedRoleId <= 0) {
      return NextResponse.json({ success: false, message: 'A valid system role is required.' }, { status: 400 });
    }

    // Validate role exists & enforce Super Admin guard
    const [targetRole] = await db
      .select({ id: s.roles.id, name: s.roles.name })
      .from(s.roles)
      .where(eq(s.roles.id, parsedRoleId))
      .limit(1);

    if (!targetRole) {
      return NextResponse.json({ success: false, message: 'Selected system role does not exist.' }, { status: 400 });
    }

    const isSuperAdmin = normalizeEmsRole(caller.role) === EMS_ROLES.SUPER;
    if (targetRole.name === 'Super_Admin' && !isSuperAdmin) {
      return forbiddenResponse('Only a Super Administrator can assign the Super Admin role.');
    }

    // Enforce station assignment for office-scoped roles
    if (OFFICE_SCOPED_DB_ROLES.has(targetRole.name)) {
      if (!parsedStationId || !Number.isInteger(parsedStationId)) {
        return NextResponse.json(
          { success: false, message: 'A Station / Office assignment is required for Admin Officers and Station Managers.' },
          { status: 400 }
        );
      }
    }

    if (parsedStationId !== null) {
      if (!Number.isInteger(parsedStationId) || parsedStationId <= 0) {
        return NextResponse.json({ success: false, message: 'Invalid station selection.' }, { status: 400 });
      }
      const [st] = await db
        .select({ id: s.stations.id, regionId: s.stations.regionId })
        .from(s.stations)
        .where(and(eq(s.stations.id, parsedStationId), isNull(s.stations.deletedAt)))
        .limit(1);
      if (!st) {
        return NextResponse.json({ success: false, message: 'Selected station does not exist or is inactive.' }, { status: 400 });
      }
      if (!parsedRegionId) parsedRegionId = st.regionId;
    }

    if (parsedRegionId !== null) {
      if (!Number.isInteger(parsedRegionId) || parsedRegionId <= 0) {
        return NextResponse.json({ success: false, message: 'Invalid region selection.' }, { status: 400 });
      }
      const [reg] = await db.select({ id: s.regions.id }).from(s.regions).where(eq(s.regions.id, parsedRegionId)).limit(1);
      if (!reg) {
        return NextResponse.json({ success: false, message: 'Selected region does not exist.' }, { status: 400 });
      }
    }

    const passwordHash = await bcrypt.hash(rawPassword, 10);

    try {
      const [inserted] = await db.insert(s.users).values({
        username: cleanUsername,
        email: cleanEmail,
        name: rawName,
        passwordHash,
        roleId: parsedRoleId,
        regionId: parsedRegionId,
        stationId: parsedStationId,
      });

      await logAudit('Create EMS User', caller.sub, req, `Created user ${cleanUsername} (${targetRole.name})`);

      return NextResponse.json(
        { success: true, message: 'User created successfully', id: inserted.insertId },
        { status: 201 }
      );
    } catch (err: any) {
      if (isDuplicateOn(err, 'username')) {
        return NextResponse.json(
          { success: false, message: `Username '${cleanUsername}' is already taken.` },
          { status: 409 }
        );
      }
      if (isDuplicateOn(err, 'email')) {
        return NextResponse.json(
          { success: false, message: `Email '${cleanEmail}' is already registered.` },
          { status: 409 }
        );
      }
      if (isDuplicateError(err)) {
        return NextResponse.json(
          { success: false, message: 'A user with this username or email already exists.' },
          { status: 409 }
        );
      }
      throw err;
    }
  } catch (err) {
    console.error('[EMS] Admin Users POST Error:', err);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
