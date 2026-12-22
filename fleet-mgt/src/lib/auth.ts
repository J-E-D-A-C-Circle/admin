import { NextRequest, NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import type { AuthUser } from '@/types/fleet';
import { ensureFleetSchema } from '@/lib/ensureFleetSchema';

export const JWT_SECRET =
  process.env.JWT_SECRET || 'super-secure-dvla-fleet-jwt-secret-key-2026';

export const FLEET_COOKIE_NAME = 'fleet_token';

interface JwtPayload {
  sub: number | string;
  username: string;
  role: string;
}

interface UserRow extends RowDataPacket {
  id: number;
  username: string;
  email: string;
  name: string;
  role: string;
  created_at?: Date | string;
}

export function signFleetToken(user: {
  id: number;
  username: string;
  role: string;
}): string {
  return jwt.sign(
    { sub: user.id, username: user.username, role: user.role },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
}

export function extractTokenFromRequest(req: NextRequest): string | null {
  const cookieToken = req.cookies.get(FLEET_COOKIE_NAME)?.value;
  if (cookieToken) return cookieToken;

  const authHeader = req.headers.get('authorization') || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  return null;
}

export async function getAuthUserFromRequest(
  req: NextRequest
): Promise<AuthUser | null> {
  const token = extractTokenFromRequest(req);
  if (!token) return null;

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    const userId = Number(decoded.sub);
    if (!Number.isFinite(userId)) return null;

    await ensureFleetSchema();
    const [rows] = await pool.query<UserRow[]>(
      'SELECT id, username, email, name, role, created_at FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
    const row = rows[0];
    if (!row) return null;

    return {
      id: row.id,
      username: row.username,
      email: row.email,
      name: row.name,
      role: row.role,
      createdAt: row.created_at ? String(row.created_at) : undefined,
    };
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: NextRequest,
  checkPermission?: (role: string) => boolean
): Promise<{ user: AuthUser; response?: never } | { user?: never; response: NextResponse }> {
  const user = await getAuthUserFromRequest(req);
  if (!user) {
    return {
      response: NextResponse.json(
        { message: 'Authentication required. Please sign in.' },
        { status: 401 }
      ),
    };
  }
  if (checkPermission && !checkPermission(user.role)) {
    return {
      response: NextResponse.json(
        { message: `Insufficient permissions for role "${user.role}".` },
        { status: 403 }
      ),
    };
  }
  return { user };
}

export function attachAuthCookie(res: NextResponse, token: string): void {
  res.cookies.set(FLEET_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: 60 * 60 * 24,
  });
}

export function clearAuthCookie(res: NextResponse): void {
  res.cookies.set(FLEET_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: 0,
  });
}

export async function logFleetAudit(
  actor: AuthUser,
  action: string,
  entityType: string,
  entityId: string,
  summary: string
): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO fleet_audit_logs (actor_username, actor_role, action, entity_type, entity_id, summary)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [actor.username, actor.role, action, entityType, entityId, summary]
    );
  } catch (err) {
    console.error('Audit log write skipped:', err);
  }
}
