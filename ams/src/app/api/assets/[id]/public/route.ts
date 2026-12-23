import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { assets, assetCategories, assetSubcategories, regions, stations, departments } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { ensureSchema } from '@/lib/ensureSchema';
import { decodeAssetIdParam } from '@/lib/utils';

/**
 * Public read-only product info endpoint for QR code scans without login.
 * Intentionally excludes sensitive internal data (purchase value, custodian details,
 * engine numbers, history, maintenance logs, attachments).
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await ensureSchema();
    const { id: rawAssetId } = await params;
    const assetId = decodeAssetIdParam(rawAssetId);

    if (!assetId) {
      return NextResponse.json({ message: 'Asset ID is required' }, { status: 400 });
    }

    const rows = await db
      .select({
        assetId: assets.assetId,
        oldAssetId: assets.oldAssetId,
        name: assets.name,
        brand: assets.brand,
        model: assets.model,
        serialNumber: assets.serialNumber,
        licensePlate: assets.licensePlate,
        status: assets.status,
        acquisitionDate: assets.acquisitionDate,
        lastVerificationDate: assets.lastVerificationDate,
        description: assets.description,
        categoryName: assetCategories.name,
        subcategoryName: assetSubcategories.name,
        regionName: regions.name,
        stationName: stations.name,
        departmentName: departments.name,
        subLocation: assets.subLocation,
      })
      .from(assets)
      .leftJoin(assetCategories, eq(assets.categoryId, assetCategories.id))
      .leftJoin(assetSubcategories, eq(assets.subcategoryId, assetSubcategories.id))
      .leftJoin(regions, eq(assets.regionId, regions.id))
      .leftJoin(stations, eq(assets.stationId, stations.id))
      .leftJoin(departments, eq(assets.departmentId, departments.id))
      .where(eq(assets.assetId, assetId))
      .limit(1);

    const asset = rows[0];
    if (!asset) {
      return NextResponse.json({ message: 'Asset not found' }, { status: 404 });
    }

    return NextResponse.json(asset);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Fetch public asset details error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: message }, { status: 500 });
  }
}
