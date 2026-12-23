import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/db';
import { assets, assetCategories, assetSubcategories, regions, stations, departments, employees, assetHistory, notifications, subLocations } from '@/db/schema';
import { eq, and, or, like, sql, count as countFn, inArray, isNotNull, isNull, ne } from 'drizzle-orm';
import {
  verifyAuth,
  getScopeWhere,
  isInCallerScope,
  clampPagination,
  unauthorizedResponse,
  forbiddenResponse,
} from '@/lib/auth-helper';
import { logAudit } from '@/lib/audit-helper';
import { ensureSchema } from '@/lib/ensureSchema';
import { generateAssetId } from '@/lib/asset-id';

const optionalDateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
  .or(z.literal(''))
  .optional()
  .nullable();

const createAssetSchema = z.object({
  name: z.string().min(1),
  categoryId: z.number().int().positive(),
  subcategoryId: z.number().int().positive(),
  brand: z.string().optional().nullable(),
  model: z.string().optional().nullable(),
  serialNumber: z.string().min(1),
  licensePlate: z.string().optional().nullable(),
  engineNumber: z.string().optional().nullable(),
  purchaseValue: z.union([z.string(), z.number()]).optional().nullable(),
  description: z.string().optional().nullable(),
  regionId: z.number().int().positive(),
  stationId: z.number().int().positive(),
  departmentId: z.number().int().positive(),
  subLocation: z.string().max(120).optional().nullable(),
  oldAssetId: z.string().max(100).optional().nullable(),
  assignedEmployeeId: z.number().int().positive().optional().nullable(),
  acquisitionDate: z.string(),
  warrantyExpiry: optionalDateStr,
  insuranceExpiry: optionalDateStr,
  roadworthyExpiry: optionalDateStr,
  calibrationDueDate: optionalDateStr,
});

function normalizeDateField(val: string | null | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  return trimmed ? trimmed : null;
}

export async function GET(req: NextRequest) {
  try {
    await ensureSchema();
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search');
    const status = searchParams.get('status') as 'Active' | 'Under_Maintenance' | 'Damaged' | 'Obsolete' | 'Auctioned' | null;
    const categoryId = searchParams.get('categoryId');
    const subcategoryId = searchParams.get('subcategoryId');
    const regionId = searchParams.get('regionId');
    const stationId = searchParams.get('stationId');
    const departmentId = searchParams.get('departmentId');
    const subLocation = searchParams.get('subLocation')?.trim();
    const hasOldId = searchParams.get('hasOldId');
    const ids = searchParams.get('ids');
    const { page, limit, offset } = clampPagination(searchParams.get('page'), searchParams.get('limit'), 50, 500);

    // Apply role-based visibility scoping
    const scope = getScopeWhere(caller);

    const conditions = [];

    if (scope.regionId) conditions.push(eq(assets.regionId, scope.regionId));
    if (scope.stationId) conditions.push(eq(assets.stationId, scope.stationId));

    if (ids) {
      const idList = ids.split(',').filter(Boolean);
      if (idList.length > 0) {
        conditions.push(inArray(assets.assetId, idList));
      }
    }
    if (status) conditions.push(eq(assets.status, status));
    if (categoryId) conditions.push(eq(assets.categoryId, parseInt(categoryId, 10)));
    if (subcategoryId) conditions.push(eq(assets.subcategoryId, parseInt(subcategoryId, 10)));
    if (regionId && !scope.regionId) conditions.push(eq(assets.regionId, parseInt(regionId, 10)));
    if (stationId && !scope.stationId) conditions.push(eq(assets.stationId, parseInt(stationId, 10)));
    if (departmentId) conditions.push(eq(assets.departmentId, parseInt(departmentId, 10)));
    if (subLocation) conditions.push(like(assets.subLocation, `%${subLocation}%`));
    if (hasOldId === 'with') {
      conditions.push(and(isNotNull(assets.oldAssetId), ne(assets.oldAssetId, '')));
    } else if (hasOldId === 'without') {
      conditions.push(or(isNull(assets.oldAssetId), eq(assets.oldAssetId, '')));
    }

    if (search) {
      const term = `%${search}%`;
      conditions.push(
        or(
          like(assets.assetId, term),
          like(assets.oldAssetId, term),
          like(assets.name, term),
          like(assets.serialNumber, term),
          like(assets.licensePlate, term),
          like(assets.engineNumber, term),
          like(employees.name, term),
          like(stations.name, term),
          like(departments.name, term),
          like(regions.name, term)
        )
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const dataQuery = db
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
      .where(whereClause)
      .orderBy(sql`${assets.createdAt} DESC`)
      .limit(limit)
      .offset(offset);

    const countQuery = db
      .select({ value: countFn() })
      .from(assets)
      .leftJoin(regions, eq(assets.regionId, regions.id))
      .leftJoin(stations, eq(assets.stationId, stations.id))
      .leftJoin(departments, eq(assets.departmentId, departments.id))
      .leftJoin(employees, eq(assets.assignedEmployeeId, employees.id))
      .where(whereClause);

    const [rows, totalResult] = await Promise.all([dataQuery, countQuery]);
    const total = totalResult[0]?.value || 0;

    return NextResponse.json({
      data: rows,
      total,
      page,
      limit,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Fetch assets error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureSchema();
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();
    if (caller.role !== 'Super Admin' && caller.role !== 'Asset Officer') {
      return forbiddenResponse('Only Super Admins and Asset Officers can register new assets');
    }

    const body = await req.json();
    const parsed = createAssetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: 'Validation failed', errors: parsed.error.errors }, { status: 400 });
    }

    const { categoryId, acquisitionDate, warrantyExpiry, insuranceExpiry, roadworthyExpiry, calibrationDueDate, ...rest } = parsed.data;

    // Enforce caller's region/station scope on creation
    if (!isInCallerScope(caller, { regionId: rest.regionId, stationId: rest.stationId })) {
      return forbiddenResponse('You can only register assets within your assigned region/station scope');
    }

    // Validate station belongs to selected region
    const [stationRow] = await db
      .select({ id: stations.id, regionId: stations.regionId })
      .from(stations)
      .where(eq(stations.id, rest.stationId))
      .limit(1);
    if (!stationRow || stationRow.regionId !== rest.regionId) {
      return NextResponse.json({ message: 'Selected station does not belong to the selected region' }, { status: 400 });
    }

    // Fetch category, subcategory, and station for ID generation
    const [[cat], [subcat], [station]] = await Promise.all([
      db.select().from(assetCategories).where(eq(assetCategories.id, categoryId)).limit(1),
      db.select().from(assetSubcategories).where(eq(assetSubcategories.id, rest.subcategoryId)).limit(1),
      db.select().from(stations).where(eq(stations.id, rest.stationId)).limit(1),
    ]);
    if (!cat) {
      return NextResponse.json({ message: 'Invalid category selected' }, { status: 400 });
    }
    if (!subcat) {
      return NextResponse.json({ message: 'Invalid subcategory selected' }, { status: 400 });
    }
    if (!station) {
      return NextResponse.json({ message: 'Invalid station selected' }, { status: 400 });
    }

    try {
      const result = await db.transaction(async (tx) => {
        const assetId = await generateAssetId(tx, {
          stationCode: station.code,
          stationName: station.name,
          categoryCode: cat.code,
          categoryName: cat.name,
          subcategoryCode: subcat.code,
          subcategoryName: subcat.name,
          acquisitionDate,
        });
        const rawPv = rest.purchaseValue != null ? String(rest.purchaseValue).trim() : '';
        const normalizedPurchaseValue =
          rawPv !== '' && Number.isFinite(Number(rawPv)) ? Number(rawPv).toFixed(2) : null;
        const normalizedSubLocation = rest.subLocation?.trim() || null;
        const normalizedOldAssetId = rest.oldAssetId?.trim() || null;

        await tx.insert(assets).values({
          assetId,
          categoryId,
          acquisitionDate: new Date(acquisitionDate),
          warrantyExpiry: normalizeDateField(warrantyExpiry),
          insuranceExpiry: normalizeDateField(insuranceExpiry),
          roadworthyExpiry: normalizeDateField(roadworthyExpiry),
          calibrationDueDate: normalizeDateField(calibrationDueDate),
          ...rest,
          oldAssetId: normalizedOldAssetId,
          subLocation: normalizedSubLocation,
          purchaseValue: normalizedPurchaseValue,
          assignedEmployeeId: rest.assignedEmployeeId ?? null,
          status: 'Active',
        });

        if (normalizedSubLocation) {
          await tx
            .insert(subLocations)
            .values({
              name: normalizedSubLocation,
              stationId: rest.stationId,
              departmentId: rest.departmentId,
            })
            .onDuplicateKeyUpdate({ set: { name: normalizedSubLocation } });
        }

        await tx.insert(assetHistory).values({
          assetId,
          actionType: 'Created',
          description: 'Asset registered in the system',
          userId: caller.sub,
        });

        await tx.insert(notifications).values({
          type: 'NewAsset',
          message: `New asset ${rest.name} (${assetId}) registered`,
          assetId,
        });

        return { assetId };
      });

      await logAudit('Registered Asset', caller.sub, req, result.assetId);
      return NextResponse.json({ assetId: result.assetId, success: true }, { status: 201 });
    } catch (dbErr: any) {
      const code = dbErr?.code || dbErr?.cause?.code;
      const msg = String(dbErr?.sqlMessage || dbErr?.cause?.sqlMessage || dbErr?.message || '');
      if (code === 'ER_DUP_ENTRY') {
        if (msg.toLowerCase().includes('serial_number')) {
          return NextResponse.json({ message: 'Asset serial number already exists' }, { status: 409 });
        }
        if (msg.toLowerCase().includes('primary') || msg.toLowerCase().includes('asset_id')) {
          return NextResponse.json({ message: 'Generated Asset ID collided with an existing record. Please retry.' }, { status: 409 });
        }
        return NextResponse.json({ message: 'Duplicate entry detected while creating asset' }, { status: 409 });
      }
      throw dbErr;
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Create asset error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: message }, { status: 500 });
  }
}
