import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/db';
import * as s from '@/db/schema';
import { verifyAuth, unauthorizedResponse, forbiddenResponse } from '@/lib/auth-helper';
import { emsPerms, EMS_ROLES, normalizeEmsRole } from '@/lib/ems-constants';
import { logAudit } from '@/lib/audit-helper';
import { isDuplicateError, isDuplicateOn } from '@/lib/ems-server';

type Ctx = { params: Promise<{ id: string }> };

const OFFICE_SCOPED_DB_ROLES = new Set(['EMS_Admin_Officer', 'EMS_Manager']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function countActiveSuperAdmins(): Promise<number> {
  const [row] = await db
    .select({ cnt: sql<number>`COUNT(*)` })
    .from(s.users)
    .innerJoin(s.roles, eq(s.users.roleId, s.roles.id))
    .where(and(eq(s.roles.name, 'Super_Admin'), isNull(s.users.deletedAt)));
  return Number(row?.cnt ?? 0);
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const caller = verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    const perms = emsPerms(caller.role);
    if (!perms.canManageUsers) {
      return forbiddenResponse('Only authorized administrators can modify user accounts.');
    }

    const { id } = await params;
    const targetId = Number(id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return NextResponse.json({ success: false, message: 'Invalid user ID.' }, { status: 400 });
    }

    const [existing] = await db
      .select({
        id: s.users.id,
        username: s.users.username,
        name: s.users.name,
        email: s.users.email,
        roleId: s.users.roleId,
        roleName: s.roles.name,
        regionId: s.users.regionId,
        stationId: s.users.stationId,
        deletedAt: s.users.deletedAt,
      })
      .from(s.users)
      .leftJoin(s.roles, eq(s.users.roleId, s.roles.id))
      .where(eq(s.users.id, targetId))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ success: false, message: 'User account not found.' }, { status: 404 });
    }

    const isSuperAdmin = normalizeEmsRole(caller.role) === EMS_ROLES.SUPER;
    if (existing.roleName === 'Super_Admin' && !isSuperAdmin) {
      return forbiddenResponse('Only a Super Administrator can modify a Super Admin account.');
    }

    const body = await req.json().catch(() => ({}));
    const updates: Record<string, any> = {};
    const auditParts: string[] = [];

    // Full name
    if (body?.name !== undefined) {
      const cleanName = String(body.name).trim();
      if (cleanName.length < 2 || cleanName.length > 150) {
        return NextResponse.json({ success: false, message: 'Full name must be between 2 and 150 characters.' }, { status: 400 });
      }
      if (cleanName !== existing.name) {
        updates.name = cleanName;
        auditParts.push(`name="${cleanName}"`);
      }
    }

    // Email
    if (body?.email !== undefined) {
      const cleanEmail = String(body.email).trim().toLowerCase();
      if (!EMAIL_RE.test(cleanEmail) || cleanEmail.length > 100) {
        return NextResponse.json({ success: false, message: 'Please provide a valid work email address.' }, { status: 400 });
      }
      if (cleanEmail !== existing.email) {
        updates.email = cleanEmail;
        auditParts.push(`email="${cleanEmail}"`);
      }
    }

    // Role
    let effectiveRoleName = existing.roleName || '';
    if (body?.roleId !== undefined) {
      const newRoleId = Number(body.roleId);
      if (!Number.isInteger(newRoleId) || newRoleId <= 0) {
        return NextResponse.json({ success: false, message: 'Invalid role selection.' }, { status: 400 });
      }
      const [targetRole] = await db
        .select({ id: s.roles.id, name: s.roles.name })
        .from(s.roles)
        .where(eq(s.roles.id, newRoleId))
        .limit(1);
      if (!targetRole) {
        return NextResponse.json({ success: false, message: 'Selected role does not exist.' }, { status: 400 });
      }
      if (targetRole.name === 'Super_Admin' && !isSuperAdmin) {
        return forbiddenResponse('Only a Super Administrator can assign the Super Admin role.');
      }
      if (existing.roleName === 'Super_Admin' && targetRole.name !== 'Super_Admin' && existing.deletedAt === null) {
        const superCount = await countActiveSuperAdmins();
        if (superCount <= 1) {
          return NextResponse.json(
            { success: false, message: 'Cannot change the role of the last active Super Administrator.' },
            { status: 409 }
          );
        }
      }
      effectiveRoleName = targetRole.name;
      if (newRoleId !== existing.roleId) {
        updates.roleId = newRoleId;
        auditParts.push(`role=${targetRole.name}`);
      }
    }

    // Station & Region
    let effectiveStationId = existing.stationId;
    if (body?.stationId !== undefined) {
      const parsedStationId =
        body.stationId === null || body.stationId === '' ? null : Number(body.stationId);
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
        updates.stationId = st.id;
        effectiveStationId = st.id;
        if (body?.regionId === undefined) {
          updates.regionId = st.regionId;
        }
      } else {
        updates.stationId = null;
        effectiveStationId = null;
      }
      auditParts.push(`stationId=${effectiveStationId ?? 'HQ'}`);
    }

    if (body?.regionId !== undefined) {
      const parsedRegionId =
        body.regionId === null || body.regionId === '' ? null : Number(body.regionId);
      if (parsedRegionId !== null) {
        if (!Number.isInteger(parsedRegionId) || parsedRegionId <= 0) {
          return NextResponse.json({ success: false, message: 'Invalid region selection.' }, { status: 400 });
        }
        const [reg] = await db.select({ id: s.regions.id }).from(s.regions).where(eq(s.regions.id, parsedRegionId)).limit(1);
        if (!reg) {
          return NextResponse.json({ success: false, message: 'Selected region does not exist.' }, { status: 400 });
        }
      }
      updates.regionId = parsedRegionId;
    }

    // Office-scoped role must have a station
    if (OFFICE_SCOPED_DB_ROLES.has(effectiveRoleName) && !effectiveStationId) {
      return NextResponse.json(
        { success: false, message: 'A Station / Office assignment is required for Admin Officers and Station Managers.' },
        { status: 400 }
      );
    }

    // Suspend / Reactivate via deletedAt
    let auditAction = 'Update EMS User';
    if (typeof body?.suspended === 'boolean') {
      if (body.suspended) {
        if (existing.id === caller.sub) {
          return NextResponse.json({ success: false, message: 'You cannot suspend your own account.' }, { status: 400 });
        }
        if (existing.roleName === 'Super_Admin' && existing.deletedAt === null) {
          const superCount = await countActiveSuperAdmins();
          if (superCount <= 1) {
            return NextResponse.json(
              { success: false, message: 'Cannot suspend the last active Super Administrator.' },
              { status: 409 }
            );
          }
        }
        updates.deletedAt = new Date();
        auditAction = 'Suspend EMS User';
        auditParts.push('status=SUSPENDED');
      } else {
        updates.deletedAt = null;
        auditAction = 'Reactivate EMS User';
        auditParts.push('status=ACTIVE');
      }
    }

    // Password reset
    const newPassword = body?.newPassword ?? body?.password;
    if (newPassword !== undefined && newPassword !== '') {
      const pwdStr = String(newPassword);
      if (pwdStr.length < 8) {
        return NextResponse.json(
          { success: false, message: 'Reset password must be at least 8 characters long.' },
          { status: 400 }
        );
      }
      updates.passwordHash = await bcrypt.hash(pwdStr, 10);
      if (auditParts.length === 0) auditAction = 'Reset User Password';
      auditParts.push('password reset');
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ success: true, message: 'No changes to save.' });
    }

    try {
      await db.update(s.users).set(updates).where(eq(s.users.id, targetId));
    } catch (err: any) {
      if (isDuplicateOn(err, 'email')) {
        return NextResponse.json(
          { success: false, message: 'That email address is already registered to another account.' },
          { status: 409 }
        );
      }
      if (isDuplicateError(err)) {
        return NextResponse.json(
          { success: false, message: 'Duplicate account detail conflict.' },
          { status: 409 }
        );
      }
      throw err;
    }

    await logAudit(
      auditAction,
      caller.sub,
      req,
      `User @${existing.username} (#${targetId}): ${auditParts.join(', ')}`
    );

    return NextResponse.json({
      success: true,
      message:
        auditAction === 'Suspend EMS User'
          ? `Account @${existing.username} has been suspended.`
          : auditAction === 'Reactivate EMS User'
          ? `Account @${existing.username} has been reactivated.`
          : auditAction === 'Reset User Password'
          ? `Password for @${existing.username} has been reset.`
          : `Account @${existing.username} updated successfully.`,
    });
  } catch (err) {
    console.error('[EMS] Admin User PATCH Error:', err);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const caller = verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    const perms = emsPerms(caller.role);
    if (!perms.canManageUsers) {
      return forbiddenResponse('Only authorized administrators can deactivate user accounts.');
    }

    const { id } = await params;
    const targetId = Number(id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return NextResponse.json({ success: false, message: 'Invalid user ID.' }, { status: 400 });
    }

    if (targetId === caller.sub) {
      return NextResponse.json({ success: false, message: 'You cannot delete your own account.' }, { status: 400 });
    }

    const [existing] = await db
      .select({
        id: s.users.id,
        username: s.users.username,
        roleName: s.roles.name,
        deletedAt: s.users.deletedAt,
      })
      .from(s.users)
      .leftJoin(s.roles, eq(s.users.roleId, s.roles.id))
      .where(eq(s.users.id, targetId))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ success: false, message: 'User account not found.' }, { status: 404 });
    }

    const isSuperAdmin = normalizeEmsRole(caller.role) === EMS_ROLES.SUPER;
    if (existing.roleName === 'Super_Admin' && !isSuperAdmin) {
      return forbiddenResponse('Only a Super Administrator can delete a Super Admin account.');
    }

    if (existing.roleName === 'Super_Admin' && existing.deletedAt === null) {
      const superCount = await countActiveSuperAdmins();
      if (superCount <= 1) {
        return NextResponse.json(
          { success: false, message: 'Cannot delete the last active Super Administrator.' },
          { status: 409 }
        );
      }
    }

    await db.update(s.users).set({ deletedAt: new Date() }).where(eq(s.users.id, targetId));
    await logAudit('Delete EMS User', caller.sub, req, `Soft-deleted user @${existing.username} (#${targetId})`);

    return NextResponse.json({
      success: true,
      message: `Account @${existing.username} has been suspended.`,
    });
  } catch (err) {
    console.error('[EMS] Admin User DELETE Error:', err);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
