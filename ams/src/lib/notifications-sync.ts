import { db } from '@/db';
import { assets, notifications } from '@/db/schema';
import { and, eq, gte, isNull, lte, ne, or } from 'drizzle-orm';

let lastSyncAt = 0;
const SYNC_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes throttle

function daysUntil(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export async function syncSystemNotifications(force = false): Promise<void> {
  const nowMs = Date.now();
  if (!force && nowMs - lastSyncAt < SYNC_INTERVAL_MS) {
    return;
  }
  lastSyncAt = nowMs;

  try {
    const sevenDaysAgo = new Date(nowMs - 7 * 24 * 60 * 60 * 1000);
    const ninetyDaysAgo = new Date(nowMs - 90 * 24 * 60 * 60 * 1000);

    // Load recent automated notifications to deduplicate cleanly
    const recentNotifs = await db
      .select({
        type: notifications.type,
        assetId: notifications.assetId,
        message: notifications.message,
      })
      .from(notifications)
      .where(gte(notifications.createdAt, sevenDaysAgo));

    const existingKeys = new Set(
      recentNotifs.map((n) => `${n.type}|${n.assetId || ''}|${n.message.slice(0, 48)}`)
    );

    const toInsert: Array<{
      type: 'VerificationOverdue' | 'ComplianceExpiring';
      message: string;
      assetId: string;
    }> = [];

    // 1. Overdue verification assets (limit to top 15 to avoid flooding)
    const overdueAssets = await db
      .select({
        assetId: assets.assetId,
        name: assets.name,
        lastVerificationDate: assets.lastVerificationDate,
      })
      .from(assets)
      .where(
        and(
          ne(assets.status, 'Obsolete'),
          ne(assets.status, 'Auctioned'),
          or(isNull(assets.lastVerificationDate), lte(assets.lastVerificationDate, ninetyDaysAgo))
        )
      )
      .limit(15);

    for (const a of overdueAssets) {
      const msg = a.lastVerificationDate
        ? `Verification overdue (>90 days) for ${a.name} (${a.assetId})`
        : `Asset ${a.name} (${a.assetId}) has never been physically verified`;
      const key = `VerificationOverdue|${a.assetId}|${msg.slice(0, 48)}`;
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        toInsert.push({ type: 'VerificationOverdue', message: msg, assetId: a.assetId });
      }
    }

    // 2. Expiring or expired compliance dates (within 30 days)
    const complianceAssets = await db
      .select({
        assetId: assets.assetId,
        name: assets.name,
        warrantyExpiry: assets.warrantyExpiry,
        insuranceExpiry: assets.insuranceExpiry,
        roadworthyExpiry: assets.roadworthyExpiry,
        calibrationDueDate: assets.calibrationDueDate,
      })
      .from(assets)
      .where(and(ne(assets.status, 'Obsolete'), ne(assets.status, 'Auctioned')))
      .limit(200);

    for (const a of complianceAssets) {
      const checks: Array<{ label: string; dateStr: string | null | undefined }> = [
        { label: 'Warranty', dateStr: a.warrantyExpiry },
        { label: 'Insurance', dateStr: a.insuranceExpiry },
        { label: 'Roadworthy certificate', dateStr: a.roadworthyExpiry },
        { label: 'Calibration', dateStr: a.calibrationDueDate },
      ];
      for (const chk of checks) {
        const diff = daysUntil(chk.dateStr);
        if (diff !== null && diff <= 30) {
          const msg =
            diff < 0
              ? `${chk.label} expired ${Math.abs(diff)} day(s) ago for ${a.name} (${a.assetId})`
              : diff === 0
                ? `${chk.label} expires today for ${a.name} (${a.assetId})`
                : `${chk.label} expires in ${diff} day(s) for ${a.name} (${a.assetId})`;
          const key = `ComplianceExpiring|${a.assetId}|${msg.slice(0, 48)}`;
          if (!existingKeys.has(key)) {
            existingKeys.add(key);
            toInsert.push({ type: 'ComplianceExpiring', message: msg, assetId: a.assetId });
          }
        }
      }
    }

    if (toInsert.length > 0) {
      await db.insert(notifications).values(toInsert.slice(0, 25));
    }
  } catch (err) {
    console.error('syncSystemNotifications warning:', err);
  }
}
