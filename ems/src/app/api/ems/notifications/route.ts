import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import * as s from '@/db/schema';
import { emsAuth, runEmsScheduledChecks, serverError } from '@/lib/ems-server';
import { ensureCmsSchema } from '@/lib/ensureCmsSchema';

export async function GET(req: NextRequest) {
  try {
    const a = emsAuth(req);
    if (a instanceof NextResponse) return a;

    await ensureCmsSchema();
    // Lazily trigger throttled compliance reminders / overdue alerts (at most once every 15 minutes)
    await runEmsScheduledChecks();

    const [rows, unreadRows] = await Promise.all([
      db
        .select({
          id: s.emsNotifications.id,
          type: s.emsNotifications.type,
          message: s.emsNotifications.message,
          dispatchId: s.emsNotifications.dispatchId,
          returnId: s.emsNotifications.returnId,
          isRead: s.emsNotifications.isRead,
          createdAt: s.emsNotifications.createdAt,
        })
        .from(s.emsNotifications)
        .where(eq(s.emsNotifications.userId, a.user.sub))
        .orderBy(desc(s.emsNotifications.createdAt), desc(s.emsNotifications.id))
        .limit(30),
      db
        .select({ cnt: sql<number>`COUNT(*)` })
        .from(s.emsNotifications)
        .where(and(eq(s.emsNotifications.userId, a.user.sub), eq(s.emsNotifications.isRead, false))),
    ]);

    return NextResponse.json({
      success: true,
      notifications: rows,
      unreadCount: Number(unreadRows[0]?.cnt ?? 0),
    });
  } catch (err) {
    return serverError(err, 'list ems notifications');
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const a = emsAuth(req);
    if (a instanceof NextResponse) return a;

    await ensureCmsSchema();
    const body = await req.json().catch(() => ({}));

    if (body?.all === true) {
      await db
        .update(s.emsNotifications)
        .set({ isRead: true })
        .where(and(eq(s.emsNotifications.userId, a.user.sub), eq(s.emsNotifications.isRead, false)));
    } else {
      const notifId = Number(body?.id);
      if (!Number.isInteger(notifId) || notifId <= 0) {
        return NextResponse.json({ success: false, message: 'A valid notification ID or { all: true } is required.' }, { status: 400 });
      }
      await db
        .update(s.emsNotifications)
        .set({ isRead: true })
        .where(and(eq(s.emsNotifications.id, notifId), eq(s.emsNotifications.userId, a.user.sub)));
    }

    const [unreadRow] = await db
      .select({ cnt: sql<number>`COUNT(*)` })
      .from(s.emsNotifications)
      .where(and(eq(s.emsNotifications.userId, a.user.sub), eq(s.emsNotifications.isRead, false)));

    return NextResponse.json({
      success: true,
      unreadCount: Number(unreadRow?.cnt ?? 0),
    });
  } catch (err) {
    return serverError(err, 'mark ems notifications read');
  }
}
