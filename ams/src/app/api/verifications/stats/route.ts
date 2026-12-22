import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { assets, assetVerifications } from '@/db/schema';
import { and, eq, sql } from 'drizzle-orm';
import { verifyAuth, getScopeWhere, unauthorizedResponse } from '@/lib/auth-helper';

export async function GET(req: NextRequest) {
  try {
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    const scope = getScopeWhere(caller);
    const conditions: any[] = [
      sql`${assetVerifications.id} IN (SELECT MAX(id) FROM asset_verifications GROUP BY asset_id)`,
    ];
    if (scope.regionId) conditions.push(eq(assets.regionId, scope.regionId));
    if (scope.stationId) conditions.push(eq(assets.stationId, scope.stationId));

    const stats = await db
      .select({
        status: assetVerifications.status,
        count: sql<number>`count(*)`,
      })
      .from(assetVerifications)
      .innerJoin(assets, eq(assetVerifications.assetId, assets.assetId))
      .where(and(...conditions))
      .groupBy(assetVerifications.status);

    const result = {
      total: 0,
      verified: 0,
      missing: 0,
      damaged: 0,
    };

    for (const stat of stats) {
      const cnt = Number(stat.count || 0);
      result.total += cnt;
      if (stat.status === 'Verified') result.verified = cnt;
      else if (stat.status === 'Missing') result.missing = cnt;
      else if (stat.status === 'Damaged') result.damaged = cnt;
    }

    return NextResponse.json(result);
  } catch (err: any) {
    console.error('Fetch verification stats error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}
