import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { assets, assetCategories, regions, stations, maintenanceSchedules } from '@/db/schema';
import { eq, and, ne, sql, like } from 'drizzle-orm';
import { verifyAuth, getScopeWhere, unauthorizedResponse, forbiddenResponse } from '@/lib/auth-helper';
import { calcDepreciation } from '@/lib/utils';
import { ensureSchema } from '@/lib/ensureSchema';

function daysUntil(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export async function GET(req: NextRequest) {
  try {
    await ensureSchema();
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();
    if (caller.role !== 'Super Admin' && caller.role !== 'Auditor' && caller.role !== 'Asset Officer') {
      return forbiddenResponse('Access denied');
    }

    const scope = getScopeWhere(caller);
    const { searchParams } = new URL(req.url);
    const regionId = searchParams.get('regionId');
    const stationId = searchParams.get('stationId');
    const categoryId = searchParams.get('categoryId');
    const departmentId = searchParams.get('departmentId');
    const subLocation = searchParams.get('subLocation')?.trim();

    const conditions = [ne(assets.status, 'Obsolete'), ne(assets.status, 'Auctioned')];
    if (scope.regionId) conditions.push(eq(assets.regionId, scope.regionId));
    else if (regionId) conditions.push(eq(assets.regionId, parseInt(regionId, 10)));

    if (scope.stationId) conditions.push(eq(assets.stationId, scope.stationId));
    else if (stationId) conditions.push(eq(assets.stationId, parseInt(stationId, 10)));

    if (categoryId) conditions.push(eq(assets.categoryId, parseInt(categoryId, 10)));
    if (departmentId) conditions.push(eq(assets.departmentId, parseInt(departmentId, 10)));
    if (subLocation) conditions.push(like(assets.subLocation, `%${subLocation}%`));

    const [assetRows, maintCostRows] = await Promise.all([
      db
        .select({
          assetId: assets.assetId,
          name: assets.name,
          categoryName: assetCategories.name,
          regionName: regions.name,
          stationName: stations.name,
          status: assets.status,
          purchaseValue: assets.purchaseValue,
          acquisitionDate: assets.acquisitionDate,
          warrantyExpiry: assets.warrantyExpiry,
          insuranceExpiry: assets.insuranceExpiry,
          roadworthyExpiry: assets.roadworthyExpiry,
          calibrationDueDate: assets.calibrationDueDate,
        })
        .from(assets)
        .leftJoin(assetCategories, eq(assets.categoryId, assetCategories.id))
        .leftJoin(regions, eq(assets.regionId, regions.id))
        .leftJoin(stations, eq(assets.stationId, stations.id))
        .where(and(...conditions))
        .orderBy(assets.assetId),
      db
        .select({
          assetId: maintenanceSchedules.assetId,
          totalRepairCost: sql<string>`COALESCE(SUM(${maintenanceSchedules.repairCostGhs}), 0)`,
        })
        .from(maintenanceSchedules)
        .groupBy(maintenanceSchedules.assetId),
    ]);

    const repairCostMap = new Map<string, number>();
    for (const r of maintCostRows) {
      repairCostMap.set(r.assetId, parseFloat(String(r.totalRepairCost || '0')) || 0);
    }

    const complianceItems: Array<{
      assetId: string;
      assetName: string;
      categoryName: string;
      stationName: string;
      complianceType: string;
      expiryDate: string;
      daysRemaining: number;
      urgency: 'Expired' | 'Expiring Soon' | 'Upcoming' | 'Valid';
    }> = [];

    const replacementForecast: Array<{
      assetId: string;
      assetName: string;
      categoryName: string;
      stationName: string;
      ageYears: number;
      depreciatedPercent: number;
      originalCost: number;
      netBookValue: number;
      cumulativeMaintenance: number;
      estimatedCapexGhs: number;
      triggerReason: string;
    }> = [];

    const nowMs = Date.now();
    const msInYear = 1000 * 60 * 60 * 24 * 365.25;

    let expiredCount = 0;
    let expiringSoonCount = 0;
    let totalEstimatedCapex = 0;

    for (const a of assetRows) {
      // 1. Compliance date checks
      const dateChecks: Array<{ label: string; value: string | null }> = [
        { label: 'Warranty', value: a.warrantyExpiry },
        { label: 'Insurance', value: a.insuranceExpiry },
        { label: 'Roadworthy', value: a.roadworthyExpiry },
        { label: 'Calibration', value: a.calibrationDueDate },
      ];

      for (const chk of dateChecks) {
        if (!chk.value) continue;
        const diff = daysUntil(chk.value);
        if (diff === null) continue;
        let urgency: 'Expired' | 'Expiring Soon' | 'Upcoming' | 'Valid' = 'Valid';
        if (diff < 0) {
          urgency = 'Expired';
          expiredCount++;
        } else if (diff <= 30) {
          urgency = 'Expiring Soon';
          expiringSoonCount++;
        } else if (diff <= 60) {
          urgency = 'Upcoming';
        }
        complianceItems.push({
          assetId: a.assetId,
          assetName: a.name,
          categoryName: a.categoryName || 'N/A',
          stationName: a.stationName || 'N/A',
          complianceType: chk.label,
          expiryDate: chk.value,
          daysRemaining: diff,
          urgency,
        });
      }

      // 2. Replacement / CapEx forecast (>= 80% depreciated OR >= 5 years old)
      const acqMs = new Date(a.acquisitionDate).getTime();
      const ageYears = Number.isNaN(acqMs) ? 0 : parseFloat(Math.max(0, (nowMs - acqMs) / msInYear).toFixed(2));
      const dep = calcDepreciation(a.purchaseValue, a.acquisitionDate, a.categoryName || '');
      const depreciatedPercent = dep ? dep.depreciatedPercent : 0;
      const originalCost = dep ? dep.purchaseValue : 0;
      const netBookValue = dep ? dep.bookValue : 0;
      const cumulativeMaintenance = repairCostMap.get(a.assetId) || 0;

      const isAged = ageYears >= 5;
      const isHeavilyDepreciated = depreciatedPercent >= 80;

      if (isAged || isHeavilyDepreciated) {
        // Estimated replacement budget: inflation-adjusted 110% of original purchase value (or 0 if unvalued)
        const estimatedCapexGhs = originalCost > 0 ? parseFloat((originalCost * 1.1).toFixed(2)) : 0;
        totalEstimatedCapex += estimatedCapexGhs;

        const reasons: string[] = [];
        if (isHeavilyDepreciated) reasons.push(`${depreciatedPercent}% depreciated`);
        if (isAged) reasons.push(`${ageYears} yrs in service`);

        replacementForecast.push({
          assetId: a.assetId,
          assetName: a.name,
          categoryName: a.categoryName || 'N/A',
          stationName: a.stationName || 'N/A',
          ageYears,
          depreciatedPercent,
          originalCost,
          netBookValue,
          cumulativeMaintenance: parseFloat(cumulativeMaintenance.toFixed(2)),
          estimatedCapexGhs,
          triggerReason: reasons.join(' & '),
        });
      }
    }

    complianceItems.sort((a, b) => a.daysRemaining - b.daysRemaining);
    replacementForecast.sort((a, b) => b.estimatedCapexGhs - a.estimatedCapexGhs || b.ageYears - a.ageYears);

    // Combined flat tabular rows for unified CSV/Excel/PDF exports
    const exportRows = [
      ...complianceItems.map((c) => ({
        section: 'Compliance Expiry',
        assetId: c.assetId,
        name: c.assetName,
        categoryName: c.categoryName,
        stationName: c.stationName,
        detail: `${c.complianceType} — ${c.expiryDate}`,
        status: c.urgency,
        metric: c.daysRemaining < 0 ? `${Math.abs(c.daysRemaining)}d overdue` : `${c.daysRemaining}d left`,
      })),
      ...replacementForecast.map((r) => ({
        section: 'Replacement Forecast',
        assetId: r.assetId,
        name: r.assetName,
        categoryName: r.categoryName,
        stationName: r.stationName,
        detail: r.triggerReason,
        status: r.depreciatedPercent >= 100 ? 'Fully Depreciated' : 'Due for Replacement',
        metric: r.estimatedCapexGhs > 0 ? `Est. CapEx GHS ${r.estimatedCapexGhs.toLocaleString()}` : 'Unvalued',
      })),
    ];

    return NextResponse.json({
      data: exportRows,
      complianceItems,
      replacementForecast,
      summary: {
        expiredCompliance: expiredCount,
        expiringWithin30Days: expiringSoonCount,
        trackedComplianceRecords: complianceItems.length,
        assetsDueForReplacement: replacementForecast.length,
        estimatedReplacementCapex: `GHS ${totalEstimatedCapex.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Fetch compliance & replacement report error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: message }, { status: 500 });
  }
}
