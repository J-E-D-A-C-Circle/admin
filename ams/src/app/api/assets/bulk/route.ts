import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/db';
import { assets, assetHistory, departments } from '@/db/schema';
import { inArray } from 'drizzle-orm';
import { verifyAuth, isInCallerScope, unauthorizedResponse, forbiddenResponse } from '@/lib/auth-helper';
import { logAudit } from '@/lib/audit-helper';

const bulkEditSchema = z.object({
  assetIds: z.array(z.string()).min(1),
  updates: z
    .object({
      departmentId: z.number().int().positive().optional(),
      status: z.enum(['Active', 'Under_Maintenance', 'Damaged', 'Obsolete', 'Auctioned']).optional(),
    })
    .refine((data) => data.departmentId !== undefined || data.status !== undefined, {
      message: 'At least one field to update must be provided',
    }),
});

export async function POST(req: NextRequest) {
  try {
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    if (caller.role !== 'Super Admin' && caller.role !== 'Asset Officer') {
      return forbiddenResponse('Permission denied to batch edit assets');
    }

    const body = await req.json();
    const parsed = bulkEditSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: 'Validation failed', errors: parsed.error.errors }, { status: 400 });
    }

    const { assetIds, updates } = parsed.data;

    // Block non-Super Admin from setting status to Obsolete or Auctioned directly
    if (
      caller.role !== 'Super Admin' &&
      (updates.status === 'Obsolete' || updates.status === 'Auctioned')
    ) {
      return forbiddenResponse('Only Super Admins can bulk-mark assets as Obsolete or Auctioned');
    }

    const existingAssets = await db.select().from(assets).where(inArray(assets.assetId, assetIds));
    if (existingAssets.length === 0) {
      return NextResponse.json({ message: 'No valid assets found' }, { status: 404 });
    }

    // Enforce region/station scope on all selected assets
    const outOfScope = existingAssets.filter(
      (a) => !isInCallerScope(caller, { regionId: a.regionId, stationId: a.stationId })
    );
    if (outOfScope.length > 0) {
      return forbiddenResponse(
        `Cannot batch edit ${outOfScope.length} asset(s) outside your assigned region/station scope`
      );
    }

    const allDepartments = await db.select({ id: departments.id, name: departments.name }).from(departments);
    const deptNameMap = new Map(allDepartments.map((d) => [d.id, d.name]));
    const deptLabel = (id: number) => deptNameMap.get(id) || `Department #${id}`;

    const validAssetIds = existingAssets.map((a) => a.assetId);

    await db.transaction(async (tx) => {
      await tx
        .update(assets)
        .set({ ...updates, updatedAt: new Date() })
        .where(inArray(assets.assetId, validAssetIds));

      const historyRecords = [];
      for (const asset of existingAssets) {
        if (updates.departmentId && updates.departmentId !== asset.departmentId) {
          historyRecords.push({
            assetId: asset.assetId,
            actionType: 'DepartmentChange' as const,
            description: `Batch Edit: Department changed from '${deptLabel(asset.departmentId)}' to '${deptLabel(updates.departmentId)}'`,
            userId: caller.sub,
          });
        }
        if (updates.status && updates.status !== asset.status) {
          historyRecords.push({
            assetId: asset.assetId,
            actionType: 'StatusChange' as const,
            description: `Batch Edit: Status changed from '${asset.status}' to '${updates.status}'`,
            userId: caller.sub,
          });
        }
      }
      if (historyRecords.length > 0) {
        await tx.insert(assetHistory).values(historyRecords);
      }
    });

    await logAudit('Batch Edited Assets', caller.sub, req, `Count: ${existingAssets.length}`);
    return NextResponse.json({ success: true, count: existingAssets.length }, { status: 200 });
  } catch (err: any) {
    console.error('Batch edit asset error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}
