import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import * as s from '@/db/schema';
import { verifyAuth, unauthorizedResponse } from '@/lib/auth-helper';
import { logAudit } from '@/lib/audit-helper';

async function handleChangePassword(req: NextRequest) {
  try {
    const auth = verifyAuth(req);
    if (!auth) return unauthorizedResponse();

    const body = await req.json().catch(() => ({}));
    const currentPassword = String(body?.currentPassword || '');
    const newPassword = String(body?.newPassword || '');

    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { success: false, message: 'Current password and new password are required.' },
        { status: 400 }
      );
    }

    if (newPassword.length < 8) {
      return NextResponse.json(
        { success: false, message: 'New password must be at least 8 characters long.' },
        { status: 400 }
      );
    }

    if (currentPassword === newPassword) {
      return NextResponse.json(
        { success: false, message: 'New password must be different from your current password.' },
        { status: 400 }
      );
    }

    const [user] = await db
      .select({
        id: s.users.id,
        username: s.users.username,
        passwordHash: s.users.passwordHash,
        deletedAt: s.users.deletedAt,
      })
      .from(s.users)
      .where(eq(s.users.id, auth.sub))
      .limit(1);

    if (!user || user.deletedAt !== null) {
      return unauthorizedResponse('Account is inactive or not found.');
    }

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { success: false, message: 'Current password is incorrect.' },
        { status: 400 }
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await db
      .update(s.users)
      .set({ passwordHash })
      .where(eq(s.users.id, user.id));

    await logAudit('User Changed Password', user.id, req, `Self-service password change (${user.username})`);

    return NextResponse.json({
      success: true,
      message: 'Your password has been updated successfully.',
    });
  } catch (err) {
    console.error('[EMS] Change password error:', err);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  return handleChangePassword(req);
}

export async function POST(req: NextRequest) {
  return handleChangePassword(req);
}
