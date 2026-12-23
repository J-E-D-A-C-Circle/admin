import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/db';
import {
  assets,
  assetCategories,
  assetSubcategories,
  regions,
  stations,
  departments,
  subLocations,
  employees,
  assetHistory,
  notifications,
} from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import {
  verifyAuth,
  hasPermission,
  getScopeWhere,
  isInCallerScope,
  unauthorizedResponse,
  forbiddenResponse,
} from '@/lib/auth-helper';
import { logAudit } from '@/lib/audit-helper';
import { ensureSchema } from '@/lib/ensureSchema';
import { decodeAssetIdParam } from '@/lib/utils';

const optionalDateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
  .or(z.literal(''))
  .optional()
  .nullable();

const updateAssetSchema = z.object({
  name: z.string().min(1),
  brand: z.string().optional().nullable(),
  model: z.string().optional().nullable(),
  serialNumber: z.string().min(1),
  licensePlate: z.string().optional().nullable(),
  engineNumber: z.string().optional().nullable(),
  purchaseValue: z.union([z.string(), z.number()]).optional().nullable(),
  description: z.string().optional().nullable(),
  status: z.enum(['Active', 'Under_Maintenance', 'Damaged', 'Obsolete', 'Auctioned']),
  subLocation: z.string().max(120).optional().nullable(),
  oldAssetId: z.string().max(100).optional().nullable(),
  assignedEmployeeId: z.number().int().positive().optional().nullable(),
  warrantyExpiry: optionalDateStr,
  insuranceExpiry: optionalDateStr,
  roadworthyExpiry: optionalDateStr,
  calibrationDueDate: optionalDateStr,
});

function normalizeDateField(val: string | null | undefined): string | null | undefined {
  if (val === undefined) return undefined;
  if (!val) return null;
  const trimmed = val.trim();
  return trimmed ? trimmed : null;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await ensureSchema();
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    const { id: rawAssetId } = await params;
    const assetId = decodeAssetIdParam(rawAssetId);

    const scope = getScopeWhere(caller);
    const conditions = [eq(assets.assetId, assetId)];
    if (scope.regionId) conditions.push(eq(assets.regionId, scope.regionId));
    if (scope.stationId) conditions.push(eq(assets.stationId, scope.stationId));

    const rows = await db
      .select({
        assetId: assets.assetId,
        oldAssetId: assets.oldAssetId,
        name: assets.name,
        brand: assets.brand,
        model: assets.model,
        serialNumber: assets.serialNumber,
        licensePlate: assets.licensePlate,
        engineNumber: assets.engineNumber,
        purchaseValue: assets.purchaseValue,
        status: assets.status,
        acquisitionDate: assets.acquisitionDate,
        warrantyExpiry: assets.warrantyExpiry,
        insuranceExpiry: assets.insuranceExpiry,
        roadworthyExpiry: assets.roadworthyExpiry,
        calibrationDueDate: assets.calibrationDueDate,
        createdAt: assets.createdAt,
        updatedAt: assets.updatedAt,
        lastVerificationDate: assets.lastVerificationDate,
        description: assets.description,
        categoryId: assets.categoryId,
        categoryName: assetCategories.name,
        subcategoryId: assets.subcategoryId,
        subcategoryName: assetSubcategories.name,
        regionId: assets.regionId,
        regionName: regions.name,
        stationId: assets.stationId,
        stationName: stations.name,
        departmentId: assets.departmentId,
        departmentName: departments.name,
        subLocation: assets.subLocation,
        assignedEmployeeId: assets.assignedEmployeeId,
        assignedEmployeeName: employees.name,
        assignedEmployeeIdCode: employees.employeeId,
      })
      .from(assets)
      .leftJoin(assetCategories, eq(assets.categoryId, assetCategories.id))
      .leftJoin(assetSubcategories, eq(assets.subcategoryId, assetSubcategories.id))
      .leftJoin(regions, eq(assets.regionId, regions.id))
      .leftJoin(stations, eq(assets.stationId, stations.id))
      .leftJoin(departments, eq(assets.departmentId, departments.id))
      .leftJoin(employees, eq(assets.assignedEmployeeId, employees.id))
      .where(and(...conditions))
      .limit(1);

    const asset = rows[0];
    if (!asset) {
      return NextResponse.json({ message: 'Asset not found or access restricted' }, { status: 404 });
    }

    return NextResponse.json(asset);
  } catch (err: any) {
    console.error('Fetch asset details error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await ensureSchema();
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();
    if (!(await hasPermission(caller, 'assets.edit'))) {
      return forbiddenResponse('Permission denied: your account cannot update assets');
    }

    const { id: rawAssetId } = await params;
    const assetId = decodeAssetIdParam(rawAssetId);
    const body = await req.json();
    const parsed = updateAssetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: 'Validation failed', errors: parsed.error.errors }, { status: 400 });
    }

    const {
      status,
      assignedEmployeeId,
      warrantyExpiry,
      insuranceExpiry,
      roadworthyExpiry,
      calibrationDueDate,
      ...rest
    } = parsed.data;

    const [existing] = await db.select().from(assets).where(eq(assets.assetId, assetId)).limit(1);
    if (!existing) {
      return NextResponse.json({ message: 'Asset not found' }, { status: 404 });
    }

    if (!isInCallerScope(caller, { regionId: existing.regionId, stationId: existing.stationId })) {
      return forbiddenResponse('Asset is outside your assigned region/station scope');
    }

    // Block non-Super Admin from setting status to Obsolete or Auctioned directly
    if (
      caller.role !== 'Super Admin' &&
      (status === 'Obsolete' || status === 'Auctioned') &&
      existing.status !== status
    ) {
      return forbiddenResponse('Only Super Admins can mark assets as Obsolete or Auctioned');
    }

    const rawPv = rest.purchaseValue != null ? String(rest.purchaseValue).trim() : '';
    const normalizedPurchaseValue =
      rawPv !== '' && Number.isFinite(Number(rawPv)) ? Number(rawPv).toFixed(2) : null;

    const normWarranty = normalizeDateField(warrantyExpiry);
    const normInsurance = normalizeDateField(insuranceExpiry);
    const normRoadworthy = normalizeDateField(roadworthyExpiry);
    const normCalibration = normalizeDateField(calibrationDueDate);

    try {
      const updated = await db.transaction(async (tx) => {
        const normalizedSubLocation = rest.subLocation?.trim() || null;
        const normalizedOldAssetId = rest.oldAssetId !== undefined ? (rest.oldAssetId?.trim() || null) : undefined;
        const updateSet: Record<string, any> = {
          ...rest,
          subLocation: normalizedSubLocation,
          purchaseValue: normalizedPurchaseValue,
          status,
          assignedEmployeeId: assignedEmployeeId ?? null,
          updatedAt: new Date(),
        };
        if (normalizedOldAssetId !== undefined) updateSet.oldAssetId = normalizedOldAssetId;
        if (normWarranty !== undefined) updateSet.warrantyExpiry = normWarranty;
        if (normInsurance !== undefined) updateSet.insuranceExpiry = normInsurance;
        if (normRoadworthy !== undefined) updateSet.roadworthyExpiry = normRoadworthy;
        if (normCalibration !== undefined) updateSet.calibrationDueDate = normCalibration;

        await tx.update(assets).set(updateSet).where(eq(assets.assetId, assetId));

        if (normalizedSubLocation) {
          await tx
            .insert(subLocations)
            .values({
              name: normalizedSubLocation,
              stationId: existing.stationId,
              departmentId: existing.departmentId,
            })
            .onDuplicateKeyUpdate({ set: { name: normalizedSubLocation } });
        }

        const changes: string[] = [];

        if (existing.status !== status) {
          changes.push(`Status updated from '${existing.status}' to '${status}'`);
          if (status === 'Damaged') {
            await tx.insert(notifications).values({
              type: 'AssetUpdated',
              message: `Asset ${rest.name} (${assetId}) marked as ${status}`,
              assetId,
            });
          }
        }

        if (existing.assignedEmployeeId !== (assignedEmployeeId ?? null)) {
          let oldName = 'Unassigned';
          let newName = 'Unassigned';
          if (existing.assignedEmployeeId) {
            const [emp] = await tx.select().from(employees).where(eq(employees.id, existing.assignedEmployeeId)).limit(1);
            if (emp) oldName = emp.name;
          }
          if (assignedEmployeeId) {
            const [emp] = await tx.select().from(employees).where(eq(employees.id, assignedEmployeeId)).limit(1);
            if (emp) newName = emp.name;
          }
          changes.push(`Assigned Employee updated from '${oldName}' to '${newName}'`);
        }

        if (existing.name !== rest.name) {
          changes.push(`Name updated from '${existing.name}' to '${rest.name}'`);
        }
        if ((existing.brand || '') !== (rest.brand || '')) {
          changes.push(`Brand updated from '${existing.brand || 'N/A'}' to '${rest.brand || 'N/A'}'`);
        }
        if ((existing.model || '') !== (rest.model || '')) {
          changes.push(`Model updated from '${existing.model || 'N/A'}' to '${rest.model || 'N/A'}'`);
        }
        if (existing.serialNumber !== rest.serialNumber) {
          changes.push(`Serial Number updated from '${existing.serialNumber}' to '${rest.serialNumber}'`);
        }
        if ((existing.licensePlate || '') !== (rest.licensePlate || '')) {
          changes.push(`License Plate updated from '${existing.licensePlate || 'N/A'}' to '${rest.licensePlate || 'N/A'}'`);
        }
        if ((existing.engineNumber || '') !== (rest.engineNumber || '')) {
          changes.push(`Engine Number updated from '${existing.engineNumber || 'N/A'}' to '${rest.engineNumber || 'N/A'}'`);
        }
        if (rest.subLocation !== undefined && (existing.subLocation || '') !== (rest.subLocation || '')) {
          changes.push(`Sub-Location updated from '${existing.subLocation || 'N/A'}' to '${rest.subLocation || 'N/A'}'`);
        }

        // Proper numeric comparison for purchaseValue
        const oldPvNum = existing.purchaseValue != null ? Number(existing.purchaseValue) : null;
        const newPvNum = normalizedPurchaseValue != null ? Number(normalizedPurchaseValue) : null;
        if (oldPvNum !== newPvNum) {
          changes.push(
            `Purchase Value updated from '${oldPvNum != null ? `GHS ${oldPvNum.toFixed(2)}` : 'N/A'}' to '${newPvNum != null ? `GHS ${newPvNum.toFixed(2)}` : 'N/A'}'`
          );
        }

        if ((existing.description || '') !== (rest.description || '')) {
          changes.push(`Description updated from '${existing.description || 'N/A'}' to '${rest.description || 'N/A'}'`);
        }
        if (normWarranty !== undefined && (existing.warrantyExpiry || null) !== normWarranty) {
          changes.push(`Warranty Expiry updated from '${existing.warrantyExpiry || 'N/A'}' to '${normWarranty || 'N/A'}'`);
        }
        if (normInsurance !== undefined && (existing.insuranceExpiry || null) !== normInsurance) {
          changes.push(`Insurance Expiry updated from '${existing.insuranceExpiry || 'N/A'}' to '${normInsurance || 'N/A'}'`);
        }
        if (normRoadworthy !== undefined && (existing.roadworthyExpiry || null) !== normRoadworthy) {
          changes.push(`Roadworthy Expiry updated from '${existing.roadworthyExpiry || 'N/A'}' to '${normRoadworthy || 'N/A'}'`);
        }
        if (normCalibration !== undefined && (existing.calibrationDueDate || null) !== normCalibration) {
          changes.push(`Calibration Due Date updated from '${existing.calibrationDueDate || 'N/A'}' to '${normCalibration || 'N/A'}'`);
        }

        if (changes.length > 0) {
          const isOnlyStatus = changes.length === 1 && changes[0].startsWith('Status updated');
          const actionType = isOnlyStatus ? ('StatusChange' as const) : ('Updated' as const);
          await tx.insert(assetHistory).values({
            assetId,
            actionType,
            description: changes.join('; '),
            userId: caller.sub,
          });
        } else {
          await tx.insert(assetHistory).values({
            assetId,
            actionType: 'Updated' as const,
            description: 'Asset details updated',
            userId: caller.sub,
          });
        }

        return { assetId };
      });

      await logAudit('Updated Asset', caller.sub, req, assetId);
      return NextResponse.json({ assetId: updated.assetId, success: true });
    } catch (dbErr: any) {
      const code = dbErr?.code || dbErr?.cause?.code;
      if (code === 'ER_DUP_ENTRY') {
        return NextResponse.json({ message: 'Serial number already exists on another asset' }, { status: 409 });
      }
      throw dbErr;
    }
  } catch (err: any) {
    console.error('Update asset error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();
    if (!(await hasPermission(caller, 'assets.delete'))) {
      return forbiddenResponse('Permission denied: your account cannot delete assets');
    }

    const { id: rawAssetId } = await params;
    const assetId = decodeAssetIdParam(rawAssetId);

    const [existing] = await db.select().from(assets).where(eq(assets.assetId, assetId)).limit(1);
    if (!existing) {
      return NextResponse.json({ message: 'Asset not found' }, { status: 404 });
    }

    await db.delete(assets).where(eq(assets.assetId, assetId));
    await logAudit('Deleted Asset', caller.sub, req, assetId);

    return NextResponse.json({ success: true, message: `Asset ${assetId} deleted successfully` });
  } catch (err: any) {
    console.error('Delete asset error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}
