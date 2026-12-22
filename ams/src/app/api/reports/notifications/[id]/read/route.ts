import { NextRequest, NextResponse } from 'next/server';
import { poolConnection } from '@/db';
import { verifyAuth, unauthorizedResponse } from '@/lib/auth-helper';
import { ensureSchema } from '@/lib/ensureSchema';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await ensureSchema();
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    const { id } = await params;
    const notificationId = Number.parseInt(id, 10);
    if (!Number.isFinite(notificationId) || notificationId <= 0) {
      return NextResponse.json({ message: 'Invalid notification ID' }, { status: 400 });
    }

    // Per-user mark single notification as read
    await poolConnection.query(
      `INSERT IGNORE INTO notification_reads (notification_id, user_id) VALUES (?, ?)`,
      [notificationId, caller.sub]
    );

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Mark notification read error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}
