import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import { ensureFleetSchema } from '@/lib/ensureFleetSchema';
import { logFleetAudit, requireAuth } from '@/lib/auth';
import { canManageUsers, FLEET_ROLES } from '@/lib/rbac';
import type { AuthUser } from '@/types/fleet';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, canManageUsers);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT id, username, email, name, role, created_at FROM users ORDER BY id ASC'
    );
    const users: AuthUser[] = rows.map((r) => ({
      id: Number(r.id),
      username: String(r.username),
      email: String(r.email),
      name: String(r.name),
      role: String(r.role),
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    }));
    return NextResponse.json({ users });
  } catch (err) {
    console.error('GET /api/users error:', err);
    return NextResponse.json({ message: 'Failed to load users.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, canManageUsers);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const body = await req.json().catch(() => ({}));
    const username = String(body?.username ?? '').trim().toLowerCase();
    const email = String(body?.email ?? '').trim().toLowerCase();
    const name = String(body?.name ?? '').trim();
    const password = String(body?.password ?? '');
    const role = String(body?.role ?? 'Transport Officer').trim();

    if (!username || !email || !name || !password) {
      return NextResponse.json(
        { message: 'Username, email, full name, and password are required.' },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { message: 'Password must be at least 6 characters.' },
        { status: 400 }
      );
    }
    if (!FLEET_ROLES.includes(role as (typeof FLEET_ROLES)[number])) {
      return NextResponse.json({ message: 'Invalid role selected.' }, { status: 400 });
    }

    const [dup] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM users WHERE LOWER(username) = ? OR LOWER(email) = ? LIMIT 1',
      [username, email]
    );
    if (dup.length > 0) {
      return NextResponse.json(
        { message: 'Username or email is already in use.' },
        { status: 409 }
      );
    }

    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.query<ResultSetHeader>(
      'INSERT INTO users (username, email, password_hash, name, role) VALUES (?, ?, ?, ?, ?)',
      [username, email, hash, name, role]
    );

    const newUser: AuthUser = {
      id: result.insertId,
      username,
      email,
      name,
      role,
      createdAt: new Date().toISOString(),
    };

    await logFleetAudit(
      auth.user,
      'CREATE_USER',
      'user',
      String(newUser.id),
      `Created user account "${username}" with role "${role}".`
    );

    return NextResponse.json({ user: newUser }, { status: 201 });
  } catch (err) {
    console.error('POST /api/users error:', err);
    return NextResponse.json({ message: 'Failed to create user.' }, { status: 500 });
  }
}
