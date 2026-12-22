import { NextRequest, NextResponse } from 'next/server';
import { eq, sql, and, isNull } from 'drizzle-orm';
import { db } from '@/db';
import * as s from '@/db/schema';
import { emsAuth, serverError } from '@/lib/ems-server';
import { previousMonth, returnDeadline, monthLabel, monthRange } from '@/lib/ems-constants';

export async function GET(req: NextRequest) {
  try {
    const a = emsAuth(req, (p) => p.canViewReports || p.canViewDispatches);
    if (a instanceof NextResponse) return a;

    const sp = new URL(req.url).searchParams;
    const reqYear = sp.get('year') ? parseInt(sp.get('year')!, 10) : NaN;
    const reqMonth = sp.get('month') ? parseInt(sp.get('month')!, 10) : NaN;
    const explicitPeriod =
      Number.isInteger(reqYear) && Number.isInteger(reqMonth) && reqMonth >= 1 && reqMonth <= 12;

    const now = new Date();
    const prev = previousMonth(now);

    // Compliance deadline is evaluated against the previous completed month by default
    // (or the explicitly requested period when querying historical/report data).
    const evalYear = explicitPeriod ? reqYear : prev.year;
    const evalMonth = explicitPeriod ? reqMonth : prev.month;

    // For dispatch counts/spend in the table: show explicit period when requested, else current calendar month
    const dispYear = explicitPeriod ? reqYear : now.getFullYear();
    const dispMonth = explicitPeriod ? reqMonth : now.getMonth() + 1;
    const { start: startOfPeriod, end: endOfPeriod } = monthRange(dispYear, dispMonth);

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const stationWhere =
      a.stationScope !== null
        ? and(isNull(s.stations.deletedAt), eq(s.stations.id, a.stationScope))
        : isNull(s.stations.deletedAt);

    const [stationRows, returnRows, dispatchAgg, lastDispatchAgg] = await Promise.all([
      db
        .select({
          id: s.stations.id,
          name: s.stations.name,
          code: s.stations.code,
          location: s.stations.location,
          regionId: s.stations.regionId,
          regionName: s.regions.name,
          regionCode: s.regions.code,
        })
        .from(s.stations)
        .innerJoin(s.regions, eq(s.stations.regionId, s.regions.id))
        .where(stationWhere)
        .orderBy(s.regions.name, s.stations.name),
      db
        .select({
          stationId: s.emsMonthlyReturns.stationId,
          status: s.emsMonthlyReturns.status,
          submittedAt: s.emsMonthlyReturns.submittedAt,
          totalLetters: s.emsMonthlyReturns.totalLetters,
          totalCost: s.emsMonthlyReturns.totalCost,
        })
        .from(s.emsMonthlyReturns)
        .where(
          a.stationScope !== null
            ? and(
                eq(s.emsMonthlyReturns.stationId, a.stationScope),
                eq(s.emsMonthlyReturns.year, evalYear),
                eq(s.emsMonthlyReturns.month, evalMonth)
              )
            : and(
                eq(s.emsMonthlyReturns.year, evalYear),
                eq(s.emsMonthlyReturns.month, evalMonth)
              )
        ),
      db
        .select({
          stationId: s.emsDispatches.stationId,
          count: sql<number>`count(*)`,
          totalCost: sql<string>`coalesce(sum(${s.emsDispatches.cost}), 0)`,
        })
        .from(s.emsDispatches)
        .where(
          a.stationScope !== null
            ? and(
                eq(s.emsDispatches.stationId, a.stationScope),
                sql`${s.emsDispatches.dispatchDate} >= ${startOfPeriod}`,
                sql`${s.emsDispatches.dispatchDate} < ${endOfPeriod}`
              )
            : and(
                sql`${s.emsDispatches.dispatchDate} >= ${startOfPeriod}`,
                sql`${s.emsDispatches.dispatchDate} < ${endOfPeriod}`
              )
        )
        .groupBy(s.emsDispatches.stationId),
      db
        .select({
          stationId: s.emsDispatches.stationId,
          lastDate: sql<string>`max(${s.emsDispatches.dispatchDate})`,
        })
        .from(s.emsDispatches)
        .where(a.stationScope !== null ? eq(s.emsDispatches.stationId, a.stationScope) : undefined)
        .groupBy(s.emsDispatches.stationId),
    ]);

    const returnMap = new Map(returnRows.map((r) => [r.stationId, r]));
    const dispatchMap = new Map(dispatchAgg.map((d) => [d.stationId, d]));
    const lastDispatchMap = new Map(lastDispatchAgg.map((d) => [d.stationId, d.lastDate]));

    const deadline = returnDeadline(evalYear, evalMonth);
    const isPastDeadline = now.getTime() > deadline.getTime();
    const evalLabel = monthLabel(evalYear, evalMonth);

    const offices = stationRows.map((st) => {
      const ret = returnMap.get(st.id);
      const disp = dispatchMap.get(st.id);
      const lastDateRaw = lastDispatchMap.get(st.id) || null;
      const lastDate = lastDateRaw ? new Date(lastDateRaw) : null;
      const isInactive7Days = !lastDate || lastDate < sevenDaysAgo;

      let compliance: 'Green' | 'Yellow' | 'Red';
      let statusLabel = 'Pending Submission';

      if (ret && (ret.status === 'Submitted' || ret.status === 'Approved')) {
        compliance = 'Green';
        statusLabel = ret.status === 'Approved' ? 'Approved by HQ' : 'Submitted & Compliant';
      } else if (isPastDeadline) {
        compliance = 'Red';
        statusLabel = `Overdue Return (${evalLabel})`;
      } else if (!explicitPeriod && isInactive7Days) {
        compliance = 'Red';
        statusLabel = 'Inactive (>7 Days)';
      } else {
        compliance = 'Yellow';
        statusLabel = 'Pending Submission (Due 5th)';
      }

      return {
        id: st.id,
        name: st.name,
        code: st.code,
        location: st.location || 'Official Office',
        regionId: st.regionId,
        regionName: st.regionName,
        regionCode: st.regionCode,
        compliance,
        statusLabel,
        lettersThisMonth: Number(disp?.count || 0),
        costThisMonth: parseFloat(disp?.totalCost || '0'),
        lastDispatchDate: lastDateRaw,
        returnStatus: ret?.status || 'Not Submitted',
      };
    });

    return NextResponse.json({
      success: true,
      compliancePeriod: evalLabel,
      data: offices,
      summary: {
        totalOffices: offices.length,
        greenCount: offices.filter((o) => o.compliance === 'Green').length,
        yellowCount: offices.filter((o) => o.compliance === 'Yellow').length,
        redCount: offices.filter((o) => o.compliance === 'Red').length,
        isPastDeadline,
      },
    });
  } catch (err) {
    return serverError(err, 'get ems offices compliance');
  }
}
