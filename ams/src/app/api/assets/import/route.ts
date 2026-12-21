import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { assets, assetHistory, auditLogs } from '@/db/schema';
import { verifyAuth } from '@/lib/auth-helper';
import { generateAssetId } from '@/lib/asset-id';
import { inArray } from 'drizzle-orm';

export async function POST(req: NextRequest) {
  try {
    const user = await verifyAuth(req);
    if (!user) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    if (user.role !== 'Super Admin' && user.role !== 'Asset Officer') {
      return NextResponse.json({ message: 'Forbidden: Insufficient permissions' }, { status: 403 });
    }

    const { items } = await req.json();
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ message: 'Invalid or empty items list' }, { status: 400 });
    }

    // Load all lookup tables for name-to-id resolution
    const [categories, subcategories, regions, stations, departments, employees] = await Promise.all([
      db.query.assetCategories.findMany(),
      db.query.assetSubcategories.findMany(),
      db.query.regions.findMany(),
      db.query.stations.findMany(),
      db.query.departments.findMany(),
      db.query.employees.findMany(),
    ]);

    // Create lookup maps
    const categoryMap = new Map(categories.map((c) => [c.name.toLowerCase(), c]));
    const subcategoryMap = new Map(subcategories.map((s) => [`${s.categoryId}-${s.name.toLowerCase()}`, s]));
    const regionMap = new Map(regions.map((r) => [r.name.toLowerCase(), r.id]));
    const stationMap = new Map(stations.map((s) => [`${s.regionId}-${s.name.toLowerCase()}`, s]));
    const departmentMap = new Map(departments.map((d) => [d.name.toLowerCase(), d.id]));
    const employeeMap = new Map(employees.map((e) => [e.employeeId.toLowerCase(), e.id]));

    const errors: string[] = [];
    type ValidImportAsset = {
      providedAssetId: string | null;
      idMeta: {
        stationCode: string | null;
        stationName: string;
        categoryCode: string;
        categoryName: string;
        subcategoryCode: string;
        subcategoryName: string;
      };
      name: string;
      categoryId: number;
      subcategoryId: number;
      brand: string | null;
      model: string | null;
      serialNumber: string;
      licensePlate: string | null;
      engineNumber: string | null;
      description: string | null;
      regionId: number;
      stationId: number;
      departmentId: number;
      assignedEmployeeId: number | null;
      status: 'Active' | 'Under_Maintenance' | 'Damaged' | 'Obsolete' | 'Auctioned';
      acquisitionDate: Date;
    };
    const validAssets: ValidImportAsset[] = [];

    // Pre-fetch existing serial numbers and asset IDs to check for duplicates
    const serialNumbersToCheck = items.map((item) => item.serialNumber).filter(Boolean);
    const assetIdsToCheck = items.map((item) => item.assetId).filter(Boolean);

    const existingAssets = (serialNumbersToCheck.length > 0 || assetIdsToCheck.length > 0)
      ? await db.select().from(assets).where(
          inArray(assets.serialNumber, serialNumbersToCheck)
        )
      : [];

    const existingSerials = new Set(existingAssets.map((a) => a.serialNumber.toLowerCase()));
    const existingIds = new Set(existingAssets.map((a) => a.assetId.toLowerCase()));

    for (let i = 0; i < items.length; i++) {
      const row = items[i];
      const rowNum = i + 1;

      if (!row.name) {
        errors.push(`Row ${rowNum}: Name is required`);
        continue;
      }
      if (!row.serialNumber) {
        errors.push(`Row ${rowNum}: Serial Number is required`);
        continue;
      }
      if (!row.category) {
        errors.push(`Row ${rowNum}: Category is required`);
        continue;
      }
      if (!row.subcategory) {
        errors.push(`Row ${rowNum}: Subcategory is required`);
        continue;
      }
      if (!row.region) {
        errors.push(`Row ${rowNum}: Region is required`);
        continue;
      }
      if (!row.station) {
        errors.push(`Row ${rowNum}: Station is required`);
        continue;
      }
      if (!row.department) {
        errors.push(`Row ${rowNum}: Department is required`);
        continue;
      }

      // Check duplicates in database
      if (existingSerials.has(row.serialNumber.toLowerCase())) {
        errors.push(`Row ${rowNum}: Serial number "${row.serialNumber}" already exists in database`);
        continue;
      }
      if (row.assetId && existingIds.has(row.assetId.toLowerCase())) {
        errors.push(`Row ${rowNum}: Asset ID "${row.assetId}" already exists in database`);
        continue;
      }

      // Resolve IDs
      const cat = categoryMap.get(row.category.toLowerCase());
      if (!cat) {
        errors.push(`Row ${rowNum}: Category "${row.category}" not found`);
        continue;
      }

      const subcat = subcategoryMap.get(`${cat.id}-${row.subcategory.toLowerCase()}`);
      if (!subcat) {
        errors.push(`Row ${rowNum}: Subcategory "${row.subcategory}" not found for category "${row.category}"`);
        continue;
      }

      const regId = regionMap.get(row.region.toLowerCase());
      if (!regId) {
        errors.push(`Row ${rowNum}: Region "${row.region}" not found`);
        continue;
      }

      const stat = stationMap.get(`${regId}-${row.station.toLowerCase()}`);
      if (!stat) {
        errors.push(`Row ${rowNum}: Station "${row.station}" not found in region "${row.region}"`);
        continue;
      }

      const deptId = departmentMap.get(row.department.toLowerCase());
      if (!deptId) {
        errors.push(`Row ${rowNum}: Department "${row.department}" not found`);
        continue;
      }

      let empId: number | null = null;
      if (row.assignedEmployeeId) {
        const emp = employeeMap.get(row.assignedEmployeeId.toLowerCase());
        if (!emp) {
          errors.push(`Row ${rowNum}: Employee ID "${row.assignedEmployeeId}" not found`);
          continue;
        }
        empId = emp;
      }

      // Handle acquisition date
      let acqDate = new Date();
      if (row.acquisitionDate) {
        const parsed = new Date(row.acquisitionDate);
        if (!isNaN(parsed.getTime())) {
          acqDate = parsed;
        }
      }

      validAssets.push({
        providedAssetId: row.assetId ? String(row.assetId).trim() : null,
        idMeta: {
          stationCode: stat.code,
          stationName: stat.name,
          categoryCode: cat.code,
          categoryName: cat.name,
          subcategoryCode: subcat.code,
          subcategoryName: subcat.name,
        },
        name: row.name,
        categoryId: cat.id,
        subcategoryId: subcat.id,
        brand: row.brand || null,
        model: row.model || null,
        serialNumber: row.serialNumber,
        licensePlate: row.licensePlate || null,
        engineNumber: row.engineNumber || null,
        description: row.description || null,
        regionId: regId,
        stationId: stat.id,
        departmentId: deptId,
        assignedEmployeeId: empId,
        status: row.status || 'Active',
        acquisitionDate: acqDate,
      });
    }

    if (errors.length > 0) {
      return NextResponse.json({ message: 'Validation failed', errors }, { status: 422 });
    }

    // Insert all assets in a transaction
    await db.transaction(async (tx) => {
      for (const item of validAssets) {
        const { providedAssetId, idMeta, ...assetValues } = item;
        const assetId = providedAssetId || await generateAssetId(tx, {
          ...idMeta,
          acquisitionDate: assetValues.acquisitionDate,
        });

        await tx.insert(assets).values({
          assetId,
          ...assetValues,
        });

        // Record history
        await tx.insert(assetHistory).values({
          assetId,
          actionType: 'Created',
          description: 'Asset created via bulk import',
          userId: user.sub,
        });
      }

      // Create single audit log entry for bulk import
      await tx.insert(auditLogs).values({
        action: 'Bulk Asset Import',
        userId: user.sub,
        ipAddress: req.headers.get('x-forwarded-for') || '127.0.0.1',
        affectedRecord: `Imported ${validAssets.length} assets`,
      });
    });

    return NextResponse.json({
      message: `Successfully imported ${validAssets.length} assets.`,
      count: validAssets.length,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    console.error('Import error:', err);
    return NextResponse.json({ message }, { status: 500 });
  }
}
