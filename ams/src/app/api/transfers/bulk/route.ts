import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/db';
import { assets, assetTransfers, assetHistory, notifications, regions, stations, departments } from '@/db/schema';
import { eq, inArray } from 'drizzle-orm';
import { verifyAuth, isInCallerScope, unauthorizedResponse, forbiddenResponse } from '@/lib/auth-helper';
import { logAudit } from '@/lib/audit-helper';

const bulkTransferSchema = z.object({
  assetIds: z.array(z.string()).min(1),
  toRegionId: z.number().int().positive(),
  toStationId: z.number().int().positive(),
  toDepartmentId: z.number().int().positive(),
  newEmployeeId: z.number().int().positive().optional().nullable(),
  reason: z.string().min(1),
});

export async function POST(req: NextRequest) {
  try {
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();
    if (caller.role !== 'Super Admin' && caller.role !== 'Asset Officer') {
      return forbiddenResponse('Permission denied to initiate asset transfers');
    }

    const body = await req.json();
    const parsed = bulkTransferSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: 'Validation failed', errors: parsed.error.errors }, { status: 400 });
    }

    const { assetIds, toRegionId, toStationId, toDepartmentId, newEmployeeId, reason } = parsed.data;

    // Validate destination station belongs to destination region
    const [destStation] = await db
      .select({ id: stations.id, regionId: stations.regionId })
      .from(stations)
      .where(eq(stations.id, toStationId))
      .limit(1);
    if (!destStation) {
      return NextResponse.json({ message: 'Destination station not found' }, { status: 400 });
    }
    if (destStation.regionId !== toRegionId) {
      return NextResponse.json(
        { message: 'Destination station does not belong to the selected destination region' },
        { status: 400 }
      );
    }

    const existingAssets = await db.select().from(assets).where(inArray(assets.assetId, assetIds));
    if (existingAssets.length === 0) {
      return NextResponse.json({ message: 'No valid assets found' }, { status: 404 });
    }

    // Scope check on all selected assets
    const outOfScope = existingAssets.filter(
      (a) => !isInCallerScope(caller, { regionId: a.regionId, stationId: a.stationId })
    );
    if (outOfScope.length > 0) {
      return forbiddenResponse(
        `Cannot transfer ${outOfScope.length} asset(s) outside your assigned region/station scope`
      );
    }

    // Block Obsolete or Auctioned assets
    const retired = existingAssets.filter((a) => a.status === 'Obsolete' || a.status === 'Auctioned');
    if (retired.length > 0) {
      return NextResponse.json(
        {
          message: `Cannot transfer Obsolete or Auctioned asset(s): ${retired.map((r) => r.assetId).join(', ')}`,
        },
        { status: 409 }
      );
    }

    const [allRegions, allStations, allDepts] = await Promise.all([
      db.select({ id: regions.id, name: regions.name }).from(regions),
      db.select({ id: stations.id, name: stations.name }).from(stations),
      db.select({ id: departments.id, name: departments.name }).from(departments),
    ]);
    const regName = (id: number | null) => allRegions.find((r) => r.id === id)?.name || `Region #${id}`;
    const staName = (id: number | null) => allStations.find((s) => s.id === id)?.name || `Station #${id}`;
    const deptName = (id: number | null) => allDepts.find((d) => d.id === id)?.name || `Dept #${id}`;
    const now = new Date();

    await db.transaction(async (tx) => {
      for (const asset of existingAssets) {
        const isSameStation = asset.stationId === toStationId;
        const isSameDept = asset.departmentId === toDepartmentId;
        const actionType = !isSameStation
          ? 'StationChange'
          : !isSameDept
            ? 'DepartmentChange'
            : 'EmployeeReassignment';
        const fromSummary = `${regName(asset.regionId)} / ${staName(asset.stationId)} / ${deptName(asset.departmentId)}`;
        const toSummary = `${regName(toRegionId)} / ${staName(toStationId)} / ${deptName(toDepartmentId)}`;

        await tx.insert(assetTransfers).values({
          assetId: asset.assetId,
          fromRegionId: asset.regionId,
          toRegionId,
          fromStationId: asset.stationId,
          toStationId,
          fromDepartmentId: asset.departmentId,
          toDepartmentId,
          previousEmployeeId: asset.assignedEmployeeId,
          newEmployeeId: newEmployeeId ?? null,
          reason,
          transferredByUserId: caller.sub,
          transferDate: now,
          status: 'Approved',
          approvedByUserId: caller.sub,
          approvalDate: now,
        });

        await tx
          .update(assets)
          .set({
            regionId: toRegionId,
            stationId: toStationId,
            departmentId: toDepartmentId,
            assignedEmployeeId: newEmployeeId ?? null,
            updatedAt: now,
          })
          .where(eq(assets.assetId, asset.assetId));

        await tx.insert(assetHistory).values({
          assetId: asset.assetId,
          actionType,
          description: `Bulk transferred by ${caller.username} on ${now.toISOString()}: From [${fromSummary}] → To [${toSummary}]. Reason: ${reason}`,
          userId: caller.sub,
          createdAt: now,
        });

        await tx.insert(notifications).values({
          type: 'AssetTransferred',
          message: `Asset ${asset.name} (${asset.assetId}) transferred by ${caller.username} from ${staName(asset.stationId)} to ${staName(toStationId)}.`,
          assetId: asset.assetId,
        });
      }
    });

    await logAudit(
      'Bulk Transferred Assets',
      caller.sub,
      req,
      `Count: ${existingAssets.length} -> ${staName(toStationId)} (${deptName(toDepartmentId)})`.slice(0, 255)
    );
    return NextResponse.json({ success: true, count: existingAssets.length }, { status: 201 });
  } catch (err: any) {
    console.error('Bulk transfer asset error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}
