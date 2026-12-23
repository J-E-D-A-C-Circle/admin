import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/db';
import { users, roles, userPermissions } from '@/db/schema';
import { eq } from 'drizzle-orm';
import {
  verifyAuth,
  hasPermission,
  getUserEffectivePermissions,
  unauthorizedResponse,
  forbiddenResponse,
} from '@/lib/auth-helper';
import {
  ALL_PERMISSION_KEYS,
  getDefaultPermissionsForRole,
  type PermissionKey,
} from '@/lib/permissions';
import { logAudit } from '@/lib/audit-helper';
import { ensureSchema } from '@/lib/ensureSchema';

const updatePermissionsSchema = z.object({
  permissions: z.record(z.string(), z.boolean()).optional(),
  resetToDefaults: z.boolean().optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureSchema();
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();
    if (!(await hasPermission(caller, 'users.manage'))) {
      return forbiddenResponse('Only accounts with User & RBAC management permission can view account permissions');
    }

    const { id } = await context.params;
    const targetId = Number.parseInt(id, 10);
    if (!Number.isFinite(targetId) || targetId <= 0) {
      return NextResponse.json({ message: 'Invalid user ID' }, { status: 400 });
    }

    const [target] = await db
      .select({
        id: users.id,
        username: users.username,
        name: users.name,
        roleName: roles.name,
      })
      .from(users)
      .leftJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.id, targetId))
      .limit(1);

    if (!target) {
      return NextResponse.json({ message: 'User not found' }, { status: 404 });
    }

    const roleName = target.roleName || '';
    const defaults = getDefaultPermissionsForRole(roleName);
    const { effective, overrides } = await getUserEffectivePermissions(target.id, roleName);

    return NextResponse.json({
      userId: target.id,
      username: target.username,
      name: target.name,
      role: roleName,
      defaults,
      permissions: effective,
      overrides,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Fetch user permissions error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: message }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureSchema();
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();
    if (!(await hasPermission(caller, 'users.manage'))) {
      return forbiddenResponse('Only accounts with User & RBAC management permission can edit account permissions');
    }

    const { id } = await context.params;
    const targetId = Number.parseInt(id, 10);
    if (!Number.isFinite(targetId) || targetId <= 0) {
      return NextResponse.json({ message: 'Invalid user ID' }, { status: 400 });
    }

    const body = await req.json();
    const parsed = updatePermissionsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: 'Validation failed', errors: parsed.error.errors }, { status: 400 });
    }

    const [target] = await db
      .select({
        id: users.id,
        username: users.username,
        roleName: roles.name,
      })
      .from(users)
      .leftJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.id, targetId))
      .limit(1);

    if (!target) {
      return NextResponse.json({ message: 'User not found' }, { status: 404 });
    }

    const roleName = target.roleName || '';
    const defaults = getDefaultPermissionsForRole(roleName);

    if (parsed.data.resetToDefaults) {
      await db.delete(userPermissions).where(eq(userPermissions.userId, targetId));
      await logAudit('Reset User RBAC Permissions', caller.sub, req, `User: ${target.username}`);
      return NextResponse.json({
        success: true,
        defaults,
        permissions: defaults,
        overrides: {},
      });
    }

    const incoming = parsed.data.permissions || {};

    // Prevent locking yourself out of users.manage
    if (caller.sub === targetId && incoming['users.manage'] === false) {
      return NextResponse.json(
        { message: 'You cannot revoke your own User & RBAC management permission' },
        { status: 400 }
      );
    }

    // Store only keys that differ from the role's default so role changes remain clean
    const rowsToInsert: Array<{ userId: number; permissionKey: PermissionKey; allowed: boolean }> = [];
    for (const key of ALL_PERMISSION_KEYS) {
      if (typeof incoming[key] === 'boolean' && incoming[key] !== defaults[key]) {
        rowsToInsert.push({
          userId: targetId,
          permissionKey: key,
          allowed: incoming[key],
        });
      }
    }

    await db.transaction(async (tx) => {
      await tx.delete(userPermissions).where(eq(userPermissions.userId, targetId));
      if (rowsToInsert.length > 0) {
        await tx.insert(userPermissions).values(rowsToInsert);
      }
    });

    const { effective, overrides } = await getUserEffectivePermissions(targetId, roleName);
    await logAudit(
      'Updated User RBAC Permissions',
      caller.sub,
      req,
      `User: ${target.username} (${rowsToInsert.length} custom override${rowsToInsert.length === 1 ? '' : 's'})`
    );

    return NextResponse.json({
      success: true,
      defaults,
      permissions: effective,
      overrides,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Update user permissions error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: message }, { status: 500 });
  }
}
