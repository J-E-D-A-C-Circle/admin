import { sql } from 'drizzle-orm';
import { db } from '@/db';
import { EMS_PURPOSES } from '@/lib/ems-constants';

export const DEFAULT_CMS_SETTINGS: Record<string, string> = {
  monthly_imprest_advance: '500.00',
  return_cutoff_day: '5',
  inactivity_alert_days: '7',
  organization_name: 'Driver and Vehicle Licensing Authority (DVLA)',
  sub_vote_label: 'Official Postal Logistics & Expedited Mail Service',
};

let bootstrapped = false;
let bootstrapPromise: Promise<void> | null = null;

async function runBootstrap(): Promise<void> {
  // 1. Create ems_purposes table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ems_purposes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL UNIQUE,
      description VARCHAR(255) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 2. Create ems_settings table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ems_settings (
      setting_key VARCHAR(80) PRIMARY KEY,
      setting_value VARCHAR(500) NOT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 3. Ensure ems_dispatches.purpose is VARCHAR(100) so custom CMS purposes work seamlessly
  try {
    const [cols]: any = await db.execute(sql`
      SHOW COLUMNS FROM ems_dispatches LIKE 'purpose'
    `);
    const colType = String(cols?.[0]?.Type || '').toLowerCase();
    if (colType.startsWith('enum')) {
      await db.execute(sql`
        ALTER TABLE ems_dispatches MODIFY COLUMN purpose VARCHAR(100) NOT NULL
      `);
    }
  } catch (err) {
    console.warn('[EMS CMS] Could not inspect/alter ems_dispatches.purpose:', err);
  }

  // 4. Seed default purposes if table is empty
  const [purposeCountRows]: any = await db.execute(sql`SELECT COUNT(*) AS cnt FROM ems_purposes`);
  const purposeCount = Number(purposeCountRows?.[0]?.cnt ?? 0);
  if (purposeCount === 0) {
    const descriptions: Record<string, string> = {
      'Letter to HQ': 'Official correspondence dispatched to DVLA Headquarters',
      'Letter to Police': 'Regulatory and law-enforcement notifications to Ghana Police Service',
      'Client Letter': 'Direct customer notices, licensing feedback, and formal replies',
      'Court': 'Legal filings, court summons responses, and judicial correspondence',
      'Procurement': 'Tender documents, vendor contracts, and procurement notices',
      'Other': 'General administrative or miscellaneous official mail',
    };
    for (const p of EMS_PURPOSES) {
      await db.execute(
        sql`INSERT IGNORE INTO ems_purposes (name, description) VALUES (${p}, ${descriptions[p] || ''})`
      );
    }
  }

  // 5. Seed default settings if missing
  for (const [key, val] of Object.entries(DEFAULT_CMS_SETTINGS)) {
    await db.execute(
      sql`INSERT IGNORE INTO ems_settings (setting_key, setting_value) VALUES (${key}, ${val})`
    );
  }
}

export async function ensureCmsSchema(): Promise<void> {
  if (bootstrapped) return;
  if (!bootstrapPromise) {
    bootstrapPromise = runBootstrap()
      .then(() => {
        bootstrapped = true;
      })
      .catch((err) => {
        bootstrapPromise = null;
        throw err;
      });
  }
  await bootstrapPromise;
}
