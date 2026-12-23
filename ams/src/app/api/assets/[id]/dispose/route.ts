import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/db';
import { assets, disposals, assetHistory, auditLogs } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { verifyAuth, hasPermission, extractClientIp, unauthorizedResponse, forbiddenResponse } from '@/lib/auth-helper';
import { decodeAssetIdParam } from '@/lib/utils';

const disposeSchema = z.object({
  disposalMethod: z.enum(['Auction', 'Scrapped', 'Donated', 'Written_Off']),
  disposalDate: z.string(),
  realisedValue: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();
    if (!(await hasPermission(caller, 'assets.dispose'))) return forbiddenResponse('Permission denied: your account cannot dispose of assets');

    const { id: rawId } = await params;
    const id = decodeAssetIdParam(rawId);
    const body = await req.json();
    const parsed = disposeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: 'Validation failed', errors: parsed.error.errors }, { status: 400 });
    }

    const [asset] = await db.select().from(assets).where(eq(assets.assetId, id)).limit(1);
    if (!asset) return NextResponse.json({ message: 'Asset not found' }, { status: 404 });
    if (asset.status === 'Obsolete' || asset.status === 'Auctioned') {
      return NextResponse.json({ message: 'Asset is already marked as obsolete or auctioned' }, { status: 409 });
    }

    const { disposalMethod, disposalDate, realisedValue, notes } = parsed.data;
    const rawRv = realisedValue != null ? String(realisedValue).trim() : '';
    const normalizedRealisedValue =
      rawRv !== '' && Number.isFinite(Number(rawRv)) ? Number(rawRv).toFixed(2) : null;

    await db.transaction(async (tx) => {
      await tx.insert(disposals).values({
        assetId: id,
        disposalMethod,
        authorisedByUserId: caller.sub,
        disposalDate: new Date(disposalDate),
        realisedValue: normalizedRealisedValue,
        notes: notes || null,
      });

      const nextStatus = disposalMethod === 'Auction' ? 'Auctioned' : 'Obsolete';
      await tx.update(assets).set({ status: nextStatus, updatedAt: new Date() }).where(eq(assets.assetId, id));

      await tx.insert(assetHistory).values({
        assetId: id,
        actionType: 'Obsolete',
        description: `Asset marked ${nextStatus.toLowerCase()} via ${disposalMethod.replace('_', ' ')}. ${notes ? `Notes: ${notes}` : ''}${normalizedRealisedValue ? ` Realised Value: GHS ${normalizedRealisedValue}` : ''}`.trim(),
        userId: caller.sub,
      });

      await tx.insert(auditLogs).values({
        action: nextStatus === 'Auctioned' ? 'Asset Auctioned' : 'Asset Marked Obsolete',
        userId: caller.sub,
        ipAddress: extractClientIp(req),
        affectedRecord: id.slice(0, 255),
      });
    });

    return NextResponse.json({
      success: true,
      message: `Asset ${id} disposed successfully (${disposalMethod.replace('_', ' ')}).`,
    });
  } catch (err: any) {
    console.error('Dispose asset error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: err.message }, { status: 500 });
  }
}
