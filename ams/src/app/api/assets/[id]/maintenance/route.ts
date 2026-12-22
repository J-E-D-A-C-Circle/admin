import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/db';
import { assets, maintenanceSchedules, assetHistory, auditLogs, users } from '@/db/schema';
import { eq, desc } from 'drizzle-orm';
import {
  verifyAuth,
  isInCallerScope,
  extractClientIp,
  unauthorizedResponse,
  forbiddenResponse,
} from '@/lib/auth-helper';
import { ensureSchema } from '@/lib/ensureSchema';
import { decodeAssetIdParam } from '@/lib/utils';

const createMaintenanceSchema = z.object({
  serviceType: z.enum(['Routine', 'Major', 'Emergency']),
  serviceDate: z.string().min(1),
  nextServiceDueDate: z.string().optional().nullable(),
  odometerReading: z.number().int().nonnegative().optional().nullable(),
  vendorName: z.string().max(150).optional().nullable(),
  repairCostGhs: z.union([z.string(), z.number()]).optional().nullable(),
  serviceNotes: z.string().optional().nullable(),
  markCompleted: z.boolean().optional(),
});

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await ensureSchema();
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    const { id: rawAssetId } = await params;
    const assetId = decodeAssetIdParam(rawAssetId);

    const [asset] = await db.select().from(assets).where(eq(assets.assetId, assetId)).limit(1);
    if (!asset) {
      return NextResponse.json({ message: 'Asset not found' }, { status: 404 });
    }
    if (!isInCallerScope(caller, asset)) {
      return forbiddenResponse('Asset is outside your assigned region/station scope');
    }

    const records = await db
      .select({
        id: maintenanceSchedules.id,
        serviceType: maintenanceSchedules.serviceType,
        serviceDate: maintenanceSchedules.serviceDate,
        nextServiceDueDate: maintenanceSchedules.nextServiceDueDate,
        odometerReading: maintenanceSchedules.odometerReading,
        vendorName: maintenanceSchedules.vendorName,
        repairCostGhs: maintenanceSchedules.repairCostGhs,
        serviceNotes: maintenanceSchedules.serviceNotes,
        createdAt: maintenanceSchedules.createdAt,
        recorderName: users.name,
      })
      .from(maintenanceSchedules)
      .leftJoin(users, eq(maintenanceSchedules.recordedByUserId, users.id))
      .where(eq(maintenanceSchedules.assetId, assetId))
      .orderBy(desc(maintenanceSchedules.serviceDate), desc(maintenanceSchedules.id));

    return NextResponse.json(records);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Fetch maintenance logs error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await ensureSchema();
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();
    if (caller.role !== 'Super Admin' && caller.role !== 'Asset Officer') {
      return forbiddenResponse('Permission denied to log maintenance');
    }

    const { id: rawAssetId } = await params;
    const assetId = decodeAssetIdParam(rawAssetId);
    const body = await req.json();
    const parsed = createMaintenanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: 'Validation failed', errors: parsed.error.errors }, { status: 400 });
    }

    const [asset] = await db.select().from(assets).where(eq(assets.assetId, assetId)).limit(1);
    if (!asset) {
      return NextResponse.json({ message: 'Asset not found' }, { status: 404 });
    }
    if (!isInCallerScope(caller, asset)) {
      return forbiddenResponse('Asset is outside your assigned region/station scope');
    }

    const {
      serviceType,
      serviceDate,
      nextServiceDueDate,
      odometerReading,
      vendorName,
      repairCostGhs,
      serviceNotes,
      markCompleted,
    } = parsed.data;

    const rawCost = repairCostGhs != null ? String(repairCostGhs).trim() : '';
    const normalizedCost =
      rawCost !== '' && Number.isFinite(Number(rawCost)) && Number(rawCost) >= 0
        ? Number(rawCost).toFixed(2)
        : null;

    await db.transaction(async (tx) => {
      await tx.insert(maintenanceSchedules).values({
        assetId,
        serviceType,
        serviceDate: new Date(serviceDate),
        nextServiceDueDate: nextServiceDueDate ? new Date(nextServiceDueDate) : null,
        odometerReading: odometerReading ?? null,
        vendorName: vendorName?.trim() || null,
        repairCostGhs: normalizedCost,
        serviceNotes: serviceNotes?.trim() || null,
        recordedByUserId: caller.sub,
      });

      // Do not resurrect Obsolete or Auctioned assets
      if (asset.status !== 'Obsolete' && asset.status !== 'Auctioned') {
        if (markCompleted && asset.status !== 'Active') {
          await tx.update(assets).set({ status: 'Active', updatedAt: new Date() }).where(eq(assets.assetId, assetId));
        } else if (!markCompleted && asset.status !== 'Under_Maintenance') {
          await tx.update(assets).set({ status: 'Under_Maintenance', updatedAt: new Date() }).where(eq(assets.assetId, assetId));
        }
      }

      const detailParts = [
        `Logged ${serviceType} maintenance service`,
        vendorName?.trim() ? `Vendor: ${vendorName.trim()}` : null,
        normalizedCost ? `Cost: GHS ${Number(normalizedCost).toLocaleString()}` : null,
        odometerReading ? `Odometer: ${odometerReading.toLocaleString()} km` : null,
        `Notes: ${serviceNotes?.trim() || 'None'}`,
      ].filter(Boolean);

      await tx.insert(assetHistory).values({
        assetId,
        actionType: 'MaintenanceLogged',
        description: detailParts.join('. '),
        userId: caller.sub,
      });

      await tx.insert(auditLogs).values({
        action: 'Logged Maintenance',
        userId: caller.sub,
        ipAddress: extractClientIp(req),
        affectedRecord: assetId.slice(0, 255),
      });
    });

    return NextResponse.json({ success: true, message: 'Maintenance logged successfully.' }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Log maintenance error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: message }, { status: 500 });
  }
}
