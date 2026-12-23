import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { assets, assetTransfers, regions, stations, users } from '@/db/schema';
import { eq, and, or, gte, lte, sql, like } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import {
  verifyAuth,
  getScopeWhere,
  parseStartOfDay,
  parseEndOfDay,
  unauthorizedResponse,
} from '@/lib/auth-helper';

const fromRegion = alias(regions, 'from_region');
const toRegion = alias(regions, 'to_region');
const fromStation = alias(stations, 'from_station');
const toStation = alias(stations, 'to_station');
const transferUser = alias(users, 'transfer_user');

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

    const conditions = [];

    const effectiveRegionId = scope.regionId || (regionId ? parseInt(regionId, 10) : null);
    if (effectiveRegionId) {
      conditions.push(
        or(eq(assetTransfers.fromRegionId, effectiveRegionId), eq(assetTransfers.toRegionId, effectiveRegionId))
      );
    }

    const effectiveStationId = scope.stationId || (stationId ? parseInt(stationId, 10) : null);
    if (effectiveStationId) {
      conditions.push(
        or(eq(assetTransfers.fromStationId, effectiveStationId), eq(assetTransfers.toStationId, effectiveStationId))
      );
    }

    if (categoryId) conditions.push(eq(assets.categoryId, parseInt(categoryId, 10)));
    if (departmentId) {
      const deptId = parseInt(departmentId, 10);
      conditions.push(
        or(eq(assetTransfers.fromDepartmentId, deptId), eq(assetTransfers.toDepartmentId, deptId))
      );
    }
    if (subLocation) conditions.push(like(assets.subLocation, `%${subLocation}%`));
    if (startDate) conditions.push(gte(assetTransfers.transferDate, startDate));
    if (endDate) conditions.push(lte(assetTransfers.transferDate, endDate));

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const transfers = await db
      .select({
        assetId: assetTransfers.assetId,
        name: assets.name,
        fromRegionName: fromRegion.name,
        fromStationName: fromStation.name,
        toRegionName: toRegion.name,
        toStationName: toStation.name,
        transferDate: assetTransfers.transferDate,
        transferredBy: transferUser.name,
        reason: assetTransfers.reason,
      })
      .from(assetTransfers)
      .leftJoin(assets, eq(assetTransfers.assetId, assets.assetId))
      .leftJoin(transferUser, eq(assetTransfers.transferredByUserId, transferUser.id))
      .leftJoin(fromRegion, eq(assetTransfers.fromRegionId, fromRegion.id))
      .leftJoin(toRegion, eq(assetTransfers.toRegionId, toRegion.id))
      .leftJoin(fromStation, eq(assetTransfers.fromStationId, fromStation.id))
      .leftJoin(toStation, eq(assetTransfers.toStationId, toStation.id))
      .where(whereClause)
      .orderBy(sql`${assetTransfers.transferDate} DESC`);

    const formatted = transfers.map((t) => ({
      assetId: t.assetId,
      name: t.name,
      fromLocation: `${t.fromStationName || 'Unknown'}, ${t.fromRegionName || 'Unknown'}`,
      toLocation: `${t.toStationName || 'Unknown'}, ${t.toRegionName || 'Unknown'}`,
      transferDate: t.transferDate,
      transferredBy: t.transferredBy,
      reason: t.reason,
    }));

    return NextResponse.json(formatted);
  } catch (err: any) {
    console.error('Fetch movement report error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}
