import { NextRequest, NextResponse } from 'next/server';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/db';
import * as s from '@/db/schema';
import { emsAuth, serverError, isDuplicateOn } from '@/lib/ems-server';
import { logAudit } from '@/lib/audit-helper';
import { ensureCmsSchema, DEFAULT_CMS_SETTINGS } from '@/lib/ensureCmsSchema';
import { previousMonth, returnDeadline, monthLabel, type EmsPerms } from '@/lib/ems-constants';

function canManageCms(perms: EmsPerms): boolean {
  return perms.isEms && !perms.isFinanceAudit;
}

async function generateUniqueRegionCode(regionName: string): Promise<string> {
  const words = regionName
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let base =
    words.length >= 2
      ? words.map((w) => w[0]).join('').slice(0, 4)
      : (words[0] || 'REG').slice(0, 3);
  if (base.length < 2) base = (base + 'RG').slice(0, 3);

  const existingRows = await db.select({ code: s.regions.code }).from(s.regions);
  const used = new Set(existingRows.map((r) => r.code.toUpperCase()));
  if (!used.has(base)) return base;

  for (let i = 1; i <= 99; i++) {
    const candidate = `${base.slice(0, 7)}${i}`;
    if (!used.has(candidate)) return candidate;
  }
  return `R${Date.now().toString().slice(-6)}`;
}

async function generateUniqueStationCode(stationName: string): Promise<string> {
  const words = stationName
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const prefix =
    words.length >= 2
      ? words.map((w) => w[0]).join('').slice(0, 4)
      : (words[0] || 'OFF').slice(0, 3);

  const existingRows = await db.select({ code: s.stations.code }).from(s.stations);
  const used = new Set(existingRows.map((st) => st.code.toUpperCase()));

  for (let i = 1; i <= 999; i++) {
    const candidate = `${prefix}-${String(i).padStart(2, '0')}`;
    if (!used.has(candidate)) return candidate;
  }
  return `OFF-${Date.now().toString().slice(-6)}`;
}

/**
 * GET /api/ems/cms
 * Returns all CMS managed entities: offices (with live compliance stats evaluated on the previous completed month),
 * regions, departments, document purposes, and system/imprest settings.
 */
export async function GET(req: NextRequest) {
  try {
    const a = emsAuth(req);
    if (a instanceof NextResponse) return a;

    await ensureCmsSchema();

    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    const startOfMonth = new Date(currentYear, currentMonth - 1, 1);
    const endOfMonth = new Date(currentYear, currentMonth, 1);
    const prev = previousMonth(now);

    const [
      regionRows,
      stationRows,
      deptRows,
      returnRows,
      dispatchMonthAgg,
      dispatchLastAgg,
      purposeRowsRaw,
      settingRowsRaw,
    ] = await Promise.all([
      db.select().from(s.regions).orderBy(s.regions.name),
      db
        .select({
          id: s.stations.id,
          name: s.stations.name,
          code: s.stations.code,
          location: s.stations.location,
          regionId: s.stations.regionId,
        })
        .from(s.stations)
        .where(isNull(s.stations.deletedAt))
        .orderBy(s.stations.name),
      db.select().from(s.emsDepartments).orderBy(s.emsDepartments.name),
      // Evaluate compliance against the previous completed month's return (due 5th of current month)
      db
        .select({
          stationId: s.emsMonthlyReturns.stationId,
          status: s.emsMonthlyReturns.status,
        })
        .from(s.emsMonthlyReturns)
        .where(
          and(
            eq(s.emsMonthlyReturns.year, prev.year),
            eq(s.emsMonthlyReturns.month, prev.month)
          )
        ),
      db
        .select({
          stationId: s.emsDispatches.stationId,
          count: sql<number>`count(*)`,
          totalCost: sql<string>`coalesce(sum(${s.emsDispatches.cost}), 0)`,
        })
        .from(s.emsDispatches)
        .where(
          and(
            sql`${s.emsDispatches.dispatchDate} >= ${startOfMonth}`,
            sql`${s.emsDispatches.dispatchDate} < ${endOfMonth}`
          )
        )
        .groupBy(s.emsDispatches.stationId),
      db
        .select({
          stationId: s.emsDispatches.stationId,
          lastDate: sql<string>`max(${s.emsDispatches.dispatchDate})`,
        })
        .from(s.emsDispatches)
        .groupBy(s.emsDispatches.stationId),
      db.execute(sql`SELECT id, name, description, created_at FROM ems_purposes ORDER BY id ASC`),
      db.execute(sql`SELECT setting_key, setting_value FROM ems_settings`),
    ]);

    const settings: Record<string, string> = { ...DEFAULT_CMS_SETTINGS };
    const settingList = ((settingRowsRaw as any)?.[0] || []) as Array<{
      setting_key: string;
      setting_value: string;
    }>;
    settingList.forEach((row) => {
      if (row.setting_key) settings[row.setting_key] = row.setting_value;
    });

    const cutoffDay = Math.max(1, Math.min(28, Number(settings.return_cutoff_day) || 5));
    const inactivityDays = Math.max(1, Number(settings.inactivity_alert_days) || 7);
    const inactivityCutoff = new Date();
    inactivityCutoff.setDate(inactivityCutoff.getDate() - inactivityDays);
    const prevDeadline = returnDeadline(prev.year, prev.month, cutoffDay);
    const isPastDeadline = now.getTime() > prevDeadline.getTime();

    const regionMap = new Map(regionRows.map((r) => [r.id, r]));
    const returnMap = new Map(returnRows.map((r) => [r.stationId, r]));
    const dispatchMonthMap = new Map(dispatchMonthAgg.map((d) => [d.stationId, d]));
    const dispatchLastMap = new Map(dispatchLastAgg.map((d) => [d.stationId, d.lastDate]));

    const deptCountByStation = new Map<number, number>();
    deptRows.forEach((d) => {
      deptCountByStation.set(d.stationId, (deptCountByStation.get(d.stationId) || 0) + 1);
    });

    const officeCountByRegion = new Map<number, number>();
    stationRows.forEach((st) => {
      officeCountByRegion.set(st.regionId, (officeCountByRegion.get(st.regionId) || 0) + 1);
    });

    const offices = stationRows.map((st) => {
      const reg = regionMap.get(st.regionId);
      const ret = returnMap.get(st.id);
      const disp = dispatchMonthMap.get(st.id);
      const lastDateRaw = dispatchLastMap.get(st.id) || null;
      const lastDate = lastDateRaw ? new Date(lastDateRaw) : null;
      const isInactive = !lastDate || lastDate < inactivityCutoff;

      let compliance: 'Green' | 'Yellow' | 'Red';
      if (ret && (ret.status === 'Submitted' || ret.status === 'Approved')) {
        compliance = 'Green';
      } else if (isPastDeadline || isInactive) {
        compliance = 'Red';
      } else {
        compliance = 'Yellow';
      }

      return {
        id: st.id,
        name: st.name,
        code: st.code,
        location: st.location || '',
        regionId: st.regionId,
        regionName: reg?.name || 'Unassigned',
        regionCode: reg?.code || '',
        departmentCount: deptCountByStation.get(st.id) || 0,
        lettersThisMonth: Number(disp?.count || 0),
        costThisMonth: parseFloat(disp?.totalCost || '0'),
        lastDispatchDate: lastDateRaw,
        returnStatus: ret?.status || 'Not Submitted',
        compliance,
      };
    });

    const regions = regionRows.map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      officeCount: officeCountByRegion.get(r.id) || 0,
    }));

    const stationMap = new Map(stationRows.map((st) => [st.id, st]));
    const departments = deptRows
      .filter((d) => stationMap.has(d.stationId))
      .map((d) => {
        const st = stationMap.get(d.stationId)!;
        const reg = regionMap.get(st.regionId);
        return {
          id: d.id,
          stationId: d.stationId,
          stationName: st.name,
          stationCode: st.code,
          regionName: reg?.name || '',
          name: d.name,
          code: d.code || '',
        };
      });

    const purposes = (((purposeRowsRaw as any)?.[0] || []) as Array<{
      id: number;
      name: string;
      description: string | null;
    }>).map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description || '',
    }));

    return NextResponse.json({
      success: true,
      canManage: canManageCms(a.perms),
      compliancePeriod: monthLabel(prev.year, prev.month),
      offices,
      regions,
      departments,
      purposes,
      settings,
    });
  } catch (err) {
    return serverError(err, 'load ems cms data');
  }
}

/**
 * POST /api/ems/cms
 * Creates an office (station), region, department, or document purpose.
 */
export async function POST(req: NextRequest) {
  try {
    const a = emsAuth(req, canManageCms, 'Read-only Finance & Audit accounts cannot modify CMS content');
    if (a instanceof NextResponse) return a;

    await ensureCmsSchema();
    const body = await req.json().catch(() => ({}));
    const entity = String(body?.entity || '');

    if (entity === 'office') {
      const name = String(body?.name ?? '').trim();
      const location = String(body?.location ?? '').trim() || null;
      const regionId = Number(body?.regionId);

      if (!name || !Number.isInteger(regionId)) {
        return NextResponse.json(
          { success: false, message: 'Office name and region are required.' },
          { status: 400 }
        );
      }

      const [region] = await db.select({ id: s.regions.id }).from(s.regions).where(eq(s.regions.id, regionId)).limit(1);
      if (!region) {
        return NextResponse.json({ success: false, message: 'Selected region does not exist.' }, { status: 400 });
      }

      const rawCode = String(body?.code ?? '').trim().toUpperCase();
      const code = rawCode ? rawCode.slice(0, 20) : await generateUniqueStationCode(name);

      try {
        const [ins] = await db.insert(s.stations).values({ name, code, location, regionId });
        const id = (ins as any).insertId as number;
        await logAudit('CMS Office Created', a.user.sub, req, `Office #${id}: ${name}`);
        return NextResponse.json({ success: true, id, message: `Office "${name}" created.` }, { status: 201 });
      } catch (err: any) {
        if (isDuplicateOn(err, 'name')) {
          return NextResponse.json({ success: false, message: 'An office with this name already exists.' }, { status: 409 });
        }
        if (isDuplicateOn(err, 'code')) {
          return NextResponse.json({ success: false, message: 'An office with this code already exists.' }, { status: 409 });
        }
        throw err;
      }
    }

    if (entity === 'region') {
      const name = String(body?.name ?? '').trim();
      if (!name) {
        return NextResponse.json({ success: false, message: 'Region name is required.' }, { status: 400 });
      }
      const rawCode = String(body?.code ?? '').trim().toUpperCase();
      const code = rawCode ? rawCode.slice(0, 10) : await generateUniqueRegionCode(name);
      try {
        const [ins] = await db.insert(s.regions).values({ name, code });
        const id = (ins as any).insertId as number;
        await logAudit('CMS Region Created', a.user.sub, req, `Region #${id}: ${name}`);
        return NextResponse.json({ success: true, id, message: `Region "${name}" created.` }, { status: 201 });
      } catch (err: any) {
        if (isDuplicateOn(err, 'name')) {
          return NextResponse.json({ success: false, message: 'A region with this name already exists.' }, { status: 409 });
        }
        if (isDuplicateOn(err, 'code')) {
          return NextResponse.json({ success: false, message: 'A region with this code already exists.' }, { status: 409 });
        }
        throw err;
      }
    }

    if (entity === 'department') {
      const stationId = Number(body?.stationId);
      const name = String(body?.name ?? '').trim();
      const code = String(body?.code ?? '').trim().toUpperCase() || null;

      if (!Number.isInteger(stationId) || !name) {
        return NextResponse.json(
          { success: false, message: 'Office and department name are required.' },
          { status: 400 }
        );
      }

      const [station] = await db
        .select({ id: s.stations.id, name: s.stations.name })
        .from(s.stations)
        .where(and(eq(s.stations.id, stationId), isNull(s.stations.deletedAt)))
        .limit(1);
      if (!station) {
        return NextResponse.json({ success: false, message: 'Selected office does not exist.' }, { status: 400 });
      }

      try {
        const [ins] = await db.insert(s.emsDepartments).values({
          stationId,
          name,
          code,
          createdByUserId: a.user.sub,
        });
        const id = (ins as any).insertId as number;
        await logAudit('CMS Department Created', a.user.sub, req, `Department #${id}: ${name} @ ${station.name}`);
        return NextResponse.json({ success: true, id, message: `Department "${name}" created.` }, { status: 201 });
      } catch (err: any) {
        if (isDuplicateOn(err, 'uq_ems_dept_station_name')) {
          return NextResponse.json(
            { success: false, message: `${station.name} already has a department named "${name}".` },
            { status: 409 }
          );
        }
        throw err;
      }
    }

    if (entity === 'purpose') {
      const name = String(body?.name ?? '').trim();
      const description = String(body?.description ?? '').trim();
      if (!name || name.length > 100) {
        return NextResponse.json(
          { success: false, message: 'Document purpose name is required (max 100 chars).' },
          { status: 400 }
        );
      }
      try {
        const [res]: any = await db.execute(
          sql`INSERT INTO ems_purposes (name, description) VALUES (${name}, ${description})`
        );
        const id = Number(res?.insertId || 0);
        await logAudit('CMS Purpose Created', a.user.sub, req, `Purpose #${id}: ${name}`);
        return NextResponse.json({ success: true, id, message: `Document purpose "${name}" added.` }, { status: 201 });
      } catch (err: any) {
        if (err?.code === 'ER_DUP_ENTRY' || err?.cause?.code === 'ER_DUP_ENTRY') {
          return NextResponse.json(
            { success: false, message: `Document purpose "${name}" already exists.` },
            { status: 409 }
          );
        }
        throw err;
      }
    }

    return NextResponse.json({ success: false, message: 'Unsupported CMS entity type.' }, { status: 400 });
  } catch (err) {
    return serverError(err, 'create ems cms item');
  }
}

/**
 * PUT /api/ems/cms
 * Updates an office, region, department, document purpose, or system settings.
 */
export async function PUT(req: NextRequest) {
  try {
    const a = emsAuth(req, canManageCms, 'Read-only Finance & Audit accounts cannot edit CMS content');
    if (a instanceof NextResponse) return a;

    await ensureCmsSchema();
    const body = await req.json().catch(() => ({}));
    const entity = String(body?.entity || '');

    if (entity === 'office') {
      const id = Number(body?.id);
      const name = String(body?.name ?? '').trim();
      const location = String(body?.location ?? '').trim() || null;
      const regionId = Number(body?.regionId);

      if (!Number.isInteger(id) || !name || !Number.isInteger(regionId)) {
        return NextResponse.json({ success: false, message: 'Valid office ID, name, and region are required.' }, { status: 400 });
      }

      try {
        await db
          .update(s.stations)
          .set({ name, location, regionId })
          .where(eq(s.stations.id, id));
        await logAudit('CMS Office Updated', a.user.sub, req, `Office #${id}: ${name}`);
        return NextResponse.json({ success: true, message: `Office "${name}" updated.` });
      } catch (err: any) {
        if (isDuplicateOn(err, 'name')) {
          return NextResponse.json({ success: false, message: 'Another office already uses that name.' }, { status: 409 });
        }
        throw err;
      }
    }

    if (entity === 'region') {
      const id = Number(body?.id);
      const name = String(body?.name ?? '').trim();
      if (!Number.isInteger(id) || !name) {
        return NextResponse.json({ success: false, message: 'Valid region ID and name are required.' }, { status: 400 });
      }
      try {
        await db.update(s.regions).set({ name }).where(eq(s.regions.id, id));
        await logAudit('CMS Region Updated', a.user.sub, req, `Region #${id}: ${name}`);
        return NextResponse.json({ success: true, message: `Region "${name}" updated.` });
      } catch (err: any) {
        if (isDuplicateOn(err, 'name')) {
          return NextResponse.json({ success: false, message: 'Another region already uses that name.' }, { status: 409 });
        }
        throw err;
      }
    }

    if (entity === 'department') {
      const id = Number(body?.id);
      const stationId = Number(body?.stationId);
      const name = String(body?.name ?? '').trim();
      const code = String(body?.code ?? '').trim().toUpperCase() || null;

      if (!Number.isInteger(id) || !Number.isInteger(stationId) || !name) {
        return NextResponse.json({ success: false, message: 'Valid department ID, office, and name are required.' }, { status: 400 });
      }
      try {
        await db.update(s.emsDepartments).set({ stationId, name, code }).where(eq(s.emsDepartments.id, id));
        await logAudit('CMS Department Updated', a.user.sub, req, `Department #${id}: ${name}`);
        return NextResponse.json({ success: true, message: `Department "${name}" updated.` });
      } catch (err: any) {
        if (isDuplicateOn(err, 'uq_ems_dept_station_name')) {
          return NextResponse.json({ success: false, message: 'That office already has a department with this name.' }, { status: 409 });
        }
        throw err;
      }
    }

    if (entity === 'purpose') {
      const id = Number(body?.id);
      const name = String(body?.name ?? '').trim();
      const description = String(body?.description ?? '').trim();
      if (!Number.isInteger(id) || !name || name.length > 100) {
        return NextResponse.json({ success: false, message: 'Valid purpose ID and name are required.' }, { status: 400 });
      }
      try {
        await db.execute(
          sql`UPDATE ems_purposes SET name = ${name}, description = ${description} WHERE id = ${id}`
        );
        await logAudit('CMS Purpose Updated', a.user.sub, req, `Purpose #${id}: ${name}`);
        return NextResponse.json({ success: true, message: `Document purpose "${name}" updated.` });
      } catch (err: any) {
        if (err?.code === 'ER_DUP_ENTRY' || err?.cause?.code === 'ER_DUP_ENTRY') {
          return NextResponse.json({ success: false, message: 'Another purpose already has that name.' }, { status: 409 });
        }
        throw err;
      }
    }

    if (entity === 'settings') {
      const incoming = (body?.settings || {}) as Record<string, unknown>;
      const allowedKeys = Object.keys(DEFAULT_CMS_SETTINGS);
      for (const key of allowedKeys) {
        if (incoming[key] !== undefined) {
          const val = String(incoming[key]).trim().slice(0, 500);
          await db.execute(
            sql`INSERT INTO ems_settings (setting_key, setting_value) VALUES (${key}, ${val})
                ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`
          );
        }
      }
      await logAudit('CMS Settings Updated', a.user.sub, req, 'Updated EMS operational & imprest content settings');
      return NextResponse.json({ success: true, message: 'CMS operational settings saved.' });
    }

    return NextResponse.json({ success: false, message: 'Unsupported CMS entity type.' }, { status: 400 });
  } catch (err) {
    return serverError(err, 'update ems cms item');
  }
}

/**
 * DELETE /api/ems/cms?entity=office|region|department|purpose&id=123
 */
export async function DELETE(req: NextRequest) {
  try {
    const a = emsAuth(req, canManageCms, 'Read-only Finance & Audit accounts cannot delete CMS items');
    if (a instanceof NextResponse) return a;

    await ensureCmsSchema();
    const sp = new URL(req.url).searchParams;
    const entity = sp.get('entity') || '';
    const id = Number(sp.get('id'));

    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ success: false, message: 'A valid ID is required.' }, { status: 400 });
    }

    if (entity === 'office') {
      await db.update(s.stations).set({ deletedAt: new Date() }).where(eq(s.stations.id, id));
      await logAudit('CMS Office Archived', a.user.sub, req, `Office #${id} archived`);
      return NextResponse.json({ success: true, message: 'Office removed from active directory.' });
    }

    if (entity === 'region') {
      const linked = await db
        .select({ id: s.stations.id })
        .from(s.stations)
        .where(and(eq(s.stations.regionId, id), isNull(s.stations.deletedAt)))
        .limit(1);
      if (linked.length > 0) {
        return NextResponse.json(
          { success: false, message: 'Cannot delete a region that still has active offices assigned to it.' },
          { status: 409 }
        );
      }
      try {
        await db.delete(s.regions).where(eq(s.regions.id, id));
        await logAudit('CMS Region Deleted', a.user.sub, req, `Region #${id} deleted`);
        return NextResponse.json({ success: true, message: 'Region deleted.' });
      } catch {
        return NextResponse.json(
          { success: false, message: 'Region is referenced by historical records and cannot be deleted.' },
          { status: 409 }
        );
      }
    }

    if (entity === 'department') {
      await db.delete(s.emsDepartments).where(eq(s.emsDepartments.id, id));
      await logAudit('CMS Department Deleted', a.user.sub, req, `Department #${id} deleted`);
      return NextResponse.json({ success: true, message: 'Department deleted.' });
    }

    if (entity === 'purpose') {
      await db.execute(sql`DELETE FROM ems_purposes WHERE id = ${id}`);
      await logAudit('CMS Purpose Deleted', a.user.sub, req, `Document purpose #${id} deleted`);
      return NextResponse.json({ success: true, message: 'Document purpose deleted.' });
    }

    return NextResponse.json({ success: false, message: 'Unsupported CMS entity type.' }, { status: 400 });
  } catch (err) {
    return serverError(err, 'delete ems cms item');
  }
}
