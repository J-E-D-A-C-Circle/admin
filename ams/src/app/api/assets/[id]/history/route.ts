import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { assets, assetHistory, users } from '@/db/schema';
import { eq, desc } from 'drizzle-orm';
import { verifyAuth, isInCallerScope, unauthorizedResponse, forbiddenResponse } from '@/lib/auth-helper';
import { decodeAssetIdParam } from '@/lib/utils';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    const { id: rawAssetId } = await params;
    const assetId = decodeAssetIdParam(rawAssetId);

    const [asset] = await db
      .select({ assetId: assets.assetId, regionId: assets.regionId, stationId: assets.stationId })
      .from(assets)
      .where(eq(assets.assetId, assetId))
      .limit(1);
    if (!asset) {
      return NextResponse.json({ message: 'Asset not found' }, { status: 404 });
    }
    if (!isInCallerScope(caller, asset)) {
      return forbiddenResponse('Asset is outside your assigned region/station scope');
    }

    const history = await db
      .select({
        id: assetHistory.id,
        assetId: assetHistory.assetId,
        actionType: assetHistory.actionType,
        description: assetHistory.description,
        createdAt: assetHistory.createdAt,
        userId: assetHistory.userId,
        userName: users.name,
        userUsername: users.username,
      })
      .from(assetHistory)
      .leftJoin(users, eq(assetHistory.userId, users.id))
      .where(eq(assetHistory.assetId, assetId))
      .orderBy(desc(assetHistory.createdAt), desc(assetHistory.id));

    return NextResponse.json(history);
  } catch (err: any) {
    console.error('Fetch asset history error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}
