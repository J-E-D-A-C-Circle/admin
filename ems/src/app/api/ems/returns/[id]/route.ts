import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import * as s from '@/db/schema';
import { emsAuth, serverError, notifyUsers, findUsersByRoleAtStation } from '@/lib/ems-server';
import { logAudit } from '@/lib/audit-helper';
import { monthLabel } from '@/lib/ems-constants';

const r = s.emsMonthlyReturns;

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const a = emsAuth(
      req,
      (p) => p.canApproveReturn,
      'Only Director Administration HQ or Super Admin can approve or unlock monthly returns'
    );
    if (a instanceof NextResponse) return a;

    const { id } = await params;
    const returnId = Number(id);
    if (!Number.isInteger(returnId) || returnId <= 0) {
      return NextResponse.json({ message: 'Invalid monthly return ID' }, { status: 400 });
    }

    const [ret] = await db
      .select({
        id: r.id,
        stationId: r.stationId,
        year: r.year,
        month: r.month,
        status: r.status,
        submittedByUserId: r.submittedByUserId,
      })
      .from(r)
      .where(eq(r.id, returnId))
      .limit(1);

    if (!ret) {
      return NextResponse.json({ message: 'Monthly return record not found' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const action = body.action || (body.status === 'Unlocked' ? 'unlock' : 'approve');
    const now = new Date();

    if (action === 'unlock') {
      if (!a.perms.canUnlockReturn) {
        return NextResponse.json(
          { message: 'Access Denied. Only the Super Administrator has authority to unlock a submitted or approved return.' },
          { status: 403 }
        );
      }

      if (ret.status !== 'Submitted' && ret.status !== 'Approved') {
        return NextResponse.json(
          { message: `Only Submitted or Approved returns can be unlocked. Current status: ${ret.status}.` },
          { status: 409 }
        );
      }

      const unlockReason = String(body.unlockReason || body.reason || '').trim();
      if (unlockReason.length < 5) {
        return NextResponse.json(
          { message: 'A clear justification (at least 5 characters) is mandatory when unlocking a return.' },
          { status: 400 }
        );
      }

      await db
        .update(r)
        .set({
          status: 'Unlocked',
          unlockReason,
          unlockedByUserId: a.user.sub,
          unlockedAt: now,
        })
        .where(eq(r.id, returnId));

      await logAudit(
        'EMS Return Unlocked',
        a.user.sub,
        req,
        `Unlocked return #${returnId} (${monthLabel(ret.year, ret.month)}): ${unlockReason}`
      );

      const officers = await findUsersByRoleAtStation(ret.stationId, ['EMS_Admin_Officer', 'EMS_Manager']);
      await notifyUsers(
        officers,
        'ReturnUnlocked',
        `HQ unlocked the ${monthLabel(ret.year, ret.month)} monthly return for correction: "${unlockReason}". You can now edit entries and re-submit.`,
        { returnId }
      );

      return NextResponse.json({
        success: true,
        message: `Return for ${monthLabel(ret.year, ret.month)} has been unlocked for correction.`,
        status: 'Unlocked',
      });
    } else {
      if (ret.status !== 'Submitted') {
        return NextResponse.json(
          { message: `Only Submitted returns can be approved. Current status: ${ret.status}.` },
          { status: 409 }
        );
      }

      await db
        .update(r)
        .set({
          status: 'Approved',
          approvedByUserId: a.user.sub,
          approvedAt: now,
          unlockReason: null,
        })
        .where(eq(r.id, returnId));

      await logAudit(
        'EMS Return Approved',
        a.user.sub,
        req,
        `Approved return #${returnId} (${monthLabel(ret.year, ret.month)})`
      );

      const officers = await findUsersByRoleAtStation(ret.stationId, ['EMS_Admin_Officer', 'EMS_Manager']);
      await notifyUsers(
        officers,
        'ReturnApproved',
        `HQ approved the ${monthLabel(ret.year, ret.month)} monthly return.`,
        { returnId }
      );

      return NextResponse.json({
        success: true,
        message: `Return for ${monthLabel(ret.year, ret.month)} approved by HQ.`,
        status: 'Approved',
      });
    }
  } catch (err) {
    return serverError(err, 'approve or unlock monthly return');
  }
}
