import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/db';
import {
  assets,
  assetTransfers,
  assetHistory,
  notifications,
  regions,
  stations,
  departments,
  employees,
  users,
} from '@/db/schema';
import { eq, and, sql, like, or, inArray, desc, count as countFn, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import {
  verifyAuth,
  hasPermission,
  getScopeWhere,
  isInCallerScope,
  clampPagination,
  unauthorizedResponse,
  forbiddenResponse,
} from '@/lib/auth-helper';
import { logAudit } from '@/lib/audit-helper';

const createTransferSchema = z.object({
  assetId: z.string().min(1),
  toRegionId: z.number().int().positive(),
  toStationId: z.number().int().positive(),
  toDepartmentId: z.number().int().positive(),
  newEmployeeId: z.number().int().positive().optional().nullable(),
  reason: z.string().min(1),
});

const fromRegion = alias(regions, 'from_region');
const toRegion = alias(regions, 'to_region');
const fromStation = alias(stations, 'from_station');
const toStation = alias(stations, 'to_station');
const fromDept = alias(departments, 'from_dept');
const toDept = alias(departments, 'to_dept');
const prevEmp = alias(employees, 'prev_emp');
const newEmp = alias(employees, 'new_emp');
const transferUser = alias(users, 'transfer_user');

function selectTransferRows() {
  return db
    .select({
      id: assetTransfers.id,
      assetId: assetTransfers.assetId,
      assetName: assets.name,
      serialNumber: assets.serialNumber,
      transferDate: assetTransfers.transferDate,
      reason: assetTransfers.reason,
      transferredBy: transferUser.name,
      transferredByUsername: transferUser.username,
      fromRegion: fromRegion.name,
      toRegion: toRegion.name,
      fromStation: fromStation.name,
      toStation: toStation.name,
      fromDepartment: fromDept.name,
      toDepartment: toDept.name,
      previousEmployee: prevEmp.name,
      newEmployee: newEmp.name,
      status: assetTransfers.status,
      approvedByUserId: assetTransfers.approvedByUserId,
      approvalDate: assetTransfers.approvalDate,
    })
    .from(assetTransfers)
    .leftJoin(assets, eq(assetTransfers.assetId, assets.assetId))
    .leftJoin(transferUser, eq(assetTransfers.transferredByUserId, transferUser.id))
    .leftJoin(fromRegion, eq(assetTransfers.fromRegionId, fromRegion.id))
    .leftJoin(toRegion, eq(assetTransfers.toRegionId, toRegion.id))
    .leftJoin(fromStation, eq(assetTransfers.fromStationId, fromStation.id))
    .leftJoin(toStation, eq(assetTransfers.toStationId, toStation.id))
    .leftJoin(fromDept, eq(assetTransfers.fromDepartmentId, fromDept.id))
    .leftJoin(toDept, eq(assetTransfers.toDepartmentId, toDept.id))
    .leftJoin(prevEmp, eq(assetTransfers.previousEmployeeId, prevEmp.id))
    .leftJoin(newEmp, eq(assetTransfers.newEmployeeId, newEmp.id));
}

export async function GET(req: NextRequest) {
  try {
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    const { searchParams } = new URL(req.url);
    const { page, limit, offset } = clampPagination(searchParams.get('page'), searchParams.get('limit'), 15, 500);
    const search = searchParams.get('search') || '';
    const scope = getScopeWhere(caller);

    const conditions: Array<SQL | undefined> = [
      sql`${assetTransfers.id} IN (SELECT MAX(id) FROM asset_transfers GROUP BY asset_id)`,
    ];
    if (scope.regionId) {
      conditions.push(
        or(eq(assetTransfers.fromRegionId, scope.regionId), eq(assetTransfers.toRegionId, scope.regionId))
      );
    }
    if (scope.stationId) {
      conditions.push(
        or(eq(assetTransfers.fromStationId, scope.stationId), eq(assetTransfers.toStationId, scope.stationId))
      );
    }
    if (search) {
      const term = `%${search}%`;
      conditions.push(
        or(
          like(assetTransfers.assetId, term),
          like(assets.name, term),
          like(fromStation.name, term),
          like(toStation.name, term)
        )
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, totalResult] = await Promise.all([
      selectTransferRows()
        .where(whereClause)
        .orderBy(sql`${assetTransfers.transferDate} DESC`)
        .limit(limit)
        .offset(offset),
      db
        .select({ value: countFn() })
        .from(assetTransfers)
        .leftJoin(assets, eq(assetTransfers.assetId, assets.assetId))
        .leftJoin(fromStation, eq(assetTransfers.fromStationId, fromStation.id))
        .leftJoin(toStation, eq(assetTransfers.toStationId, toStation.id))
        .where(whereClause),
    ]);

    const assetIds = Array.from(new Set(rows.map((r) => r.assetId)));
    const trailRows =
      assetIds.length > 0
        ? await selectTransferRows()
            .where(inArray(assetTransfers.assetId, assetIds))
            .orderBy(desc(assetTransfers.transferDate), desc(assetTransfers.id))
        : [];

    const trailByAsset = new Map<string, typeof trailRows>();
    for (const tr of trailRows) {
      const list = trailByAsset.get(tr.assetId) ?? [];
      list.push(tr);
      trailByAsset.set(tr.assetId, list);
    }

    const data = rows.map((row) => ({
      ...row,
      trail: trailByAsset.get(row.assetId) ?? [row],
    }));

    return NextResponse.json({ data, total: totalResult[0]?.value || 0, page, limit });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Fetch transfers error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();
    if (!(await hasPermission(caller, 'transfers.manage'))) {
      return forbiddenResponse('Permission denied: your account cannot initiate asset transfers');
    }

    const body = await req.json();
    const parsed = createTransferSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: 'Validation failed', errors: parsed.error.errors }, { status: 400 });
    }

    const { assetId, toRegionId, toStationId, toDepartmentId, newEmployeeId, reason } = parsed.data;

    const [existing] = await db.select().from(assets).where(eq(assets.assetId, assetId)).limit(1);
    if (!existing) {
      return NextResponse.json({ message: 'Asset not found' }, { status: 404 });
    }

    // Scope check: asset must be in caller's assigned region/station
    if (!isInCallerScope(caller, { regionId: existing.regionId, stationId: existing.stationId })) {
      return forbiddenResponse('Cannot transfer an asset outside your assigned region/station scope');
    }

    // Block transfer of Obsolete or Auctioned assets
    if (existing.status === 'Obsolete' || existing.status === 'Auctioned') {
      return NextResponse.json(
        { message: `Cannot transfer asset ${assetId} because its status is ${existing.status}` },
        { status: 409 }
      );
    }

    // Validate toStationId belongs to toRegionId
    const [destStation] = await db
      .select({ id: stations.id, regionId: stations.regionId, name: stations.name })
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

    const [allRegions, allStations, allDepts, allEmps] = await Promise.all([
      db.select({ id: regions.id, name: regions.name }).from(regions),
      db.select({ id: stations.id, name: stations.name }).from(stations),
      db.select({ id: departments.id, name: departments.name }).from(departments),
      db.select({ id: employees.id, name: employees.name }).from(employees),
    ]);
    const regName = (id: number | null) => allRegions.find((r) => r.id === id)?.name || `Region #${id}`;
    const staName = (id: number | null) => allStations.find((s) => s.id === id)?.name || `Station #${id}`;
    const deptName = (id: number | null) => allDepts.find((d) => d.id === id)?.name || `Dept #${id}`;
    const empName = (id: number | null | undefined) =>
      id ? allEmps.find((e) => e.id === id)?.name || `Emp #${id}` : 'Unassigned';

    const now = new Date();
    const isSameStation = existing.stationId === toStationId;
    const isSameDept = existing.departmentId === toDepartmentId;
    const actionType = !isSameStation
      ? 'StationChange'
      : !isSameDept
        ? 'DepartmentChange'
        : 'EmployeeReassignment';

    const fromSummary = `${regName(existing.regionId)} / ${staName(existing.stationId)} / ${deptName(existing.departmentId)} / ${empName(existing.assignedEmployeeId)}`;
    const toSummary = `${regName(toRegionId)} / ${staName(toStationId)} / ${deptName(toDepartmentId)} / ${empName(newEmployeeId ?? null)}`;

    const result = await db.transaction(async (tx) => {
      const [inserted] = await tx.insert(assetTransfers).values({
        assetId,
        fromRegionId: existing.regionId,
        toRegionId,
        fromStationId: existing.stationId,
        toStationId,
        fromDepartmentId: existing.departmentId,
        toDepartmentId,
        previousEmployeeId: existing.assignedEmployeeId,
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
        .where(eq(assets.assetId, assetId));

      await tx.insert(assetHistory).values({
        assetId,
        actionType,
        description: `Transferred by ${caller.username} on ${now.toISOString()}: From [${fromSummary}] → To [${toSummary}]. Reason: ${reason}`,
        userId: caller.sub,
        createdAt: now,
      });

      await tx.insert(notifications).values({
        type: 'AssetTransferred',
        message: `Asset ${existing.name} (${assetId}) transferred by ${caller.username}: From ${staName(existing.stationId)} (${deptName(existing.departmentId)}) → To ${staName(toStationId)} (${deptName(toDepartmentId)}).`,
        assetId,
      });

      return { transferId: inserted.insertId };
    });

    const auditRecord = `${assetId}: From [${fromSummary}] -> To [${toSummary}]`.slice(0, 255);
    await logAudit('Transferred Asset', caller.sub, req, auditRecord);
    return NextResponse.json({ transferId: result.transferId, success: true }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Transfer asset error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: message }, { status: 500 });
  }
}
