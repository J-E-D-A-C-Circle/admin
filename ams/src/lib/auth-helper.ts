import { NextRequest, NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { db } from '@/db';
import { users, roles, userPermissions } from '@/db/schema';
import { eq } from 'drizzle-orm';
import {
  resolveEffectivePermissions,
  type PermissionKey,
  type PermissionMap,
} from '@/lib/permissions';
import { ensureSchema } from '@/lib/ensureSchema';

const JWT_SECRET = process.env.JWT_SECRET || 'super-secure-dvla-dams-jwt-secret-key-2026';
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  console.warn('[SECURITY WARNING] JWT_SECRET environment variable is not set; using fallback secret.');
}

export interface JwtPayload {
  sub: number;
  username: string;
  role: string;
  regionId: number | null;
  stationId: number | null;
}

export const passwordPolicySchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

export async function verifyAuth(req: NextRequest): Promise<JwtPayload | null> {
  const authHeader = req.headers.get('Authorization');
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
  const cookieToken = req.cookies.get('dams_token')?.value || null;
  const token = bearerToken || cookieToken;
  if (!token) {
    return null;
  }

  let decoded: JwtPayload;
  try {
    decoded = jwt.verify(token, JWT_SECRET) as unknown as JwtPayload;
  } catch {
    return null;
  }

  if (!decoded || typeof decoded.sub !== 'number') {
    return null;
  }

  try {
    const [dbUser] = await db
      .select({
        id: users.id,
        username: users.username,
        isActive: users.isActive,
        regionId: users.regionId,
        stationId: users.stationId,
        roleName: roles.name,
      })
      .from(users)
      .leftJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.id, decoded.sub))
      .limit(1);

    if (!dbUser || dbUser.isActive === false) {
      return null;
    }

    return {
      sub: dbUser.id,
      username: dbUser.username,
      role: dbUser.roleName || decoded.role,
      regionId: dbUser.regionId ?? null,
      stationId: dbUser.stationId ?? null,
    };
  } catch (err) {
    console.error('verifyAuth DB check failed:', err);
    return null;
  }
}

export function forbiddenResponse(message = 'Access denied') {
  return NextResponse.json({ message }, { status: 403 });
}

export function unauthorizedResponse(message = 'Unauthorized') {
  return NextResponse.json({ message }, { status: 401 });
}

export function checkRole(user: JwtPayload, allowedRoles: string[]): boolean {
  return allowedRoles.includes(user.role);
}

export async function getUserEffectivePermissions(
  userId: number,
  roleName: string,
): Promise<{ effective: PermissionMap; overrides: Record<string, boolean> }> {
  await ensureSchema();
  const rows = await db
    .select({
      permissionKey: userPermissions.permissionKey,
      allowed: userPermissions.allowed,
    })
    .from(userPermissions)
    .where(eq(userPermissions.userId, userId));

  const overrides: Record<string, boolean> = {};
  for (const r of rows) {
    overrides[r.permissionKey] = Boolean(r.allowed);
  }

  return {
    effective: resolveEffectivePermissions(roleName, rows),
    overrides,
  };
}

export async function hasPermission(
  user: JwtPayload,
  permission: PermissionKey,
): Promise<boolean> {
  const { effective } = await getUserEffectivePermissions(user.sub, user.role);
  return Boolean(effective[permission]);
}

export function generateToken(payload: Omit<JwtPayload, 'iat' | 'exp'>): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '24h' });
}

// Scopes database queries to only return data the user is permitted to see
export function getScopeWhere(user: JwtPayload): { regionId?: number; stationId?: number } {
  if (user.role === 'Super Admin') {
    return {};
  }
  const scope: { regionId?: number; stationId?: number } = {};
  if (user.regionId) scope.regionId = user.regionId;
  if (user.stationId) scope.stationId = user.stationId;
  return scope;
}

export function isInCallerScope(
  user: JwtPayload,
  target: { regionId?: number | null; stationId?: number | null }
): boolean {
  const scope = getScopeWhere(user);
  if (scope.regionId && target.regionId != null && target.regionId !== scope.regionId) {
    return false;
  }
  if (scope.stationId && target.stationId != null && target.stationId !== scope.stationId) {
    return false;
  }
  return true;
}

export function extractClientIp(req: NextRequest): string {
  const raw = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '0.0.0.0';
  const firstIp = raw.split(',')[0]?.trim() || '0.0.0.0';
  return firstIp.slice(0, 45);
}

export function isValidUploadUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('/api/uploads/')) return false;
  if (trimmed.includes('..') || trimmed.includes('\\') || /[\r\n]/.test(trimmed)) return false;
  return true;
}

export function clampPagination(
  pageParam: string | null,
  limitParam: string | null,
  defaultLimit = 50,
  maxLimit = 500
): { page: number; limit: number; offset: number } {
  const parsedPage = Number.parseInt(pageParam || '1', 10);
  const parsedLimit = Number.parseInt(limitParam || String(defaultLimit), 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(parsedLimit, 1), maxLimit)
    : defaultLimit;
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

export function parseEndOfDay(dateStr: string | null | undefined): Date | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  d.setHours(23, 59, 59, 999);
  return d;
}

export function parseStartOfDay(dateStr: string | null | undefined): Date | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  return d;
}
