import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { assets, stations, regions, assetCategories } from '@/db/schema';
import { eq, and, ne, count as countFn, isNotNull, desc, like } from 'drizzle-orm';
import { verifyAuth, getScopeWhere, unauthorizedResponse } from '@/lib/auth-helper';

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

    const baseConditions = [];
    if (scope.regionId) baseConditions.push(eq(assets.regionId, scope.regionId));
    else if (regionId) baseConditions.push(eq(assets.regionId, parseInt(regionId, 10)));

    if (scope.stationId) baseConditions.push(eq(assets.stationId, scope.stationId));
    else if (stationId) baseConditions.push(eq(assets.stationId, parseInt(stationId, 10)));

    if (categoryId) baseConditions.push(eq(assets.categoryId, parseInt(categoryId, 10)));
    if (departmentId) baseConditions.push(eq(assets.departmentId, parseInt(departmentId, 10)));
    if (subLocation) baseConditions.push(like(assets.subLocation, `%${subLocation}%`));

    const whereClause = baseConditions.length > 0 ? and(...baseConditions) : undefined;

    // 1. Core KPIs
    const [totalRes] = await db.select({ value: countFn() }).from(assets).where(whereClause);
    const total = totalRes?.value || 0;

    const [activePoolRes] = await db
      .select({ value: countFn() })
      .from(assets)
      .where(and(ne(assets.status, 'Obsolete'), ne(assets.status, 'Auctioned'), whereClause));
    const activePool = activePoolRes?.value || 0;

    const [verifiedRes] = await db
      .select({ value: countFn() })
      .from(assets)
      .where(and(eq(assets.status, 'Active'), isNotNull(assets.lastVerificationDate), whereClause));
    const verified = verifiedRes?.value || 0;

    const [damagedRes] = await db
      .select({ value: countFn() })
      .from(assets)
      .where(and(eq(assets.status, 'Damaged'), whereClause));
    const damaged = damagedRes?.value || 0;

    const [maintenanceRes] = await db
      .select({ value: countFn() })
      .from(assets)
      .where(and(eq(assets.status, 'Under_Maintenance'), whereClause));
    const underMaintenance = maintenanceRes?.value || 0;

    const [obsoleteRes] = await db
      .select({ value: countFn() })
      .from(assets)
      .where(and(eq(assets.status, 'Obsolete'), whereClause));
    const obsolete = obsoleteRes?.value || 0;

    const [auctionedRes] = await db
      .select({ value: countFn() })
      .from(assets)
      .where(and(eq(assets.status, 'Auctioned'), whereClause));
    const auctioned = auctionedRes?.value || 0;

    const verificationPercentage =
      activePool > 0 ? parseFloat(((verified / activePool) * 100).toFixed(1)) : 0;

    // 2. Assets by Status
    const statusGroups = await db
      .select({ status: assets.status, count: countFn() })
      .from(assets)
      .where(whereClause)
      .groupBy(assets.status);
    const assetsByStatus = statusGroups.map((sg) => ({
      name: sg.status.replace('_', ' '),
      value: sg.count,
    }));

    // 3. Assets by Region
    const regionGroups = await db
      .select({ regionId: assets.regionId, count: countFn() })
      .from(assets)
      .where(whereClause)
      .groupBy(assets.regionId);
    const regionsList = await db.select().from(regions);
    const assetsByRegion = regionGroups
      .map((rg) => ({
        name: regionsList.find((r) => r.id === rg.regionId)?.name || 'Unknown',
        value: rg.count,
      }))
      .sort((a, b) => b.value - a.value);

    // 4. Assets by Category
    const categoryGroups = await db
      .select({ categoryId: assets.categoryId, count: countFn() })
      .from(assets)
      .where(whereClause)
      .groupBy(assets.categoryId);
    const categoriesList = await db.select().from(assetCategories);
    const assetsByCategory = categoryGroups
      .map((cg) => ({
        name: categoriesList.find((c) => c.id === cg.categoryId)?.name || 'Unknown',
        value: cg.count,
      }))
      .sort((a, b) => b.value - a.value);

    // 5. Top Stations with Most Assets
    const stationsList = await db.select().from(stations);
    const topAssetGroups = await db
      .select({ stationId: assets.stationId, count: countFn() })
      .from(assets)
      .where(whereClause)
      .groupBy(assets.stationId)
      .orderBy(desc(countFn()))
      .limit(8);
    const topStationsAssets = topAssetGroups.map((t) => ({
      stationName: stationsList.find((s) => s.id === t.stationId)?.name || 'Unknown',
      count: t.count,
    }));

    return NextResponse.json({
      totalAssets: total,
      activePoolAssets: activePool,
      verifiedAssets: verified,
      underMaintenanceAssets: underMaintenance,
      damagedAssets: damaged,
      obsoleteAssets: obsolete,
      auctionedAssets: auctioned,
      missingAssets: 0,
      verificationPercentage,
      assetsByStatus,
      assetsByRegion,
      assetsByCategory,
      topStationsMissing: [],
      topStationsAssets,
    });
  } catch (err: any) {
    console.error('Fetch executive summary error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}
