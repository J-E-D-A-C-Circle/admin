import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { assets, stations, assetVerifications } from '@/db/schema';
import { eq, and, gte, lte, sql, like } from 'drizzle-orm';
import {
  verifyAuth,
  getScopeWhere,
  parseStartOfDay,
  parseEndOfDay,
  unauthorizedResponse,
} from '@/lib/auth-helper';

export async function GET(req: NextRequest) {
  try {
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    const scope = getScopeWhere(caller);
    const { searchParams } = new URL(req.url);
    const regionId = searchParams.get('regionId');
    const stationId = searchParams.get('stationId');
    const categoryId = searchParams.get('categoryId');
    const departmentId = searchParams.get('departmentId');
    const subLocation = searchParams.get('subLocation')?.trim();
    const startDate = parseStartOfDay(searchParams.get('startDate'));
    const endDate = parseEndOfDay(searchParams.get('endDate'));

    const conditions = [eq(assets.status, 'Damaged')];
    if (scope.regionId) conditions.push(eq(assets.regionId, scope.regionId));
    else if (regionId) conditions.push(eq(assets.regionId, parseInt(regionId, 10)));

    if (scope.stationId) conditions.push(eq(assets.stationId, scope.stationId));
    else if (stationId) conditions.push(eq(assets.stationId, parseInt(stationId, 10)));

    if (categoryId) conditions.push(eq(assets.categoryId, parseInt(categoryId, 10)));
    if (departmentId) conditions.push(eq(assets.departmentId, parseInt(departmentId, 10)));
    if (subLocation) conditions.push(like(assets.subLocation, `%${subLocation}%`));
    if (startDate) conditions.push(gte(assets.updatedAt, startDate));
    if (endDate) conditions.push(lte(assets.updatedAt, endDate));

    const whereClause = and(...conditions);

    const damagedAssets = await db
      .select({
        assetId: assets.assetId,
        name: assets.name,
        stationName: stations.name,
        updatedAt: assets.updatedAt,
        status: assets.status,
      })
      .from(assets)
      .leftJoin(stations, eq(assets.stationId, stations.id))
      .where(whereClause)
      .orderBy(assets.assetId);

    const formatted = [];
    for (const a of damagedAssets) {
      const lastVerification = await db
        .select({
          verificationDate: assetVerifications.verificationDate,
          comments: assetVerifications.comments,
        })
        .from(assetVerifications)
        .where(and(eq(assetVerifications.assetId, a.assetId), eq(assetVerifications.status, 'Damaged')))
        .orderBy(sql`${assetVerifications.verificationDate} DESC`)
        .limit(1);

      const auditRecord = lastVerification[0];
      formatted.push({
        assetId: a.assetId,
        name: a.name,
        location: a.stationName,
        damageDate: auditRecord?.verificationDate || a.updatedAt,
        currentStatus: a.status,
        comments: auditRecord?.comments || null,
      });
    }

    return NextResponse.json(formatted);
  } catch (err: any) {
    console.error('Fetch damaged report error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}
