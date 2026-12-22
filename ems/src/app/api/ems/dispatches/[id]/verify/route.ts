import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import * as s from '@/db/schema';
import { emsAuth, serverError, getScopedDispatch, isPeriodLocked, notifyUsers } from '@/lib/ems-server';
import { logAudit } from '@/lib/audit-helper';
import { formatGHS, monthLabel } from '@/lib/ems-constants';

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const a = emsAuth(req, (p) => p.canVerify, 'Only Station Managers can verify or reject dispatches');
    if (a instanceof NextResponse) return a;

    const { id } = await params;
    const dispatchId = Number(id);
    if (!Number.isInteger(dispatchId) || dispatchId <= 0) {
      return NextResponse.json({ message: 'Invalid dispatch ID' }, { status: 400 });
    }

    const row = await getScopedDispatch(dispatchId, a.stationScope);
    if (!row) {
      return NextResponse.json({ message: 'Dispatch record not found or outside office scope' }, { status: 404 });
    }

    if (row.status !== 'Pending') {
      return NextResponse.json(
        { message: `Only pending dispatches can be verified or rejected. Current status: ${row.status}.` },
        { status: 409 }
      );
    }

    const dispatchDate = new Date(row.dispatchDate);
    const year = dispatchDate.getFullYear();
    const month = dispatchDate.getMonth() + 1;
    if (await isPeriodLocked(row.stationId, year, month)) {
      return NextResponse.json(
        { message: `The monthly return for ${monthLabel(year, month)} is locked. Ask HQ to unlock it before verifying or rejecting entries.` },
        { status: 423 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = body.action || (body.status === 'Rejected' ? 'reject' : 'verify');
    const reason = String(body.rejectionReason || body.reason || '').trim();

    if (action === 'reject') {
      if (!reason) {
        return NextResponse.json({ message: 'A rejection reason is mandatory when rejecting a dispatch record.' }, { status: 400 });
      }

      await db
        .update(s.emsDispatches)
        .set({
          status: 'Rejected',
          rejectionReason: reason,
          verifiedByUserId: a.user.sub,
          verifiedAt: new Date(),
        })
        .where(eq(s.emsDispatches.id, dispatchId));

      await logAudit('EMS Dispatch Rejected', a.user.sub, req, `${row.referenceId}: ${reason}`);

      if (row.createdByUserId) {
        await notifyUsers(
          [row.createdByUserId],
          'EntryRejected',
          `EMS dispatch entry ${row.referenceId} was rejected by Manager: "${reason}". Please review and correct.`,
          { dispatchId: row.id }
        );
      }

      return NextResponse.json({
        success: true,
        message: `Dispatch ${row.referenceId} has been rejected.`,
        status: 'Rejected',
      });
    } else {
      await db
        .update(s.emsDispatches)
        .set({
          status: 'Verified',
          rejectionReason: null,
          verifiedByUserId: a.user.sub,
          verifiedAt: new Date(),
        })
        .where(eq(s.emsDispatches.id, dispatchId));

      await logAudit('EMS Dispatch Verified', a.user.sub, req, `${row.referenceId} (${formatGHS(row.cost)})`);

      return NextResponse.json({
        success: true,
        message: `Dispatch ${row.referenceId} verified successfully.`,
        status: 'Verified',
      });
    }
  } catch (err) {
    return serverError(err, 'verify dispatch');
  }
}
