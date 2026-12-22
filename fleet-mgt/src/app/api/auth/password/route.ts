import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import { logFleetAudit, requireAuth } from '@/lib/auth';

interface PasswordRow extends RowDataPacket {
  id: number;
  password_hash: string;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.response) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const currentPassword = String(body?.currentPassword ?? '');
    const newPassword = String(body?.newPassword ?? '');

    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { message: 'Current password and new password are required.' },
        { status: 400 }
      );
    }
    if (newPassword.length < 6) {
      return NextResponse.json(
        { message: 'New password must be at least 6 characters.' },
        { status: 400 }
      );
    }

    const [rows] = await pool.query<PasswordRow[]>(
      'SELECT id, password_hash FROM users WHERE id = ? LIMIT 1',
      [auth.user.id]
    );
    const record = rows[0];
    if (!record || !(await bcrypt.compare(currentPassword, record.password_hash))) {
      return NextResponse.json(
        { message: 'Current password is incorrect.' },
        { status: 400 }
      );
    }

    const nextHash = await bcrypt.hash(newPassword, 10);
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [
      nextHash,
      auth.user.id,
    ]);

    await logFleetAudit(
      auth.user,
      'CHANGE_PASSWORD',
      'user',
      String(auth.user.id),
      `User ${auth.user.username} updated their own password.`
    );

    return NextResponse.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    console.error('Change password error:', err);
    return NextResponse.json({ message: 'Failed to update password.' }, { status: 500 });
  }
}
