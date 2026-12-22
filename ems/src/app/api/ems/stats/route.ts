import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/db';
import * as s from '@/db/schema';
import { emsAuth, serverError } from '@/lib/ems-server';
import { monthLabel } from '@/lib/ems-constants';

const d = s.emsDispatches;

export async function GET(req: NextRequest) {
  try {
    const a = emsAuth(req, (p) => p.canViewReports || p.canViewDispatches);
    if (a instanceof NextResponse) return a;

    const sp = new URL(req.url).searchParams;
    const now = new Date();
    const reqYear = sp.get('year') ? parseInt(sp.get('year')!, 10) : NaN;
    const reqMonth = sp.get('month') ? parseInt(sp.get('month')!, 10) : NaN;

    const currentYear = Number.isInteger(reqYear) && reqYear >= 2020 && reqYear <= 2100 ? reqYear : now.getFullYear();
    const currentMonth = Number.isInteger(reqMonth) && reqMonth >= 1 && reqMonth <= 12 ? reqMonth : now.getMonth() + 1;

    const startOfMonth = new Date(currentYear, currentMonth - 1, 1);
    const endOfMonth = new Date(currentYear, currentMonth, 1);

    const startOfYear = new Date(currentYear, 0, 1);
    const endOfYear = new Date(currentYear + 1, 0, 1);

    // Enforce stationScope for office-scoped users; HQ/national may optionally filter by stationId
    const reqStationId = sp.get('stationId') ? parseInt(sp.get('stationId')!, 10) : NaN;
    const effectiveStationId =
      a.stationScope !== null
        ? a.stationScope
        : Number.isInteger(reqStationId) && reqStationId > 0
        ? reqStationId
        : null;

    const scopeCond = effectiveStationId !== null ? eq(d.stationId, effectiveStationId) : undefined;
    const stationWhere =
      effectiveStationId !== null
        ? and(isNull(s.stations.deletedAt), eq(s.stations.id, effectiveStationId))
        : isNull(s.stations.deletedAt);

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const [monthStatsRows, yearStatsRows, purposeRows, stationRows, inactiveStations, activeCountRows] = await Promise.all([
      db
        .select({
          totalLetters: sql<number>`count(*)`,
          totalCost: sql<string>`coalesce(sum(${d.cost}), 0)`,
          verifiedCount: sql<number>`coalesce(sum(case when ${d.status} = 'Verified' then 1 else 0 end), 0)`,
          pendingCount: sql<number>`coalesce(sum(case when ${d.status} = 'Pending' then 1 else 0 end), 0)`,
          rejectedCount: sql<number>`coalesce(sum(case when ${d.status} = 'Rejected' then 1 else 0 end), 0)`,
        })
        .from(d)
        .where(
          scopeCond
            ? and(scopeCond, sql`${d.dispatchDate} >= ${startOfMonth}`, sql`${d.dispatchDate} < ${endOfMonth}`)
            : and(sql`${d.dispatchDate} >= ${startOfMonth}`, sql`${d.dispatchDate} < ${endOfMonth}`)
        ),
      db
        .select({
          totalLetters: sql<number>`count(*)`,
          totalCost: sql<string>`coalesce(sum(${d.cost}), 0)`,
        })
        .from(d)
        .where(
          scopeCond
            ? and(scopeCond, sql`${d.dispatchDate} >= ${startOfYear}`, sql`${d.dispatchDate} < ${endOfYear}`)
            : and(sql`${d.dispatchDate} >= ${startOfYear}`, sql`${d.dispatchDate} < ${endOfYear}`)
        ),
      db
        .select({
          purpose: d.purpose,
          count: sql<number>`count(*)`,
          totalCost: sql<string>`coalesce(sum(${d.cost}), 0)`,
        })
        .from(d)
        .where(
          scopeCond
            ? and(scopeCond, sql`${d.dispatchDate} >= ${startOfYear}`, sql`${d.dispatchDate} < ${endOfYear}`)
            : and(sql`${d.dispatchDate} >= ${startOfYear}`, sql`${d.dispatchDate} < ${endOfYear}`)
        )
        .groupBy(d.purpose),
      db
        .select({
          stationId: d.stationId,
          stationName: s.stations.name,
          regionName: s.regions.name,
          letterCount: sql<number>`count(*)`,
          totalCost: sql<string>`coalesce(sum(${d.cost}), 0)`,
        })
        .from(d)
        .innerJoin(s.stations, eq(d.stationId, s.stations.id))
        .innerJoin(s.regions, eq(d.regionId, s.regions.id))
        .where(
          scopeCond
            ? and(scopeCond, isNull(s.stations.deletedAt), sql`${d.dispatchDate} >= ${startOfYear}`, sql`${d.dispatchDate} < ${endOfYear}`)
            : and(isNull(s.stations.deletedAt), sql`${d.dispatchDate} >= ${startOfYear}`, sql`${d.dispatchDate} < ${endOfYear}`)
        )
        .groupBy(d.stationId, s.stations.name, s.regions.name)
        .orderBy(desc(sql`coalesce(sum(${d.cost}), 0)`))
        .limit(10),
      db
        .select({
          stationId: s.stations.id,
          stationName: s.stations.name,
          regionName: s.regions.name,
          lastDate: sql<string>`max(${d.dispatchDate})`,
        })
        .from(s.stations)
        .innerJoin(s.regions, eq(s.stations.regionId, s.regions.id))
        .leftJoin(d, eq(s.stations.id, d.stationId))
        .where(stationWhere)
        .groupBy(s.stations.id, s.stations.name, s.regions.name)
        .having(sql`max(${d.dispatchDate}) < ${sevenDaysAgo} or max(${d.dispatchDate}) is null`)
        .limit(8),
      db
        .select({ cnt: sql<number>`count(*)` })
        .from(s.stations)
        .where(stationWhere),
    ]);

    const monthStats = monthStatsRows[0];
    const yearStats = yearStatsRows[0];
    const activeStationCount = Math.max(1, Number(activeCountRows[0]?.cnt || 1));

    const monthLetters = Number(monthStats?.totalLetters || 0);
    const monthCost = parseFloat(monthStats?.totalCost || '0');
    const yearLetters = Number(yearStats?.totalLetters || 0);
    const yearCost = parseFloat(yearStats?.totalCost || '0');

    const avgCostPerLetter = monthLetters > 0 ? (monthCost / monthLetters).toFixed(2) : '0.00';

    return NextResponse.json({
      success: true,
      currentPeriod: monthLabel(currentYear, currentMonth),
      activeStationCount,
      isOfficeScoped: effectiveStationId !== null,
      month: {
        totalLetters: monthLetters,
        totalCost: monthCost,
        avgCostPerLetter,
        verifiedCount: Number(monthStats?.verifiedCount || 0),
        pendingCount: Number(monthStats?.pendingCount || 0),
        rejectedCount: Number(monthStats?.rejectedCount || 0),
      },
      year: {
        totalLetters: yearLetters,
        totalCost: yearCost,
      },
      purposeBreakdown: purposeRows.map((p) => ({
        purpose: p.purpose,
        count: Number(p.count),
        totalCost: parseFloat(p.totalCost),
      })),
      topOffices: stationRows.map((st) => ({
        stationId: st.stationId,
        stationName: st.stationName,
        regionName: st.regionName,
        letterCount: Number(st.letterCount),
        totalCost: parseFloat(st.totalCost),
      })),
      inactiveStations: inactiveStations.map((ist) => ({
        stationId: ist.stationId,
        stationName: ist.stationName,
        regionName: ist.regionName,
        lastDispatch: ist.lastDate,
      })),
    });
  } catch (err) {
    return serverError(err, 'get ems stats');
  }
}
