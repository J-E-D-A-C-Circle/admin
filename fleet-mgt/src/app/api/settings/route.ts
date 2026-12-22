import { NextRequest, NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/lib/db';
import {
  ensureFleetSchema,
  fetchBootstrapPayload,
  seedDefaultSettingsAndCms,
  seedInitialFleetData,
} from '@/lib/ensureFleetSchema';
import { logFleetAudit, requireAuth } from '@/lib/auth';
import { canManageSettings, canManageUsers } from '@/lib/rbac';
import type { CMSData } from '@/types/fleet';

const VALID_CMS_CATEGORIES: (keyof CMSData)[] = [
  'insuranceCompanies',
  'vehicleDesignations',
  'licenseClasses',
  'serviceTypes',
];

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.response) return auth.response;

  try {
    const payload = await fetchBootstrapPayload();
    return NextResponse.json({
      systemSettings: payload.systemSettings,
      cmsData: payload.cmsData,
    });
  } catch (err) {
    console.error('GET /api/settings error:', err);
    return NextResponse.json({ message: 'Failed to load settings.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req, canManageSettings);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const body = await req.json().catch(() => ({}));

    const [curRows] = await pool.query<RowDataPacket[]>(
      'SELECT * FROM system_settings WHERE id = 1 LIMIT 1'
    );
    const cur = curRows[0] || {};

    const next = {
      roadWorthyThreshold: Math.max(
        1,
        Number(body?.roadWorthyThreshold ?? cur.road_worthy_threshold ?? 30) || 30
      ),
      insuranceThreshold: Math.max(
        1,
        Number(body?.insuranceThreshold ?? cur.insurance_threshold ?? 30) || 30
      ),
      serviceReminderThreshold: Math.max(
        1,
        Number(body?.serviceReminderThreshold ?? cur.service_reminder_threshold ?? 14) || 14
      ),
      serviceMonthsThreshold: Math.max(
        1,
        Number(body?.serviceMonthsThreshold ?? cur.service_months_threshold ?? 3) || 3
      ),
      serviceMileageThreshold: Math.max(
        500,
        Number(body?.serviceMileageThreshold ?? cur.service_mileage_threshold ?? 5000) || 5000
      ),
      adminName: String(body?.adminName ?? cur.admin_name ?? 'System Admin').trim() || 'System Admin',
      adminBranch:
        String(body?.adminBranch ?? cur.admin_branch ?? 'DVLA Headquarters').trim() ||
        'DVLA Headquarters',
      fuelPricePerLiter: Math.max(
        0.1,
        Number(body?.fuelPricePerLiter ?? cur.fuel_price_per_liter ?? 15) || 15
      ),
    };

    await pool.query(
      `INSERT INTO system_settings (
         id, road_worthy_threshold, insurance_threshold, service_reminder_threshold,
         service_months_threshold, service_mileage_threshold, admin_name, admin_branch, fuel_price_per_liter
       ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         road_worthy_threshold = VALUES(road_worthy_threshold),
         insurance_threshold = VALUES(insurance_threshold),
         service_reminder_threshold = VALUES(service_reminder_threshold),
         service_months_threshold = VALUES(service_months_threshold),
         service_mileage_threshold = VALUES(service_mileage_threshold),
         admin_name = VALUES(admin_name),
         admin_branch = VALUES(admin_branch),
         fuel_price_per_liter = VALUES(fuel_price_per_liter)`,
      [
        next.roadWorthyThreshold,
        next.insuranceThreshold,
        next.serviceReminderThreshold,
        next.serviceMonthsThreshold,
        next.serviceMileageThreshold,
        next.adminName,
        next.adminBranch,
        next.fuelPricePerLiter,
      ]
    );

    await logFleetAudit(
      auth.user,
      'UPDATE_SETTINGS',
      'settings',
      '1',
      `Updated operational settings (RW:${next.roadWorthyThreshold}d, Ins:${next.insuranceThreshold}d, Fuel:${next.fuelPricePerLiter} GHS/L).`
    );

    return NextResponse.json({ systemSettings: next });
  } catch (err) {
    console.error('PUT /api/settings error:', err);
    return NextResponse.json({ message: 'Failed to save system settings.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureFleetSchema();
    const body = await req.json().catch(() => ({}));

    // Super Admin ONLY: Factory Reset
    if (body?.action === 'reset_database') {
      const auth = await requireAuth(req, canManageUsers);
      if (auth.response) return auth.response;

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.query('DELETE FROM trip_logs');
        await conn.query('DELETE FROM assignment_logs');
        await conn.query('DELETE FROM fuel_logs');
        await conn.query('DELETE FROM maintenance_logs');
        await conn.query('DELETE FROM vehicles');
        await conn.query('DELETE FROM drivers');
        await conn.query('DELETE FROM stations');
        await seedDefaultSettingsAndCms(conn, true);
        await seedInitialFleetData(conn);
        await conn.commit();
      } catch (txErr) {
        await conn.rollback();
        throw txErr;
      } finally {
        conn.release();
      }

      await logFleetAudit(
        auth.user,
        'RESET_DATABASE',
        'system',
        'fleet_db',
        `Super Admin ${auth.user.username} reset fleet database to initial seed data.`
      );

      const bootstrap = await fetchBootstrapPayload();
      return NextResponse.json({ ok: true, ...bootstrap });
    }

    // Add CMS Item (Super Admin & Fleet Manager)
    const auth = await requireAuth(req, canManageSettings);
    if (auth.response) return auth.response;

    const category = String(body?.category ?? '') as keyof CMSData;
    const item = String(body?.item ?? '').trim();

    if (!VALID_CMS_CATEGORIES.includes(category) || !item) {
      return NextResponse.json(
        { message: 'Valid CMS category and non-empty option label are required.' },
        { status: 400 }
      );
    }

    const [dup] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM cms_items WHERE category = ? AND LOWER(value) = LOWER(?) LIMIT 1',
      [category, item]
    );
    if (dup.length > 0) {
      return NextResponse.json(
        { message: `"${item}" already exists in ${category}.` },
        { status: 409 }
      );
    }

    await pool.query('INSERT INTO cms_items (category, value) VALUES (?, ?)', [
      category,
      item,
    ]);

    await logFleetAudit(
      auth.user,
      'ADD_CMS_ITEM',
      'cms',
      category,
      `Added "${item}" to CMS category ${category}.`
    );

    const payload = await fetchBootstrapPayload();
    return NextResponse.json({ cmsData: payload.cmsData }, { status: 201 });
  } catch (err) {
    console.error('POST /api/settings error:', err);
    return NextResponse.json({ message: 'Failed to process settings request.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, canManageSettings);
  if (auth.response) return auth.response;

  try {
    await ensureFleetSchema();
    const body = await req.json().catch(() => ({}));
    const category = String(body?.category ?? '') as keyof CMSData;
    const item = String(body?.item ?? '').trim();

    if (!VALID_CMS_CATEGORIES.includes(category) || !item) {
      return NextResponse.json(
        { message: 'Valid CMS category and item are required.' },
        { status: 400 }
      );
    }

    const [countRows] = await pool.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS cnt FROM cms_items WHERE category = ?',
      [category]
    );
    if (Number(countRows[0]?.cnt ?? 0) <= 1) {
      return NextResponse.json(
        { message: 'Cannot remove the last remaining option in a required CMS category.' },
        { status: 400 }
      );
    }

    await pool.query('DELETE FROM cms_items WHERE category = ? AND value = ?', [
      category,
      item,
    ]);

    await logFleetAudit(
      auth.user,
      'DELETE_CMS_ITEM',
      'cms',
      category,
      `Removed "${item}" from CMS category ${category}.`
    );

    const payload = await fetchBootstrapPayload();
    return NextResponse.json({ cmsData: payload.cmsData });
  } catch (err) {
    console.error('DELETE /api/settings error:', err);
    return NextResponse.json({ message: 'Failed to delete CMS option.' }, { status: 500 });
  }
}
