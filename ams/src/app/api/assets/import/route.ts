import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { assets, assetHistory, auditLogs } from '@/db/schema';
import { verifyAuth, isInCallerScope, extractClientIp } from '@/lib/auth-helper';
import { inArray, or, like, sql } from 'drizzle-orm';
import { ensureSchema } from '@/lib/ensureSchema';

const VALID_STATUSES = new Set(['Active', 'Under_Maintenance', 'Damaged', 'Obsolete', 'Auctioned']);

function parseOptionalDate(val: unknown): string | null {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().split('T')[0];
}

export async function POST(req: NextRequest) {
  try {
    await ensureSchema();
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

    const [categories, subcategories, regions, stations, departments, employees] = await Promise.all([
      db.query.assetCategories.findMany(),
      db.query.assetSubcategories.findMany(),
      db.query.regions.findMany(),
      db.query.stations.findMany(),
      db.query.departments.findMany(),
      db.query.employees.findMany(),
    ]);

    const categoryMap = new Map(categories.map((c) => [c.name.toLowerCase(), { id: c.id, code: c.code }]));
    const subcategoryMap = new Map(subcategories.map((s) => [`${s.categoryId}-${s.name.toLowerCase()}`, s.id]));
    const regionMap = new Map(regions.map((r) => [r.name.toLowerCase(), r.id]));
    const stationMap = new Map(stations.map((s) => [`${s.regionId}-${s.name.toLowerCase()}`, s.id]));
    const departmentMap = new Map(departments.map((d) => [d.name.toLowerCase(), d.id]));
    const employeeMap = new Map(employees.map((e) => [e.employeeId.toLowerCase(), e.id]));

    const errors: string[] = [];
    const preparedRows: Array<{
      explicitAssetId: string | null;
      catCode: string;
      payload: Record<string, any>;
    }> = [];

    const serialNumbersToCheck = items
      .map((item) => (item?.serialNumber ? String(item.serialNumber).trim() : ''))
      .filter(Boolean);
    const assetIdsToCheck = items
      .map((item) => (item?.assetId ? String(item.assetId).trim() : ''))
      .filter(Boolean);

    const dupConditions = [];
    if (serialNumbersToCheck.length > 0) dupConditions.push(inArray(assets.serialNumber, serialNumbersToCheck));
    if (assetIdsToCheck.length > 0) dupConditions.push(inArray(assets.assetId, assetIdsToCheck));

    const existingAssets =
      dupConditions.length > 0
        ? await db
            .select({ assetId: assets.assetId, serialNumber: assets.serialNumber })
            .from(assets)
            .where(dupConditions.length === 1 ? dupConditions[0] : or(...dupConditions))
        : [];

    const existingSerials = new Set(existingAssets.map((a) => a.serialNumber.toLowerCase()));
    const existingIds = new Set(existingAssets.map((a) => a.assetId.toLowerCase()));
    const seenCsvSerials = new Set<string>();
    const seenCsvIds = new Set<string>();

    for (let i = 0; i < items.length; i++) {
      const row = items[i] || {};
      const rowNum = i + 1;

      const name = String(row.name || '').trim();
      const serialNumber = String(row.serialNumber || '').trim();
      const rawAssetId = String(row.assetId || '').trim();
      const category = String(row.category || '').trim();
      const subcategory = String(row.subcategory || '').trim();
      const region = String(row.region || '').trim();
      const station = String(row.station || '').trim();
      const department = String(row.department || '').trim();

      if (!name) {
        errors.push(`Row ${rowNum}: Name is required`);
        continue;
      }
      if (!serialNumber) {
        errors.push(`Row ${rowNum}: Serial Number is required`);
        continue;
      }
      if (!category) {
        errors.push(`Row ${rowNum}: Category is required`);
        continue;
      }
      if (!subcategory) {
        errors.push(`Row ${rowNum}: Subcategory is required`);
        continue;
      }
      if (!region) {
        errors.push(`Row ${rowNum}: Region is required`);
        continue;
      }
      if (!station) {
        errors.push(`Row ${rowNum}: Station is required`);
        continue;
      }
      if (!department) {
        errors.push(`Row ${rowNum}: Department is required`);
        continue;
      }

      // Check duplicates within CSV AND in database
      const serialLower = serialNumber.toLowerCase();
      if (seenCsvSerials.has(serialLower)) {
        errors.push(`Row ${rowNum}: Duplicate serial number "${serialNumber}" inside CSV`);
        continue;
      }
      seenCsvSerials.add(serialLower);

      if (existingSerials.has(serialLower)) {
        errors.push(`Row ${rowNum}: Serial number "${serialNumber}" already exists in database`);
        continue;
      }

      if (rawAssetId) {
        if (/\s/.test(rawAssetId)) {
          errors.push(`Row ${rowNum}: Asset ID "${rawAssetId}" must not contain spaces`);
          continue;
        }
        const idLower = rawAssetId.toLowerCase();
        if (seenCsvIds.has(idLower)) {
          errors.push(`Row ${rowNum}: Duplicate Asset ID "${rawAssetId}" inside CSV`);
          continue;
        }
        seenCsvIds.add(idLower);

        if (existingIds.has(idLower)) {
          errors.push(`Row ${rowNum}: Asset ID "${rawAssetId}" already exists in database`);
          continue;
        }
      }

      const catEntry = categoryMap.get(category.toLowerCase());
      if (!catEntry) {
        errors.push(`Row ${rowNum}: Category "${category}" not found`);
        continue;
      }

      const subcatId = subcategoryMap.get(`${catEntry.id}-${subcategory.toLowerCase()}`);
      if (!subcatId) {
        errors.push(`Row ${rowNum}: Subcategory "${subcategory}" not found for category "${category}"`);
        continue;
      }

      const regId = regionMap.get(region.toLowerCase());
      if (!regId) {
        errors.push(`Row ${rowNum}: Region "${region}" not found`);
        continue;
      }

      const statId = stationMap.get(`${regId}-${station.toLowerCase()}`);
      if (!statId) {
        errors.push(`Row ${rowNum}: Station "${station}" not found in region "${region}"`);
        continue;
      }

      if (!isInCallerScope(user, { regionId: regId, stationId: statId })) {
        errors.push(`Row ${rowNum}: Location "${station}, ${region}" is outside your assigned region/station scope`);
        continue;
      }

      const deptId = departmentMap.get(department.toLowerCase());
      if (!deptId) {
        errors.push(`Row ${rowNum}: Department "${department}" not found`);
        continue;
      }

      let empId: number | null = null;
      if (row.assignedEmployeeId && String(row.assignedEmployeeId).trim()) {
        const empCode = String(row.assignedEmployeeId).trim();
        const emp = employeeMap.get(empCode.toLowerCase());
        if (!emp) {
          errors.push(`Row ${rowNum}: Employee ID "${empCode}" not found`);
          continue;
        }
        empId = emp;
      }

      // Validate status
      const rawStatus = String(row.status || 'Active').trim().replace(/\s+/g, '_');
      if (!VALID_STATUSES.has(rawStatus)) {
        errors.push(
          `Row ${rowNum}: Invalid status "${row.status}". Allowed: Active, Under_Maintenance, Damaged${user.role === 'Super Admin' ? ', Obsolete, Auctioned' : ''}`
        );
        continue;
      }
      if (user.role !== 'Super Admin' && (rawStatus === 'Obsolete' || rawStatus === 'Auctioned')) {
        errors.push(`Row ${rowNum}: Only Super Admins can import assets with status "${rawStatus}"`);
        continue;
      }

      // Parse purchase value
      let normalizedPurchaseValue: string | null = null;
      if (row.purchaseValue !== undefined && row.purchaseValue !== null && String(row.purchaseValue).trim() !== '') {
        const cleanedPv = String(row.purchaseValue).replace(/[,GHS\s]/gi, '').trim();
        const pvNum = Number(cleanedPv);
        if (!Number.isFinite(pvNum) || pvNum < 0) {
          errors.push(`Row ${rowNum}: Invalid purchaseValue "${row.purchaseValue}"`);
          continue;
        }
        normalizedPurchaseValue = pvNum.toFixed(2);
      }

      // Handle acquisition date
      let acqDate = new Date();
      if (row.acquisitionDate && String(row.acquisitionDate).trim()) {
        const parsedDate = new Date(String(row.acquisitionDate).trim());
        if (Number.isNaN(parsedDate.getTime())) {
          errors.push(`Row ${rowNum}: Invalid acquisitionDate "${row.acquisitionDate}"`);
          continue;
        }
        acqDate = parsedDate;
      }

      const subLocation = row.subLocation ? String(row.subLocation).trim().slice(0, 120) : null;

      preparedRows.push({
        explicitAssetId: rawAssetId || null,
        catCode: catEntry.code.trim().toUpperCase(),
        payload: {
          name,
          categoryId: catEntry.id,
          subcategoryId: subcatId,
          brand: row.brand ? String(row.brand).trim() : null,
          model: row.model ? String(row.model).trim() : null,
          serialNumber,
          licensePlate: row.licensePlate ? String(row.licensePlate).trim() : null,
          engineNumber: row.engineNumber ? String(row.engineNumber).trim() : null,
          purchaseValue: normalizedPurchaseValue,
          description: row.description ? String(row.description).trim() : null,
          regionId: regId,
          stationId: statId,
          departmentId: deptId,
          subLocation,
          assignedEmployeeId: empId,
          status: rawStatus as 'Active' | 'Under_Maintenance' | 'Damaged' | 'Obsolete' | 'Auctioned',
          acquisitionDate: acqDate,
          warrantyExpiry: parseOptionalDate(row.warrantyExpiry),
          insuranceExpiry: parseOptionalDate(row.insuranceExpiry),
          roadworthyExpiry: parseOptionalDate(row.roadworthyExpiry),
          calibrationDueDate: parseOptionalDate(row.calibrationDueDate),
        },
      });
    }

    if (errors.length > 0) {
      return NextResponse.json({ message: 'Validation failed', errors }, { status: 422 });
    }

    await db.transaction(async (tx) => {
      // Cache per-prefix max sequence inside transaction
      const prefixMaxSeq = new Map<string, number>();

      for (const item of preparedRows) {
        let assetId = item.explicitAssetId;
        if (!assetId) {
          const prefix = `DVLA-${item.catCode}-`;
          let currentMax = prefixMaxSeq.get(prefix);
          if (currentMax === undefined) {
            const [maxRow] = await tx
              .select({
                maxSeq: sql<number>`COALESCE(MAX(CAST(SUBSTRING_INDEX(${assets.assetId}, '-', -1) AS UNSIGNED)), 0)`,
              })
              .from(assets)
              .where(like(assets.assetId, `${prefix}%`));
            currentMax = Number(maxRow?.maxSeq || 0);
          }
          let nextSeq = currentMax + 1;
          let candidate = `${prefix}${String(nextSeq).padStart(6, '0')}`;
          while (seenCsvIds.has(candidate.toLowerCase()) || existingIds.has(candidate.toLowerCase())) {
            nextSeq++;
            candidate = `${prefix}${String(nextSeq).padStart(6, '0')}`;
          }
          prefixMaxSeq.set(prefix, nextSeq);
          seenCsvIds.add(candidate.toLowerCase());
          assetId = candidate;
        }

        await tx.insert(assets).values({
          assetId,
          ...item.payload,
        } as any);

        await tx.insert(assetHistory).values({
          assetId,
          actionType: 'Created',
          description: 'Asset created via bulk import',
          userId: user.sub,
        });
      }

      await tx.insert(auditLogs).values({
        action: 'Bulk Asset Import',
        userId: user.sub,
        ipAddress: extractClientIp(req),
        affectedRecord: `Imported ${preparedRows.length} assets`,
      });
    });

    return NextResponse.json({
      message: `Successfully imported ${preparedRows.length} assets.`,
      count: preparedRows.length,
    });
  } catch (err: any) {
    console.error('Import error:', err);
    const code = err?.code || err?.cause?.code;
    if (code === 'ER_DUP_ENTRY') {
      return NextResponse.json({ message: 'Duplicate Asset ID or Serial Number detected during import.' }, { status: 409 });
    }
    return NextResponse.json({ message: err.message || 'Internal server error' }, { status: 500 });
  }
}
