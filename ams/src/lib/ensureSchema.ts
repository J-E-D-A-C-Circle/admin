import { poolConnection } from '@/db';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';

let schemaReadyPromise: Promise<void> | null = null;

interface ColumnTypeRow extends RowDataPacket {
  COLUMN_TYPE?: string;
  DATA_TYPE?: string;
  COLUMN_NAME?: string;
}

interface IdRow extends RowDataPacket {
  id: number;
}

async function runSchemaMigrations() {
  try {
    // 1. Migrate assets.status enum: Disposed -> Obsolete, Missing -> Obsolete, add Auctioned
    const [assetStatusCols] = await poolConnection.query<ColumnTypeRow[]>(
      `SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS 
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assets' AND COLUMN_NAME = 'status'`
    );
    const assetStatusType = assetStatusCols?.[0]?.COLUMN_TYPE || '';
    if (
      assetStatusType.includes('Disposed') ||
      assetStatusType.includes('Missing') ||
      !assetStatusType.includes('Obsolete') ||
      !assetStatusType.includes('Auctioned')
    ) {
      await poolConnection.query(
        `ALTER TABLE assets MODIFY COLUMN status ENUM('Active','Under_Maintenance','Damaged','Missing','Disposed','Obsolete','Auctioned') NOT NULL DEFAULT 'Active'`
      );
      await poolConnection.query(`UPDATE assets SET status = 'Obsolete' WHERE status IN ('Disposed', 'Missing')`);
      await poolConnection.query(
        `ALTER TABLE assets MODIFY COLUMN status ENUM('Active','Under_Maintenance','Damaged','Obsolete','Auctioned') NOT NULL DEFAULT 'Active'`
      );
    }

    // 2. Migrate asset_history.action_type enum: Disposed -> Obsolete
    const [historyCols] = await poolConnection.query<ColumnTypeRow[]>(
      `SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS 
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'asset_history' AND COLUMN_NAME = 'action_type'`
    );
    const historyType = historyCols?.[0]?.COLUMN_TYPE || '';
    if (historyType.includes('Disposed') || !historyType.includes('Obsolete')) {
      await poolConnection.query(
        `ALTER TABLE asset_history MODIFY COLUMN action_type ENUM('Created','Updated','StationChange','DepartmentChange','EmployeeReassignment','StatusChange','Disposed','Obsolete','MaintenanceLogged') NOT NULL`
      );
      await poolConnection.query(`UPDATE asset_history SET action_type = 'Obsolete' WHERE action_type = 'Disposed'`);
      await poolConnection.query(
        `ALTER TABLE asset_history MODIFY COLUMN action_type ENUM('Created','Updated','StationChange','DepartmentChange','EmployeeReassignment','StatusChange','Obsolete','MaintenanceLogged') NOT NULL`
      );
    }

    // 3. Ensure all 16 Ghana Regions, 26 DVLA Stations, and comprehensive Asset Categories & Subcategories exist
    const allRegions = [
      { name: 'Greater Accra', code: 'GAR' },
      { name: 'Ashanti', code: 'ASH' },
      { name: 'Eastern', code: 'EAS' },
      { name: 'Western', code: 'WES' },
      { name: 'Northern', code: 'NOR' },
      { name: 'Volta', code: 'VOL' },
      { name: 'Central', code: 'CEN' },
      { name: 'Bono', code: 'BON' },
      { name: 'Bono East', code: 'BOE' },
      { name: 'Ahafo', code: 'AHA' },
      { name: 'Western North', code: 'WNR' },
      { name: 'Oti', code: 'OTI' },
      { name: 'Savannah', code: 'SAV' },
      { name: 'North East', code: 'NER' },
      { name: 'Upper East', code: 'UER' },
      { name: 'Upper West', code: 'UWR' },
    ];
    const regionIdByCode = new Map<string, number>();
    for (const reg of allRegions) {
      const [existing] = await poolConnection.query<IdRow[]>(
        `SELECT id FROM regions WHERE code = ? OR name = ? LIMIT 1`,
        [reg.code, reg.name]
      );
      if (existing?.length) {
        regionIdByCode.set(reg.code, existing[0].id);
      } else {
        const [ins] = await poolConnection.query<ResultSetHeader>(
          `INSERT INTO regions (name, code) VALUES (?, ?)`,
          [reg.name, reg.code]
        );
        regionIdByCode.set(reg.code, ins.insertId);
      }
    }

    const allCategories: Array<{
      name: string;
      code: string;
      subcats: Array<{ name: string; code: string }>;
    }> = [
      {
        name: 'IT Equipment',
        code: 'IT',
        subcats: [
          { name: 'Laptop', code: 'LAP' },
          { name: 'Desktop', code: 'DES' },
          { name: 'Monitor', code: 'MON' },
          { name: 'Tablet', code: 'TBL' },
          { name: 'Printer', code: 'PRI' },
          { name: 'Scanner', code: 'SCN' },
          { name: 'Router', code: 'RTR' },
          { name: 'Switch', code: 'SWT' },
          { name: 'Server', code: 'SRV' },
        ],
      },
      {
        name: 'Furniture',
        code: 'FUR',
        subcats: [
          { name: 'Chair', code: 'CHA' },
          { name: 'Table', code: 'TAB' },
          { name: 'Office Desk', code: 'DSK' },
          { name: 'Cabinet', code: 'CAB' },
          { name: 'Bookshelf & Rack', code: 'SHF' },
        ],
      },
      {
        name: 'Vehicles',
        code: 'VEH',
        subcats: [
          { name: 'Pickup', code: 'PIC' },
          { name: 'SUV', code: 'SUV' },
          { name: 'Saloon Car', code: 'SAL' },
          { name: 'Bus / Van', code: 'BUS' },
          { name: 'Motorcycle', code: 'MOT' },
        ],
      },
      {
        name: 'Electrical Equipment',
        code: 'ELE',
        subcats: [
          { name: 'Generator', code: 'GEN' },
          { name: 'UPS', code: 'UPS' },
          { name: 'Air Conditioner', code: 'AC' },
          { name: 'Voltage Stabilizer', code: 'STB' },
          { name: 'Refrigerator / Dispenser', code: 'FRG' },
        ],
      },
      {
        name: 'Security Equipment',
        code: 'SEC',
        subcats: [
          { name: 'CCTV Camera', code: 'CCT' },
          { name: 'Access Control', code: 'ACS' },
          { name: 'Metal Detector', code: 'MET' },
          { name: 'Fire Extinguisher', code: 'FIR' },
        ],
      },
      {
        name: 'Office Equipment',
        code: 'OFF',
        subcats: [
          { name: 'Shredder', code: 'SHR' },
          { name: 'Projector', code: 'PRJ' },
          { name: 'Photocopier', code: 'PHC' },
          { name: 'Binding Machine', code: 'BND' },
        ],
      },
      {
        name: 'Stationary',
        code: 'STN',
        subcats: [
          { name: 'Paper & Envelopes', code: 'PAP' },
          { name: 'Toners & Ink', code: 'TON' },
          { name: 'Pens & Markers', code: 'PEN' },
          { name: 'Files & Folders', code: 'FIL' },
          { name: 'Forms & Registers', code: 'FRM' },
        ],
      },
      {
        name: 'Biometric & Licensing',
        code: 'BIO',
        subcats: [
          { name: 'Smart Card Printer', code: 'CRD' },
          { name: 'Biometric Scanner', code: 'BMS' },
          { name: 'Signature Pad', code: 'SIG' },
          { name: 'ID Capture Camera', code: 'CAM' },
        ],
      },
      {
        name: 'Vehicle Inspection',
        code: 'INS',
        subcats: [
          { name: 'Brake Tester', code: 'BRK' },
          { name: 'Emission Analyzer', code: 'EMI' },
          { name: 'Headlight Aligner', code: 'HDL' },
          { name: 'Diagnostic Scanner (OBD)', code: 'OBD' },
        ],
      },
      {
        name: 'Communication Equipment',
        code: 'COM',
        subcats: [
          { name: 'IP Telephone', code: 'IPH' },
          { name: 'Radio Transceiver', code: 'RAD' },
          { name: 'PA & Queue System', code: 'PAS' },
        ],
      },
      {
        name: 'Building & Infrastructure',
        code: 'BLD',
        subcats: [
          { name: 'Solar Power System', code: 'SOL' },
          { name: 'Water Storage & Pump', code: 'WAT' },
          { name: 'Office Building / Structure', code: 'STR' },
        ],
      },
    ];
    for (const cat of allCategories) {
      const [existingCat] = await poolConnection.query<IdRow[]>(
        `SELECT id FROM asset_categories WHERE code = ? OR name = ? LIMIT 1`,
        [cat.code, cat.name]
      );
      let catId: number;
      if (existingCat?.length) {
        catId = existingCat[0].id;
      } else {
        const [insCat] = await poolConnection.query<ResultSetHeader>(
          `INSERT INTO asset_categories (name, code) VALUES (?, ?)`,
          [cat.name, cat.code]
        );
        catId = insCat.insertId;
      }
      for (const sc of cat.subcats) {
        const [existsSc] = await poolConnection.query<IdRow[]>(
          `SELECT id FROM asset_subcategories WHERE code = ? LIMIT 1`,
          [sc.code]
        );
        if (!existsSc?.length) {
          await poolConnection.query(
            `INSERT INTO asset_subcategories (category_id, name, code) VALUES (?, ?, ?)`,
            [catId, sc.name, sc.code]
          );
        }
      }
    }

    // 4. Remove Regional Manager & Station Manager roles (migrate any users to Asset Officer)
    const [removedRoles] = await poolConnection.query<IdRow[]>(
      `SELECT id FROM roles WHERE name IN ('Regional Manager', 'Station Manager')`
    );
    if (removedRoles && removedRoles.length > 0) {
      const [officerRole] = await poolConnection.query<IdRow[]>(
        `SELECT id FROM roles WHERE name = 'Asset Officer' LIMIT 1`
      );
      const officerRoleId = officerRole?.[0]?.id;
      const removedIds = removedRoles.map((r) => r.id);

      // Remove old demo accounts if present
      await poolConnection.query(
        `DELETE FROM users WHERE username IN ('rm_accra', 'sm_tema') AND role_id IN (?)`,
        [removedIds]
      );

      if (officerRoleId) {
        await poolConnection.query(
          `UPDATE users SET role_id = ? WHERE role_id IN (?)`,
          [officerRoleId, removedIds]
        );
      }

      await poolConnection.query(`DELETE FROM roles WHERE id IN (?)`, [removedIds]);
    }

    // 5. Ensure users.is_active & users.last_login_at columns exist
    const [userCols] = await poolConnection.query<ColumnTypeRow[]>(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME IN ('is_active', 'last_login_at')`
    );
    const existingUserCols = new Set((userCols || []).map((c) => c.COLUMN_NAME));
    if (!existingUserCols.has('is_active')) {
      await poolConnection.query(`ALTER TABLE users ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER station_id`);
    }
    if (!existingUserCols.has('last_login_at')) {
      await poolConnection.query(`ALTER TABLE users ADD COLUMN last_login_at DATETIME NULL AFTER is_active`);
    }

    // 6. Ensure performance indexes exist
    const indexDefs = [
      { table: 'assets', name: 'idx_assets_status', cols: 'status' },
      { table: 'assets', name: 'idx_assets_cat_station', cols: 'category_id, station_id' },
      { table: 'asset_transfers', name: 'idx_transfers_date', cols: 'transfer_date' },
      { table: 'audit_logs', name: 'idx_audit_created_at', cols: 'created_at' },
    ];
    for (const idx of indexDefs) {
      try {
        const [found] = await poolConnection.query<RowDataPacket[]>(
          `SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
          [idx.table, idx.name]
        );
        if (!found?.length) {
          await poolConnection.query(`CREATE INDEX ${idx.name} ON ${idx.table} (${idx.cols})`);
        }
      } catch (idxErr) {
        console.error(`ensureSchema index warning (${idx.name}):`, idxErr);
      }
    }

    // 6b. Ensure extended station metadata columns exist (code, city, latitude, longitude, address, phone)
    const [stationCols] = await poolConnection.query<ColumnTypeRow[]>(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'stations'`
    );
    const existingStationCols = new Set((stationCols || []).map((c) => c.COLUMN_NAME));
    const stationColDefs: Array<{ name: string; ddl: string }> = [
      { name: 'code', ddl: 'ALTER TABLE stations ADD COLUMN code VARCHAR(20) NULL AFTER region_id' },
      { name: 'city', ddl: 'ALTER TABLE stations ADD COLUMN city VARCHAR(150) NULL AFTER code' },
      { name: 'latitude', ddl: 'ALTER TABLE stations ADD COLUMN latitude DECIMAL(10,6) NULL AFTER city' },
      { name: 'longitude', ddl: 'ALTER TABLE stations ADD COLUMN longitude DECIMAL(10,6) NULL AFTER latitude' },
      { name: 'address', ddl: 'ALTER TABLE stations ADD COLUMN address VARCHAR(255) NULL AFTER longitude' },
      { name: 'phone', ddl: 'ALTER TABLE stations ADD COLUMN phone VARCHAR(50) NULL AFTER address' },
    ];
    for (const col of stationColDefs) {
      if (!existingStationCols.has(col.name)) {
        await poolConnection.query(col.ddl);
      }
    }

    // 6c. Ensure all 26 DVLA Operational Stations exist and have complete metadata
    const allStations = [
      { name: 'DVLA National Head Office', regionCode: 'GAR', code: 'HQ-CAN', city: 'Cantonments, Accra', lat: 5.5786, lng: -0.1748, address: 'Jawaharlal Nehru Road, Cantonments, Accra', phone: '+233 302 766 857' },
      { name: 'Accra Main (37)', regionCode: 'GAR', code: 'GAR-37', city: 'Accra', lat: 5.5898, lng: -0.1834, address: 'Liberation Road, Opposite 37 Military Hospital, Accra', phone: '+233 302 774 233' },
      { name: 'Tema', regionCode: 'GAR', code: 'GAR-TEM', city: 'Tema', lat: 5.6698, lng: -0.0166, address: 'Community 1, Near Harbour Roundabout, Tema', phone: '+233 303 202 119' },
      { name: 'Weija', regionCode: 'GAR', code: 'GAR-WEI', city: 'Weija, Accra West', lat: 5.5732, lng: -0.3341, address: 'Mallam-Kasoa Highway, Weija Junction', phone: '+233 302 850 491' },
      { name: 'Amasaman', regionCode: 'GAR', code: 'GAR-AMA', city: 'Amasaman', lat: 5.7000, lng: -0.3000, address: 'Accra-Nsawam Road, Ga West District', phone: '+233 302 912 344' },
      { name: 'Madina', regionCode: 'GAR', code: 'GAR-MAD', city: 'Madina, Accra East', lat: 5.6700, lng: -0.1667, address: 'Atomic Junction, Madina District', phone: '+233 302 501 882' },
      { name: 'Kumasi Main', regionCode: 'ASH', code: 'ASH-KMA', city: 'Kumasi', lat: 6.6713, lng: -1.6111, address: 'Asokwa Industrial Area, Kumasi', phone: '+233 322 023 456' },
      { name: 'Obuasi', regionCode: 'ASH', code: 'ASH-OBU', city: 'Obuasi', lat: 6.2022, lng: -1.6756, address: 'Near AGA Central Sports Club, Obuasi', phone: '+233 322 440 120' },
      { name: 'Mampong', regionCode: 'ASH', code: 'ASH-MAM', city: 'Mampong', lat: 7.0627, lng: -1.4003, address: 'Mampong Scarp Road, Ashanti North', phone: '+233 322 222 105' },
      { name: 'Koforidua', regionCode: 'EAS', code: 'EAS-KOF', city: 'Koforidua', lat: 6.0941, lng: -0.2591, address: 'Okodi Memorial Highway, Koforidua', phone: '+233 342 022 341' },
      { name: 'Nkawkaw', regionCode: 'EAS', code: 'EAS-NKA', city: 'Nkawkaw', lat: 6.5500, lng: -0.7667, address: 'Kumasi-Accra By-pass Road, Kwahu Area', phone: '+233 343 122 098' },
      { name: 'Takoradi', regionCode: 'WES', code: 'WES-TAK', city: 'Sekondi-Takoradi', lat: 4.9016, lng: -1.7831, address: 'Harbour Road, Beach Road Area, Takoradi', phone: '+233 312 021 990' },
      { name: 'Tarkwa', regionCode: 'WES', code: 'WES-TAR', city: 'Tarkwa', lat: 5.3018, lng: -1.9842, address: 'UMaT Enclave, Tarkwa-Bogoso Road', phone: '+233 312 320 445' },
      { name: 'Tamale', regionCode: 'NOR', code: 'NOR-TAM', city: 'Tamale', lat: 9.4008, lng: -0.8393, address: 'Bolgatanga Road, Education Ridge, Tamale', phone: '+233 372 022 713' },
      { name: 'Ho', regionCode: 'VOL', code: 'VOL-HO', city: 'Ho', lat: 6.6101, lng: 0.4786, address: 'Civic Centre Road, Ho Central', phone: '+233 362 026 512' },
      { name: 'Aflao', regionCode: 'VOL', code: 'VOL-AFL', city: 'Aflao', lat: 6.1189, lng: 1.1894, address: 'Togo Border Enclave, Aflao Commercial Sector', phone: '+233 362 530 112' },
      { name: 'Cape Coast', regionCode: 'CEN', code: 'CEN-CPC', city: 'Cape Coast', lat: 5.1054, lng: -1.2466, address: 'Pedu Junction, Accra-Takoradi Highway', phone: '+233 332 132 890' },
      { name: 'Winneba', regionCode: 'CEN', code: 'CEN-WIN', city: 'Winneba', lat: 5.3511, lng: -0.6231, address: 'Winneba Junction, Effutu Municipality', phone: '+233 332 321 004' },
      { name: 'Sunyani', regionCode: 'BON', code: 'BON-SUN', city: 'Sunyani', lat: 7.3399, lng: -2.3268, address: 'Fiapre Road, Sunyani Municipality', phone: '+233 352 027 182' },
      { name: 'Techiman', regionCode: 'BOE', code: 'BOE-TEC', city: 'Techiman', lat: 7.5833, lng: -1.9333, address: 'Commercial Market Highway, Techiman', phone: '+233 352 522 301' },
      { name: 'Goaso', regionCode: 'AHA', code: 'AHA-GOA', city: 'Goaso', lat: 6.8000, lng: -2.5167, address: 'Regional Coordinating Council Corridor, Goaso', phone: '+233 352 091 102' },
      { name: 'Sefwi Wiawso', regionCode: 'WNR', code: 'WNR-SEF', city: 'Sefwi Wiawso', lat: 6.2000, lng: -2.4833, address: 'Dwenase Road, Sefwi Wiawso', phone: '+233 312 094 511' },
      { name: 'Dambai', regionCode: 'OTI', code: 'OTI-DAM', city: 'Dambai', lat: 8.0667, lng: 0.1833, address: 'Lakeside Administrative Enclave, Dambai', phone: '+233 362 195 201' },
      { name: 'Damongo', regionCode: 'SAV', code: 'SAV-DAM', city: 'Damongo', lat: 9.0833, lng: -1.8167, address: 'Mole National Park Road, Damongo', phone: '+233 372 098 710' },
      { name: 'Nalerigu', regionCode: 'NER', code: 'NER-NAL', city: 'Nalerigu', lat: 10.5333, lng: -0.3667, address: 'Gambaga Escarpment Way, Nalerigu', phone: '+233 372 492 019' },
      { name: 'Bolgatanga', regionCode: 'UER', code: 'UER-BOL', city: 'Bolgatanga', lat: 10.7856, lng: -0.8514, address: 'Navrongo Road, Near Regional Hospital, Bolgatanga', phone: '+233 382 022 411' },
      { name: 'Wa', regionCode: 'UWR', code: 'UWR-WA', city: 'Wa', lat: 10.0601, lng: -2.5099, address: 'Kambali Residential Area, Wa', phone: '+233 392 022 190' },
    ];
    for (const st of allStations) {
      const regId = regionIdByCode.get(st.regionCode);
      if (!regId) continue;
      const [existingSt] = await poolConnection.query<IdRow[]>(
        `SELECT id FROM stations WHERE name = ? LIMIT 1`,
        [st.name]
      );
      if (existingSt?.length) {
        await poolConnection.query(
          `UPDATE stations
           SET code = COALESCE(code, ?),
               city = COALESCE(city, ?),
               latitude = COALESCE(latitude, ?),
               longitude = COALESCE(longitude, ?),
               address = COALESCE(address, ?),
               phone = COALESCE(phone, ?)
           WHERE id = ?`,
          [st.code, st.city, st.lat, st.lng, st.address, st.phone, existingSt[0].id]
        );
      } else {
        await poolConnection.query(
          `INSERT INTO stations (name, region_id, code, city, latitude, longitude, address, phone)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [st.name, regId, st.code, st.city, st.lat, st.lng, st.address, st.phone]
        );
      }
    }

    // 7. Convert assets.purchase_value from VARCHAR to DECIMAL(14,2) if needed
    const [pvCol] = await poolConnection.query<ColumnTypeRow[]>(
      `SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assets' AND COLUMN_NAME = 'purchase_value' LIMIT 1`
    );
    if (pvCol?.[0]?.DATA_TYPE && pvCol[0].DATA_TYPE.toLowerCase() !== 'decimal') {
      await poolConnection.query(
        `UPDATE assets SET purchase_value = NULL
         WHERE purchase_value IS NOT NULL AND TRIM(purchase_value) NOT REGEXP '^[0-9]+(\\.[0-9]+)?$'`
      );
      await poolConnection.query(
        `ALTER TABLE assets MODIFY COLUMN purchase_value DECIMAL(14,2) NULL`
      );
    }

    // 8. Convert disposals.realised_value from VARCHAR to DECIMAL(14,2) if needed
    const [rvCol] = await poolConnection.query<ColumnTypeRow[]>(
      `SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'disposals' AND COLUMN_NAME = 'realised_value' LIMIT 1`
    );
    if (rvCol?.[0]?.DATA_TYPE && rvCol[0].DATA_TYPE.toLowerCase() !== 'decimal') {
      await poolConnection.query(
        `UPDATE disposals SET realised_value = NULL
         WHERE realised_value IS NOT NULL AND TRIM(realised_value) NOT REGEXP '^[0-9]+(\\.[0-9]+)?$'`
      );
      await poolConnection.query(
        `ALTER TABLE disposals MODIFY COLUMN realised_value DECIMAL(14,2) NULL`
      );
    }

    // 9. Ensure assets.sub_location column exists
    const [subLocCol] = await poolConnection.query<ColumnTypeRow[]>(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assets' AND COLUMN_NAME = 'sub_location' LIMIT 1`
    );
    if (!subLocCol?.length) {
      await poolConnection.query(
        `ALTER TABLE assets ADD COLUMN sub_location VARCHAR(120) NULL AFTER department_id`
      );
    }

    // 10. Ensure asset_attachments table exists
    await poolConnection.query(`
      CREATE TABLE IF NOT EXISTS asset_attachments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        asset_id VARCHAR(50) NOT NULL,
        file_name VARCHAR(255) NOT NULL,
        doc_type ENUM('Photo','Invoice','Warranty','Other') NOT NULL DEFAULT 'Photo',
        file_url VARCHAR(500) NOT NULL,
        mime_type VARCHAR(100) NULL,
        uploaded_by_user_id INT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_attachments_asset (asset_id),
        CONSTRAINT fk_attachments_asset FOREIGN KEY (asset_id) REFERENCES assets(asset_id) ON DELETE CASCADE,
        CONSTRAINT fk_attachments_user FOREIGN KEY (uploaded_by_user_id) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    // 11. Ensure audit_campaigns & audit_campaign_items tables exist
    await poolConnection.query(`
      CREATE TABLE IF NOT EXISTS audit_campaigns (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        station_id INT NULL,
        category_id INT NULL,
        status ENUM('Active','Completed') NOT NULL DEFAULT 'Active',
        created_by_user_id INT NULL,
        started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        completed_at DATETIME NULL,
        CONSTRAINT fk_campaigns_station FOREIGN KEY (station_id) REFERENCES stations(id) ON DELETE SET NULL,
        CONSTRAINT fk_campaigns_category FOREIGN KEY (category_id) REFERENCES asset_categories(id) ON DELETE SET NULL,
        CONSTRAINT fk_campaigns_user FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    await poolConnection.query(`
      CREATE TABLE IF NOT EXISTS audit_campaign_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        campaign_id INT NOT NULL,
        asset_id VARCHAR(50) NOT NULL,
        status ENUM('Pending','Verified','Missing','Damaged') NOT NULL DEFAULT 'Pending',
        scanned_at DATETIME NULL,
        scanned_by_user_id INT NULL,
        notes TEXT NULL,
        UNIQUE KEY uq_campaign_asset (campaign_id, asset_id),
        CONSTRAINT fk_campaign_items_campaign FOREIGN KEY (campaign_id) REFERENCES audit_campaigns(id) ON DELETE CASCADE,
        CONSTRAINT fk_campaign_items_asset FOREIGN KEY (asset_id) REFERENCES assets(asset_id) ON DELETE CASCADE,
        CONSTRAINT fk_campaign_items_user FOREIGN KEY (scanned_by_user_id) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    // 12. Ensure compliance expiry DATE columns exist on assets
    const [assetComplianceCols] = await poolConnection.query<ColumnTypeRow[]>(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assets'
         AND COLUMN_NAME IN ('warranty_expiry', 'insurance_expiry', 'roadworthy_expiry', 'calibration_due_date')`
    );
    const existingComplianceCols = new Set((assetComplianceCols || []).map((c) => c.COLUMN_NAME));
    const complianceColDefs: Array<{ name: string; ddl: string }> = [
      { name: 'warranty_expiry', ddl: 'ALTER TABLE assets ADD COLUMN warranty_expiry DATE NULL AFTER acquisition_date' },
      { name: 'insurance_expiry', ddl: 'ALTER TABLE assets ADD COLUMN insurance_expiry DATE NULL AFTER warranty_expiry' },
      { name: 'roadworthy_expiry', ddl: 'ALTER TABLE assets ADD COLUMN roadworthy_expiry DATE NULL AFTER insurance_expiry' },
      { name: 'calibration_due_date', ddl: 'ALTER TABLE assets ADD COLUMN calibration_due_date DATE NULL AFTER roadworthy_expiry' },
    ];
    for (const col of complianceColDefs) {
      if (!existingComplianceCols.has(col.name)) {
        await poolConnection.query(col.ddl);
      }
    }

    // 13. Ensure vendor_name and repair_cost_ghs exist on maintenance_schedules
    const [maintCols] = await poolConnection.query<ColumnTypeRow[]>(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'maintenance_schedules'
         AND COLUMN_NAME IN ('vendor_name', 'repair_cost_ghs')`
    );
    const existingMaintCols = new Set((maintCols || []).map((c) => c.COLUMN_NAME));
    if (!existingMaintCols.has('vendor_name')) {
      await poolConnection.query(
        `ALTER TABLE maintenance_schedules ADD COLUMN vendor_name VARCHAR(150) NULL AFTER odometer_reading`
      );
    }
    if (!existingMaintCols.has('repair_cost_ghs')) {
      await poolConnection.query(
        `ALTER TABLE maintenance_schedules ADD COLUMN repair_cost_ghs DECIMAL(14,2) NULL AFTER vendor_name`
      );
    }

    // 14. Ensure notifications.type enum includes ComplianceExpiring
    const [notifTypeCols] = await poolConnection.query<ColumnTypeRow[]>(
      `SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notifications' AND COLUMN_NAME = 'type' LIMIT 1`
    );
    const notifTypeEnum = notifTypeCols?.[0]?.COLUMN_TYPE || '';
    if (notifTypeEnum && !notifTypeEnum.includes('ComplianceExpiring')) {
      await poolConnection.query(
        `ALTER TABLE notifications MODIFY COLUMN type ENUM('NewAsset','AssetUpdated','AssetMissing','AssetTransferred','VerificationDue','VerificationOverdue','ComplianceExpiring') NOT NULL`
      );
    }

    // 15. Ensure per-user notification_reads table exists
    await poolConnection.query(`
      CREATE TABLE IF NOT EXISTS notification_reads (
        notification_id INT NOT NULL,
        user_id INT NOT NULL,
        read_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (notification_id, user_id),
        CONSTRAINT fk_notif_reads_notif FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE,
        CONSTRAINT fk_notif_reads_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // 16. Ensure relational sub_locations table exists & backfill from existing assets
    await poolConnection.query(`
      CREATE TABLE IF NOT EXISTS sub_locations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(120) NOT NULL,
        station_id INT NOT NULL,
        department_id INT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_sub_locations_station_dept_name (station_id, department_id, name),
        CONSTRAINT fk_sub_locations_station FOREIGN KEY (station_id) REFERENCES stations(id) ON DELETE CASCADE,
        CONSTRAINT fk_sub_locations_dept FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE
      )
    `);

    await poolConnection.query(`
      INSERT IGNORE INTO sub_locations (name, station_id, department_id)
      SELECT DISTINCT TRIM(sub_location), station_id, department_id
      FROM assets
      WHERE sub_location IS NOT NULL AND TRIM(sub_location) <> ''
    `);

    // 17. Ensure assets.old_asset_id column exists for legacy engraved tags
    const [oldIdCols] = await poolConnection.query<ColumnTypeRow[]>(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assets' AND COLUMN_NAME = 'old_asset_id' LIMIT 1`
    );
    if (!oldIdCols?.length) {
      await poolConnection.query(
        `ALTER TABLE assets ADD COLUMN old_asset_id VARCHAR(100) NULL AFTER asset_id`
      );
      await poolConnection.query(
        `CREATE INDEX idx_assets_old_asset_id ON assets (old_asset_id)`
      );
    }

    // 18. Ensure per-account RBAC user_permissions table exists
    await poolConnection.query(`
      CREATE TABLE IF NOT EXISTS user_permissions (
        user_id INT NOT NULL,
        permission_key VARCHAR(64) NOT NULL,
        allowed BOOLEAN NOT NULL,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, permission_key),
        CONSTRAINT fk_user_permissions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);
  } catch (err) {
    console.error('ensureSchema warning:', err);
    // Reset so a subsequent request can retry if DB was warming up
    schemaReadyPromise = null;
  }
}

export function ensureSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = runSchemaMigrations();
  }
  return schemaReadyPromise;
}
