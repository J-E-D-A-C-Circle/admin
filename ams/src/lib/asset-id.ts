import { like } from 'drizzle-orm';
import { db } from '@/db';
import { assets } from '@/db/schema';
import {
  formatAssetIdParts,
  computeNextAssetId,
  type AssetIdFormatInput,
} from './asset-id-format';

type DbLike = Pick<typeof db, 'select'>;

/**
 * Generates an asset ID in the format:
 *   DVLA/<Station>/<Category>/<AssetType>/<ItemNumber>/<Year>
 * Example: DVLA/HQ/IT/LAP/001/26
 *
 * The 3-digit item number increments per (station, category, assetType, year)
 * prefix based on the highest existing sequence in `assets`.
 */
export async function generateAssetId(
  executor: DbLike,
  params: AssetIdFormatInput,
): Promise<string> {
  const { prefix, yearPart, pattern } = formatAssetIdParts(params);

  const existing = await executor
    .select({ assetId: assets.assetId })
    .from(assets)
    .where(like(assets.assetId, pattern));

  return computeNextAssetId(
    existing.map((row) => row.assetId),
    prefix,
    yearPart,
  );
}
