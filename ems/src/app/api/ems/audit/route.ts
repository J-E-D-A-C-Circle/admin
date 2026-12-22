import { NextRequest, NextResponse } from 'next/server';
import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import * as s from '@/db/schema';
import { emsAuth, serverError } from '@/lib/ems-server';
import { emsRoleLabel } from '@/lib/ems-constants';

// Actions already represented with rich domain metadata from ems_dispatches / ems_monthly_returns
const SYNTHESIZED_ACTIONS = new Set([
  'EMS Dispatch Added',
  'EMS Dispatch Verified',
  'EMS Dispatch Rejected',
  'EMS Return Submitted',
  'EMS Return Approved',
  'EMS Return Unlocked',
]);

function classifyAuditAction(action: string): {
  eventType: string;
  severity: 'info' | 'success' | 'warning' | 'alert';
} {
  const lower = action.toLowerCase();
  if (lower.includes('dispatch edited')) return { eventType: 'DISPATCH_EDITED', severity: 'warning' };
  if (lower.includes('login') || lower.includes('logout')) return { eventType: 'USER_LOGIN', severity: 'info' };
  if (lower.includes('password')) return { eventType: 'PASSWORD_CHANGED', severity: 'warning' };
  if (lower.includes('delete ems user') || lower.includes('suspend ems user')) {
    return { eventType: 'USER_ADMIN', severity: 'alert' };
  }
  if (lower.includes('user')) return { eventType: 'USER_ADMIN', severity: 'warning' };
  if (lower.includes('cms') || lower.includes('station') || lower.includes('department')) {
    return { eventType: 'CMS_CHANGE', severity: 'info' };
  }
  return { eventType: 'SYSTEM_AUDIT', severity: 'info' };
}

export async function GET(req: NextRequest) {
  try {
    const a = emsAuth(req, (p) => p.canViewAudit || p.canViewReports || p.canViewDispatches);
    if (a instanceof NextResponse) return a;

    const sp = new URL(req.url).searchParams;
    const search = (sp.get('search') || '').trim().toLowerCase();
    const eventTypeFilter = (sp.get('eventType') || sp.get('type') || 'ALL').trim();
    const page = Math.max(1, parseInt(sp.get('page') || '1', 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(sp.get('limit') || '50', 10) || 50));

    // Fetch users + station mapping for resolving real actors and scoping audit logs
    const allUsers = await db
      .select({
        id: s.users.id,
        name: s.users.name,
        role: s.roles.name,
        stationId: s.users.stationId,
        stationName: s.stations.name,
      })
      .from(s.users)
      .leftJoin(s.roles, eq(s.users.roleId, s.roles.id))
      .leftJoin(s.stations, eq(s.users.stationId, s.stations.id));
    const userMap = new Map(allUsers.map((u) => [u.id, u]));

    const scopedUserIds =
      a.stationScope !== null
        ? Array.from(
            new Set([
              a.user.sub,
              ...allUsers.filter((u) => u.stationId === a.stationScope).map((u) => u.id),
            ])
          )
        : null;

    const [dispatchEvents, returnEvents, rawAuditLogs] = await Promise.all([
      db
        .select({
          id: s.emsDispatches.id,
          ref: s.emsDispatches.referenceId,
          tracking: s.emsDispatches.emsTrackingNumber,
          status: s.emsDispatches.status,
          rejectionReason: s.emsDispatches.rejectionReason,
          cost: s.emsDispatches.cost,
          createdAt: s.emsDispatches.createdAt,
          verifiedAt: s.emsDispatches.verifiedAt,
          createdById: s.emsDispatches.createdByUserId,
          verifiedById: s.emsDispatches.verifiedByUserId,
          stationName: s.stations.name,
        })
        .from(s.emsDispatches)
        .innerJoin(s.stations, eq(s.emsDispatches.stationId, s.stations.id))
        .where(a.stationScope !== null ? eq(s.emsDispatches.stationId, a.stationScope) : undefined)
        .orderBy(desc(s.emsDispatches.createdAt))
        .limit(150),
      db
        .select({
          id: s.emsMonthlyReturns.id,
          year: s.emsMonthlyReturns.year,
          month: s.emsMonthlyReturns.month,
          status: s.emsMonthlyReturns.status,
          totalLetters: s.emsMonthlyReturns.totalLetters,
          totalCost: s.emsMonthlyReturns.totalCost,
          submittedByUserId: s.emsMonthlyReturns.submittedByUserId,
          submittedAt: s.emsMonthlyReturns.submittedAt,
          approvedByUserId: s.emsMonthlyReturns.approvedByUserId,
          approvedAt: s.emsMonthlyReturns.approvedAt,
          unlockedByUserId: s.emsMonthlyReturns.unlockedByUserId,
          unlockedAt: s.emsMonthlyReturns.unlockedAt,
          unlockReason: s.emsMonthlyReturns.unlockReason,
          stationName: s.stations.name,
        })
        .from(s.emsMonthlyReturns)
        .innerJoin(s.stations, eq(s.emsMonthlyReturns.stationId, s.stations.id))
        .where(a.stationScope !== null ? eq(s.emsMonthlyReturns.stationId, a.stationScope) : undefined)
        .orderBy(desc(s.emsMonthlyReturns.createdAt))
        .limit(100),
      db
        .select({
          id: s.auditLogs.id,
          action: s.auditLogs.action,
          userId: s.auditLogs.userId,
          ipAddress: s.auditLogs.ipAddress,
          affectedRecord: s.auditLogs.affectedRecord,
          createdAt: s.auditLogs.createdAt,
        })
        .from(s.auditLogs)
        .where(scopedUserIds !== null ? inArray(s.auditLogs.userId, scopedUserIds) : undefined)
        .orderBy(desc(s.auditLogs.createdAt), desc(s.auditLogs.id))
        .limit(200),
    ]);

    const logs: Array<{
      id: string;
      timestamp: string;
      eventType: string;
      actor: string;
      role: string;
      station: string;
      details: string;
      severity: 'info' | 'success' | 'warning' | 'alert';
    }> = [];

    // 1. Dispatch lifecycle events
    for (const d of dispatchEvents) {
      const creator = userMap.get(d.createdById);
      logs.push({
        id: `disp-create-${d.id}`,
        timestamp: d.createdAt ? new Date(d.createdAt).toISOString() : new Date().toISOString(),
        eventType: 'DISPATCH_LOGGED',
        actor: creator?.name || 'Postal Officer',
        role: emsRoleLabel(creator?.role || 'EMS_Admin_Officer'),
        station: d.stationName,
        details: `Logged new postal dispatch ${d.tracking} (${d.ref}) - Cost GHS ${d.cost}`,
        severity: 'info',
      });

      if (d.verifiedAt && d.verifiedById) {
        const verifier = userMap.get(d.verifiedById);
        if (d.status === 'Verified') {
          logs.push({
            id: `disp-ver-${d.id}`,
            timestamp: new Date(d.verifiedAt).toISOString(),
            eventType: 'DISPATCH_VERIFIED',
            actor: verifier?.name || 'Station Manager',
            role: emsRoleLabel(verifier?.role || 'EMS_Manager'),
            station: d.stationName,
            details: `Audited and verified dispatch ${d.tracking} with GhanaPost receipt voucher`,
            severity: 'success',
          });
        } else if (d.status === 'Rejected') {
          logs.push({
            id: `disp-rej-${d.id}`,
            timestamp: new Date(d.verifiedAt).toISOString(),
            eventType: 'DISPATCH_REJECTED',
            actor: verifier?.name || 'Station Manager',
            role: emsRoleLabel(verifier?.role || 'EMS_Manager'),
            station: d.stationName,
            details: `Rejected dispatch ${d.tracking}. Reason: ${d.rejectionReason || 'Voucher discrepancy'}`,
            severity: 'warning',
          });
        }
      }
    }

    // 2. Return lifecycle events (with real resolved actor names!)
    for (const r of returnEvents) {
      const periodStr = `${r.year}-${String(r.month).padStart(2, '0')}`;
      if (r.submittedAt) {
        const submitter = r.submittedByUserId ? userMap.get(r.submittedByUserId) : undefined;
        logs.push({
          id: `ret-sub-${r.id}`,
          timestamp: new Date(r.submittedAt).toISOString(),
          eventType: 'RETURN_SUBMITTED',
          actor: submitter?.name || 'Admin Officer',
          role: emsRoleLabel(submitter?.role || 'EMS_Admin_Officer'),
          station: r.stationName,
          details: `Submitted Monthly Return ${periodStr} (${r.totalLetters} verified letters, GHS ${r.totalCost}) to HQ Directorate`,
          severity: 'info',
        });
      }

      if (r.approvedAt) {
        const approver = r.approvedByUserId ? userMap.get(r.approvedByUserId) : undefined;
        logs.push({
          id: `ret-app-${r.id}`,
          timestamp: new Date(r.approvedAt).toISOString(),
          eventType: 'RETURN_APPROVED',
          actor: approver?.name || 'Director of Administration',
          role: emsRoleLabel(approver?.role || 'EMS_Director'),
          station: r.stationName,
          details: `Approved statutory monthly return ${periodStr}. Imprest liquidation cleared.`,
          severity: 'success',
        });
      }

      if (r.unlockedAt) {
        const unlocker = r.unlockedByUserId ? userMap.get(r.unlockedByUserId) : undefined;
        logs.push({
          id: `ret-unl-${r.id}`,
          timestamp: new Date(r.unlockedAt).toISOString(),
          eventType: 'RETURN_UNLOCKED',
          actor: unlocker?.name || 'Super Administrator',
          role: emsRoleLabel(unlocker?.role || 'Super_Admin'),
          station: r.stationName,
          details: `Unlocked locked return ${periodStr}. Justification: ${r.unlockReason || 'Correction required'}`,
          severity: 'alert',
        });
      }
    }

    // 3. Merge server dms_audit_logs (edits, logins, user changes, password resets, CMS changes)
    for (const row of rawAuditLogs) {
      if (SYNTHESIZED_ACTIONS.has(row.action)) continue;
      const actorUser = row.userId ? userMap.get(row.userId) : undefined;
      const { eventType, severity } = classifyAuditAction(row.action);
      const ipNote = row.ipAddress && row.ipAddress !== '0.0.0.0' ? ` [${row.ipAddress}]` : '';
      logs.push({
        id: `audit-${row.id}`,
        timestamp: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
        eventType,
        actor: actorUser?.name || 'System',
        role: emsRoleLabel(actorUser?.role || 'System'),
        station: actorUser?.stationName || 'National HQ',
        details: `${row.action}${row.affectedRecord ? `: ${row.affectedRecord}` : ''}${ipNote}`,
        severity,
      });
    }

    // Sort descending by timestamp
    logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    // Server-side filter & search
    const filtered = logs.filter((log) => {
      if (eventTypeFilter !== 'ALL' && log.eventType !== eventTypeFilter) return false;
      if (!search) return true;
      return (
        log.actor.toLowerCase().includes(search) ||
        log.role.toLowerCase().includes(search) ||
        log.station.toLowerCase().includes(search) ||
        log.eventType.toLowerCase().replace(/_/g, ' ').includes(search) ||
        log.details.toLowerCase().includes(search)
      );
    });

    const total = filtered.length;
    const offset = (page - 1) * limit;
    const paged = filtered.slice(offset, offset + limit);

    return NextResponse.json({
      success: true,
      data: paged,
      total,
      page,
      limit,
    });
  } catch (err) {
    return serverError(err, 'get ems audit trail');
  }
}
