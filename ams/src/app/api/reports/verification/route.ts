import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { assets, stations } from '@/db/schema';
import { eq, and, ne, gte, lte, count as countFn, isNotNull, like } from 'drizzle-orm';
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

    const stationConditions = [];
    if (scope.regionId) stationConditions.push(eq(stations.regionId, scope.regionId));
    else if (regionId) stationConditions.push(eq(stations.regionId, parseInt(regionId, 10)));

    if (scope.stationId) stationConditions.push(eq(stations.id, scope.stationId));
    else if (stationId) stationConditions.push(eq(stations.id, parseInt(stationId, 10)));

    const whereClause = stationConditions.length > 0 ? and(...stationConditions) : undefined;
    const stationsList = await db.select().from(stations).where(whereClause).orderBy(stations.name);

    const report = [];

    for (const s of stationsList) {
      // 1. Expected assets: exclude Obsolete and Auctioned
      const expectedConditions = [
        eq(assets.stationId, s.id),
        ne(assets.status, 'Obsolete'),
        ne(assets.status, 'Auctioned'),
      ];
      if (categoryId) expectedConditions.push(eq(assets.categoryId, parseInt(categoryId, 10)));
      if (departmentId) expectedConditions.push(eq(assets.departmentId, parseInt(departmentId, 10)));
      if (subLocation) expectedConditions.push(like(assets.subLocation, `%${subLocation}%`));

      const [expectedRes] = await db
        .select({ value: countFn() })
        .from(assets)
        .where(and(...expectedConditions));
      const expected = expectedRes?.value || 0;

      // 2. Verified assets in this station
      const verifiedConditions = [
        eq(assets.stationId, s.id),
        eq(assets.status, 'Active'),
        isNotNull(assets.lastVerificationDate),
      ];
      if (categoryId) verifiedConditions.push(eq(assets.categoryId, parseInt(categoryId, 10)));
      if (departmentId) verifiedConditions.push(eq(assets.departmentId, parseInt(departmentId, 10)));
      if (subLocation) verifiedConditions.push(like(assets.subLocation, `%${subLocation}%`));
      if (startDate) verifiedConditions.push(gte(assets.lastVerificationDate, startDate));
      if (endDate) verifiedConditions.push(lte(assets.lastVerificationDate, endDate));

      const [verifiedRes] = await db
        .select({ value: countFn() })
        .from(assets)
        .where(and(...verifiedConditions));
      const verified = verifiedRes?.value || 0;

      const missing = 0;
      const rate = expected > 0 ? parseFloat(((verified / expected) * 100).toFixed(1)) : 0;

      report.push({
        stationName: s.name,
        assetsExpected: expected,
        assetsVerified: verified,
        assetsMissing: missing,
        verificationRate: rate,
      });
    }

    return NextResponse.json(report);
  } catch (err: any) {
    console.error('Fetch verification report error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}
