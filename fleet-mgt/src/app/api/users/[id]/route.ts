import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import { ensureFleetSchema } from '@/lib/ensureFleetSchema';
import { logFleetAudit, requireAuth } from '@/lib/auth';
import { canManageUsers, FLEET_ROLES } from '@/lib/rbac';

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, canManageUsers);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const { id } = await context.params;
    const numericId = Number(id);
    if (!Number.isFinite(numericId)) {
      return NextResponse.json({ message: 'Invalid user ID.' }, { status: 400 });
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT id, username, email, name, role FROM users WHERE id = ? LIMIT 1',
      [numericId]
    );
    if (rows.length === 0) {
      return NextResponse.json({ message: 'User not found.' }, { status: 404 });
    }
    const existing = rows[0];

    const body = await req.json().catch(() => ({}));
    const name = String(body?.name ?? existing.name).trim();
    const email = String(body?.email ?? existing.email).trim().toLowerCase();
    const role = String(body?.role ?? existing.role).trim();
    const newPassword = String(body?.password ?? '');

    if (!FLEET_ROLES.includes(role as (typeof FLEET_ROLES)[number])) {
      return NextResponse.json({ message: 'Invalid role selected.' }, { status: 400 });
    }

    // Prevent demoting the last Super Admin
    if (existing.role === 'Super Admin' && role !== 'Super Admin') {
      const [adminCountRows] = await pool.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'Super Admin'"
      );
      if (Number(adminCountRows[0]?.cnt ?? 0) <= 1) {
        return NextResponse.json(
          { message: 'Cannot demote the last remaining Super Admin.' },
          { status: 400 }
        );
      }
    }

    const [dup] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM users WHERE LOWER(email) = ? AND id <> ? LIMIT 1',
      [email, numericId]
    );
    if (dup.length > 0) {
      return NextResponse.json(
        { message: 'Email address is already assigned to another user.' },
        { status: 409 }
      );
    }

    if (newPassword) {
      if (newPassword.length < 6) {
        return NextResponse.json(
          { message: 'Password must be at least 6 characters.' },
          { status: 400 }
        );
      }
      const hash = await bcrypt.hash(newPassword, 10);
      await pool.query(
        'UPDATE users SET name = ?, email = ?, role = ?, password_hash = ? WHERE id = ?',
        [name, email, role, hash, numericId]
      );
    } else {
      await pool.query('UPDATE users SET name = ?, email = ?, role = ? WHERE id = ?', [
        name,
        email,
        role,
        numericId,
      ]);
    }

    await logFleetAudit(
      auth.user,
      'UPDATE_USER',
      'user',
      String(numericId),
      `Updated user "${existing.username}" (role: ${role}${newPassword ? ', password reset' : ''}).`
    );

    return NextResponse.json({
      user: {
        id: numericId,
        username: String(existing.username),
        email,
        name,
        role,
      },
    });
  } catch (err) {
    console.error('PUT /api/users/[id] error:', err);
    return NextResponse.json({ message: 'Failed to update user.' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, canManageUsers);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const { id } = await context.params;
    const numericId = Number(id);
    if (!Number.isFinite(numericId)) {
      return NextResponse.json({ message: 'Invalid user ID.' }, { status: 400 });
    }

    if (numericId === auth.user.id) {
      return NextResponse.json(
        { message: 'You cannot delete your own active account.' },
        { status: 400 }
      );
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT id, username, role FROM users WHERE id = ? LIMIT 1',
      [numericId]
    );
    if (rows.length === 0) {
      return NextResponse.json({ message: 'User not found.' }, { status: 404 });
    }

    if (rows[0].role === 'Super Admin') {
      const [adminCountRows] = await pool.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'Super Admin'"
      );
      if (Number(adminCountRows[0]?.cnt ?? 0) <= 1) {
        return NextResponse.json(
          { message: 'Cannot delete the last remaining Super Admin.' },
          { status: 400 }
        );
      }
    }

    await pool.query('DELETE FROM users WHERE id = ?', [numericId]);

    await logFleetAudit(
      auth.user,
      'DELETE_USER',
      'user',
      String(numericId),
      `Deleted user account "${rows[0].username}".`
    );

    return NextResponse.json({ ok: true, id: numericId });
  } catch (err) {
    console.error('DELETE /api/users/[id] error:', err);
    return NextResponse.json({ message: 'Failed to delete user.' }, { status: 500 });
  }
}
