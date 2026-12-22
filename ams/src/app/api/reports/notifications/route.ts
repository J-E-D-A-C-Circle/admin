import { NextRequest, NextResponse } from 'next/server';
import { db, poolConnection } from '@/db';
import { notifications, notificationReads, assets } from '@/db/schema';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { verifyAuth, getScopeWhere, unauthorizedResponse } from '@/lib/auth-helper';
import { ensureSchema } from '@/lib/ensureSchema';
import { syncSystemNotifications } from '@/lib/notifications-sync';

export async function GET(req: NextRequest) {
  try {
    await ensureSchema();
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    await syncSystemNotifications();

    const scope = getScopeWhere(caller);
    const scopeConditions = [];
    if (scope.regionId) {
      scopeConditions.push(or(isNull(notifications.assetId), eq(assets.regionId, scope.regionId)));
    }
    if (scope.stationId) {
      scopeConditions.push(or(isNull(notifications.assetId), eq(assets.stationId, scope.stationId)));
    }

    const rows = await db
      .select({
        id: notifications.id,
        type: notifications.type,
        message: notifications.message,
        assetId: notifications.assetId,
        assetName: assets.name,
        readAt: notificationReads.readAt,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .leftJoin(assets, eq(notifications.assetId, assets.assetId))
      .leftJoin(
        notificationReads,
        and(eq(notificationReads.notificationId, notifications.id), eq(notificationReads.userId, caller.sub))
      )
      .where(scopeConditions.length > 0 ? and(...scopeConditions) : undefined)
      .orderBy(sql`${notifications.createdAt} DESC`, sql`${notifications.id} DESC`)
      .limit(50);

    const list = rows.map((r) => ({
      id: r.id,
      type: r.type,
      message: r.message,
      assetId: r.assetId,
      assetName: r.assetName,
      isRead: Boolean(r.readAt),
      createdAt: r.createdAt,
    }));

    return NextResponse.json(list);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Fetch notifications error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await ensureSchema();
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    // Per-user mark all notifications as read
    await poolConnection.query(
      `INSERT IGNORE INTO notification_reads (notification_id, user_id)
       SELECT id, ? FROM notifications`,
      [caller.sub]
    );

    return NextResponse.json({ success: true, message: 'All notifications marked as read' });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Mark all notifications read error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: message }, { status: 500 });
  }
}
