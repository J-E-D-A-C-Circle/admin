import { db } from './index';
import * as schema from './schema';
import bcrypt from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';

async function main() {
  console.log('🌱 Seeding DAMS database with Drizzle ORM...');

  console.log('🧹 Clearing existing database tables...');
  const tables = [
    'maintenance_schedules',
    'disposals',
    'notifications',
    'audit_logs',
    'asset_history',
    'asset_verifications',
    'asset_transfers',
    'assets',
    'employees',
    'users',
    'asset_subcategories',
    'asset_categories',
    'departments',
    'stations',
    'regions',
    'roles'
  ];
  await db.execute(sql`SET FOREIGN_KEY_CHECKS = 0`);
  for (const table of tables) {
    await db.execute(sql`TRUNCATE TABLE ${sql.raw(table)}`);
  }
  await db.execute(sql`SET FOREIGN_KEY_CHECKS = 1`);
  console.log('✅ Database cleared.');


  // 1. Roles
  const rolesData = [
    { name: 'Super Admin', description: 'Full system access' },
    { name: 'Asset Officer', description: 'Creates, updates and verifies assets' },
    { name: 'Auditor', description: 'Read-only access to all records' },
  ];

  const rolesMap: Record<string, number> = {};
  for (const r of rolesData) {
    const existing = await db.query.roles.findFirst({
      where: eq(schema.roles.name, r.name),
    });
    if (!existing) {
      const [inserted] = await db.insert(schema.roles).values(r);
      rolesMap[r.name] = inserted.insertId;
    } else {
      rolesMap[r.name] = existing.id;
    }
  }
  console.log(`✅ Roles seeded/loaded`);

  // 2. Regions (All 16 Regions of Ghana)
  const regionData = [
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
  const regionsMap: Record<string, number> = {};
  for (const r of regionData) {
    const existing = await db.query.regions.findFirst({
      where: eq(schema.regions.code, r.code),
    });
    if (!existing) {
      const [inserted] = await db.insert(schema.regions).values(r);
      regionsMap[r.code] = inserted.insertId;
    } else {
      regionsMap[r.code] = existing.id;
    }
  }
  console.log(`✅ Regions seeded/loaded`);

  // 3. Stations (27 Operational DVLA Offices across all 16 Regions)
  const stationData = [
    { name: 'DVLA National Head Office', regionCode: 'GAR', code: 'HQ-CAN', city: 'Cantonments, Accra', latitude: '5.578600', longitude: '-0.174800', address: 'Jawaharlal Nehru Road, Cantonments, Accra', phone: '+233 302 766 857' },
    { name: 'Accra Main (37)', regionCode: 'GAR', code: 'GAR-37', city: 'Accra', latitude: '5.589800', longitude: '-0.183400', address: 'Liberation Road, Opposite 37 Military Hospital, Accra', phone: '+233 302 774 233' },
    { name: 'Tema', regionCode: 'GAR', code: 'GAR-TEM', city: 'Tema', latitude: '5.669800', longitude: '-0.016600', address: 'Community 1, Near Harbour Roundabout, Tema', phone: '+233 303 202 119' },
    { name: 'Weija', regionCode: 'GAR', code: 'GAR-WEI', city: 'Weija, Accra West', latitude: '5.573200', longitude: '-0.334100', address: 'Mallam-Kasoa Highway, Weija Junction', phone: '+233 302 850 491' },
    { name: 'Amasaman', regionCode: 'GAR', code: 'GAR-AMA', city: 'Amasaman', latitude: '5.700000', longitude: '-0.300000', address: 'Accra-Nsawam Road, Ga West District', phone: '+233 302 912 344' },
    { name: 'Madina', regionCode: 'GAR', code: 'GAR-MAD', city: 'Madina, Accra East', latitude: '5.670000', longitude: '-0.166700', address: 'Atomic Junction, Madina District', phone: '+233 302 501 882' },
    { name: 'Kumasi Main', regionCode: 'ASH', code: 'ASH-KMA', city: 'Kumasi', latitude: '6.671300', longitude: '-1.611100', address: 'Asokwa Industrial Area, Kumasi', phone: '+233 322 023 456' },
    { name: 'Obuasi', regionCode: 'ASH', code: 'ASH-OBU', city: 'Obuasi', latitude: '6.202200', longitude: '-1.675600', address: 'Near AGA Central Sports Club, Obuasi', phone: '+233 322 440 120' },
    { name: 'Mampong', regionCode: 'ASH', code: 'ASH-MAM', city: 'Mampong', latitude: '7.062700', longitude: '-1.400300', address: 'Mampong Scarp Road, Ashanti North', phone: '+233 322 222 105' },
    { name: 'Koforidua', regionCode: 'EAS', code: 'EAS-KOF', city: 'Koforidua', latitude: '6.094100', longitude: '-0.259100', address: 'Okodi Memorial Highway, Koforidua', phone: '+233 342 022 341' },
    { name: 'Nkawkaw', regionCode: 'EAS', code: 'EAS-NKA', city: 'Nkawkaw', latitude: '6.550000', longitude: '-0.766700', address: 'Kumasi-Accra By-pass Road, Kwahu Area', phone: '+233 343 122 098' },
    { name: 'Takoradi', regionCode: 'WES', code: 'WES-TAK', city: 'Sekondi-Takoradi', latitude: '4.901600', longitude: '-1.783100', address: 'Harbour Road, Beach Road Area, Takoradi', phone: '+233 312 021 990' },
    { name: 'Tarkwa', regionCode: 'WES', code: 'WES-TAR', city: 'Tarkwa', latitude: '5.301800', longitude: '-1.984200', address: 'UMaT Enclave, Tarkwa-Bogoso Road', phone: '+233 312 320 445' },
    { name: 'Tamale', regionCode: 'NOR', code: 'NOR-TAM', city: 'Tamale', latitude: '9.400800', longitude: '-0.839300', address: 'Bolgatanga Road, Education Ridge, Tamale', phone: '+233 372 022 713' },
    { name: 'Ho', regionCode: 'VOL', code: 'VOL-HO', city: 'Ho', latitude: '6.610100', longitude: '0.478600', address: 'Civic Centre Road, Ho Central', phone: '+233 362 026 512' },
    { name: 'Aflao', regionCode: 'VOL', code: 'VOL-AFL', city: 'Aflao', latitude: '6.118900', longitude: '1.189400', address: 'Togo Border Enclave, Aflao Commercial Sector', phone: '+233 362 530 112' },
    { name: 'Cape Coast', regionCode: 'CEN', code: 'CEN-CPC', city: 'Cape Coast', latitude: '5.105400', longitude: '-1.246600', address: 'Pedu Junction, Accra-Takoradi Highway', phone: '+233 332 132 890' },
    { name: 'Winneba', regionCode: 'CEN', code: 'CEN-WIN', city: 'Winneba', latitude: '5.351100', longitude: '-0.623100', address: 'Winneba Junction, Effutu Municipality', phone: '+233 332 321 004' },
    { name: 'Sunyani', regionCode: 'BON', code: 'BON-SUN', city: 'Sunyani', latitude: '7.339900', longitude: '-2.326800', address: 'Fiapre Road, Sunyani Municipality', phone: '+233 352 027 182' },
    { name: 'Techiman', regionCode: 'BOE', code: 'BOE-TEC', city: 'Techiman', latitude: '7.583300', longitude: '-1.933300', address: 'Commercial Market Highway, Techiman', phone: '+233 352 522 301' },
    { name: 'Goaso', regionCode: 'AHA', code: 'AHA-GOA', city: 'Goaso', latitude: '6.800000', longitude: '-2.516700', address: 'Regional Coordinating Council Corridor, Goaso', phone: '+233 352 091 102' },
    { name: 'Sefwi Wiawso', regionCode: 'WNR', code: 'WNR-SEF', city: 'Sefwi Wiawso', latitude: '6.200000', longitude: '-2.483300', address: 'Dwenase Road, Sefwi Wiawso', phone: '+233 312 094 511' },
    { name: 'Dambai', regionCode: 'OTI', code: 'OTI-DAM', city: 'Dambai', latitude: '8.066700', longitude: '0.183300', address: 'Lakeside Administrative Enclave, Dambai', phone: '+233 362 195 201' },
    { name: 'Damongo', regionCode: 'SAV', code: 'SAV-DAM', city: 'Damongo', latitude: '9.083300', longitude: '-1.816700', address: 'Mole National Park Road, Damongo', phone: '+233 372 098 710' },
    { name: 'Nalerigu', regionCode: 'NER', code: 'NER-NAL', city: 'Nalerigu', latitude: '10.533300', longitude: '-0.366700', address: 'Gambaga Escarpment Way, Nalerigu', phone: '+233 372 492 019' },
    { name: 'Bolgatanga', regionCode: 'UER', code: 'UER-BOL', city: 'Bolgatanga', latitude: '10.785600', longitude: '-0.851400', address: 'Navrongo Road, Near Regional Hospital, Bolgatanga', phone: '+233 382 022 411' },
    { name: 'Wa', regionCode: 'UWR', code: 'UWR-WA', city: 'Wa', latitude: '10.060100', longitude: '-2.509900', address: 'Kambali Residential Area, Wa', phone: '+233 392 022 190' },
  ];
  const stationsMap: Record<string, number> = {};
  for (const s of stationData) {
    const existing = await db.query.stations.findFirst({
      where: eq(schema.stations.name, s.name),
    });
    if (!existing) {
      const [inserted] = await db.insert(schema.stations).values({
        name: s.name,
        regionId: regionsMap[s.regionCode],
        code: s.code,
        city: s.city,
        latitude: s.latitude,
        longitude: s.longitude,
        address: s.address,
        phone: s.phone,
      });
      stationsMap[s.name] = inserted.insertId;
    } else {
      stationsMap[s.name] = existing.id;
    }
  }
  console.log(`✅ Stations seeded/loaded`);

  // 4. Departments
  const deptData = ['Licensing', 'Vehicle Inspection', 'Administration', 'Finance & Accounts', 'IT & Technical Support', 'Customer Service', 'Audit', 'Operations & Security'];
  const deptsMap: Record<string, number> = {};
  for (const d of deptData) {
    const existing = await db.query.departments.findFirst({
      where: eq(schema.departments.name, d),
    });
    if (!existing) {
      const [inserted] = await db.insert(schema.departments).values({ name: d });
      deptsMap[d] = inserted.insertId;
    } else {
      deptsMap[d] = existing.id;
    }
  }
  console.log(`✅ Departments seeded/loaded`);

  // 5. Asset Categories
  const categoryData = [
    { name: 'IT Equipment', code: 'IT' },
    { name: 'Furniture', code: 'FUR' },
    { name: 'Vehicles', code: 'VEH' },
    { name: 'Electrical Equipment', code: 'ELE' },
    { name: 'Security Equipment', code: 'SEC' },
    { name: 'Office Equipment', code: 'OFF' },
    { name: 'Stationary', code: 'STN' },
    { name: 'Biometric & Licensing', code: 'BIO' },
    { name: 'Vehicle Inspection', code: 'INS' },
    { name: 'Communication Equipment', code: 'COM' },
    { name: 'Building & Infrastructure', code: 'BLD' },
  ];
  const catsMap: Record<string, number> = {};
  for (const c of categoryData) {
    const existing = await db.query.assetCategories.findFirst({
      where: eq(schema.assetCategories.code, c.code),
    });
    if (!existing) {
      const [inserted] = await db.insert(schema.assetCategories).values(c);
      catsMap[c.code] = inserted.insertId;
    } else {
      catsMap[c.code] = existing.id;
    }
  }

  // 6. Subcategories
  const subcatData = [
    { categoryCode: 'IT', name: 'Laptop', code: 'LAP' },
    { categoryCode: 'IT', name: 'Desktop', code: 'DES' },
    { categoryCode: 'IT', name: 'Monitor', code: 'MON' },
    { categoryCode: 'IT', name: 'Tablet', code: 'TBL' },
    { categoryCode: 'IT', name: 'Printer', code: 'PRI' },
    { categoryCode: 'IT', name: 'Scanner', code: 'SCN' },
    { categoryCode: 'IT', name: 'Router', code: 'RTR' },
    { categoryCode: 'IT', name: 'Switch', code: 'SWT' },
    { categoryCode: 'IT', name: 'Server', code: 'SRV' },
    { categoryCode: 'FUR', name: 'Chair', code: 'CHA' },
    { categoryCode: 'FUR', name: 'Table', code: 'TAB' },
    { categoryCode: 'FUR', name: 'Office Desk', code: 'DSK' },
    { categoryCode: 'FUR', name: 'Cabinet', code: 'CAB' },
    { categoryCode: 'FUR', name: 'Bookshelf & Rack', code: 'SHF' },
    { categoryCode: 'VEH', name: 'Pickup', code: 'PIC' },
    { categoryCode: 'VEH', name: 'SUV', code: 'SUV' },
    { categoryCode: 'VEH', name: 'Saloon Car', code: 'SAL' },
    { categoryCode: 'VEH', name: 'Bus / Van', code: 'BUS' },
    { categoryCode: 'VEH', name: 'Motorcycle', code: 'MOT' },
    { categoryCode: 'ELE', name: 'Generator', code: 'GEN' },
    { categoryCode: 'ELE', name: 'UPS', code: 'UPS' },
    { categoryCode: 'ELE', name: 'Air Conditioner', code: 'AC' },
    { categoryCode: 'ELE', name: 'Voltage Stabilizer', code: 'STB' },
    { categoryCode: 'ELE', name: 'Refrigerator / Dispenser', code: 'FRG' },
    { categoryCode: 'SEC', name: 'CCTV Camera', code: 'CCT' },
    { categoryCode: 'SEC', name: 'Access Control', code: 'ACS' },
    { categoryCode: 'SEC', name: 'Metal Detector', code: 'MET' },
    { categoryCode: 'SEC', name: 'Fire Extinguisher', code: 'FIR' },
    { categoryCode: 'OFF', name: 'Shredder', code: 'SHR' },
    { categoryCode: 'OFF', name: 'Projector', code: 'PRJ' },
    { categoryCode: 'OFF', name: 'Photocopier', code: 'PHC' },
    { categoryCode: 'OFF', name: 'Binding Machine', code: 'BND' },
    { categoryCode: 'STN', name: 'Paper & Envelopes', code: 'PAP' },
    { categoryCode: 'STN', name: 'Toners & Ink', code: 'TON' },
    { categoryCode: 'STN', name: 'Pens & Markers', code: 'PEN' },
    { categoryCode: 'STN', name: 'Files & Folders', code: 'FIL' },
    { categoryCode: 'STN', name: 'Forms & Registers', code: 'FRM' },
    { categoryCode: 'BIO', name: 'Smart Card Printer', code: 'CRD' },
    { categoryCode: 'BIO', name: 'Biometric Scanner', code: 'BMS' },
    { categoryCode: 'BIO', name: 'Signature Pad', code: 'SIG' },
    { categoryCode: 'BIO', name: 'ID Capture Camera', code: 'CAM' },
    { categoryCode: 'INS', name: 'Brake Tester', code: 'BRK' },
    { categoryCode: 'INS', name: 'Emission Analyzer', code: 'EMI' },
    { categoryCode: 'INS', name: 'Headlight Aligner', code: 'HDL' },
    { categoryCode: 'INS', name: 'Diagnostic Scanner (OBD)', code: 'OBD' },
    { categoryCode: 'COM', name: 'IP Telephone', code: 'IPH' },
    { categoryCode: 'COM', name: 'Radio Transceiver', code: 'RAD' },
    { categoryCode: 'COM', name: 'PA & Queue System', code: 'PAS' },
    { categoryCode: 'BLD', name: 'Solar Power System', code: 'SOL' },
    { categoryCode: 'BLD', name: 'Water Storage & Pump', code: 'WAT' },
    { categoryCode: 'BLD', name: 'Office Building / Structure', code: 'STR' },
  ];
  const subcatsMap: Record<string, number> = {};
  for (const s of subcatData) {
    const existing = await db.query.assetSubcategories.findFirst({
      where: eq(schema.assetSubcategories.code, s.code),
    });
    if (!existing) {
      const [inserted] = await db.insert(schema.assetSubcategories).values({
        categoryId: catsMap[s.categoryCode],
        name: s.name,
        code: s.code,
      });
      subcatsMap[s.code] = inserted.insertId;
    } else {
      subcatsMap[s.code] = existing.id;
    }
  }
  console.log(`✅ Categories & Subcategories seeded/loaded`);

  // 7. Employees
  const empData = [
    { employeeId: 'EMP-GAR-001', name: 'Kwabena Mensah', position: 'Senior Licensing Officer', deptName: 'Licensing', stationName: 'Accra Main (37)' },
    { employeeId: 'EMP-GAR-002', name: 'Yaw Boateng', position: 'IT Support Technician', deptName: 'IT & Technical Support', stationName: 'Accra Main (37)' },
    { employeeId: 'EMP-ASH-001', name: 'Abena Osei', position: 'Administrative Officer', deptName: 'Administration', stationName: 'Kumasi Main' },
    { employeeId: 'EMP-WES-001', name: 'Esi Ansah', position: 'Finance Officer', deptName: 'Finance & Accounts', stationName: 'Takoradi' },
    { employeeId: 'EMP-EAS-001', name: 'Kofi Dede', position: 'Vehicle Inspector', deptName: 'Vehicle Inspection', stationName: 'Koforidua' },
    { employeeId: 'EMP-GAR-003', name: 'Amma Addo', position: 'Customer Relations Executive', deptName: 'Customer Service', stationName: 'Tema' },
  ];
  const empsMap: Record<string, number> = {};
  for (const e of empData) {
    const existing = await db.query.employees.findFirst({
      where: eq(schema.employees.employeeId, e.employeeId),
    });
    if (!existing) {
      const [inserted] = await db.insert(schema.employees).values({
        employeeId: e.employeeId,
        name: e.name,
        position: e.position,
        departmentId: deptsMap[e.deptName],
        stationId: stationsMap[e.stationName],
      });
      empsMap[e.employeeId] = inserted.insertId;
    } else {
      empsMap[e.employeeId] = existing.id;
    }
  }
  console.log(`✅ Employees seeded/loaded`);

  // 8. Users (password: "password123")
  const passwordHash = await bcrypt.hash('password123', 12);
  const userData: Array<{
    username: string;
    name: string;
    email: string;
    roleName: string;
    regionCode?: string;
    stationName?: string;
  }> = [
      { username: 'admin', name: 'Super Admin User', email: 'admin@dvla.gov.gh', roleName: 'Super Admin' },
      { username: 'officer', name: 'Asset Officer One', email: 'officer@dvla.gov.gh', roleName: 'Asset Officer' },
      { username: 'auditor', name: 'National Auditor', email: 'auditor@dvla.gov.gh', roleName: 'Auditor' },
    ];
  const usersMap: Record<string, number> = {};
  for (const u of userData) {
    const existing = await db.query.users.findFirst({
      where: eq(schema.users.username, u.username),
    });
    if (!existing) {
      const [inserted] = await db.insert(schema.users).values({
        username: u.username,
        passwordHash,
        name: u.name,
        email: u.email,
        roleId: rolesMap[u.roleName],
        regionId: u.regionCode ? regionsMap[u.regionCode] : null,
        stationId: u.stationName ? stationsMap[u.stationName] : null,
      });
      usersMap[u.username] = inserted.insertId;
    } else {
      usersMap[u.username] = existing.id;
    }
  }
  console.log(`✅ Users seeded/loaded (password: password123)`);

  const officerId = usersMap['officer'];
  const auditorId = usersMap['auditor'];

  // 9. Assets
  const assetData = [
    {
      assetId: 'DVLA/GAR-37/IT/LAP/001/25', name: 'HP ProBook 450 G8', categoryId: catsMap['IT'], subcategoryId: subcatsMap['LAP'],
      brand: 'HP', model: 'ProBook 450 G8', serialNumber: '5CD12345XYZ', regionId: regionsMap['GAR'],
      stationId: stationsMap['Accra Main (37)'], departmentId: deptsMap['IT & Technical Support'],
      assignedEmployeeId: empsMap['EMP-GAR-002'], acquisitionDate: new Date('2025-01-15'),
      lastVerificationDate: new Date('2026-04-10'), status: 'Active' as const,
    },
    {
      assetId: 'DVLA/GAR-37/IT/SWT/001/25', name: 'Cisco Catalyst 2960-L', categoryId: catsMap['IT'], subcategoryId: subcatsMap['SWT'],
      brand: 'Cisco', model: '2960-L 24-Port', serialNumber: 'SN-CSCO-998877', regionId: regionsMap['GAR'],
      stationId: stationsMap['Accra Main (37)'], departmentId: deptsMap['IT & Technical Support'],
      acquisitionDate: new Date('2025-01-15'), lastVerificationDate: new Date('2026-04-10'), status: 'Active' as const,
    },
    {
      assetId: 'DVLA/ASH-KMA/FUR/CHA/001/25', name: 'Ergonomic Mesh Chair', categoryId: catsMap['FUR'], subcategoryId: subcatsMap['CHA'],
      brand: 'Orthofit', model: 'Task-X', serialNumber: 'SN-ORTO-00192', regionId: regionsMap['ASH'],
      stationId: stationsMap['Kumasi Main'], departmentId: deptsMap['Administration'],
      assignedEmployeeId: empsMap['EMP-ASH-001'], acquisitionDate: new Date('2025-03-10'),
      lastVerificationDate: new Date('2026-05-15'), status: 'Active' as const,
    },
    {
      assetId: 'DVLA/WES-TAK/VEH/PIC/001/24', name: 'Toyota Hilux Double Cabin', categoryId: catsMap['VEH'], subcategoryId: subcatsMap['PIC'],
      brand: 'Toyota', model: 'Hilux 2.4L D-4D', serialNumber: 'ENG-TOY-8849201', regionId: regionsMap['WES'],
      stationId: stationsMap['Takoradi'], departmentId: deptsMap['Operations & Security'],
      assignedEmployeeId: empsMap['EMP-WES-001'], acquisitionDate: new Date('2024-06-01'),
      lastVerificationDate: new Date('2026-03-20'), status: 'Active' as const,
    },
    {
      assetId: 'DVLA/GAR-37/ELE/GEN/001/23', name: '150kVA Cummins Generator', categoryId: catsMap['ELE'], subcategoryId: subcatsMap['GEN'],
      brand: 'Cummins', model: 'C150D5', serialNumber: 'SN-CUMM-77332', regionId: regionsMap['GAR'],
      stationId: stationsMap['Accra Main (37)'], departmentId: deptsMap['Operations & Security'],
      acquisitionDate: new Date('2023-11-20'), lastVerificationDate: new Date('2026-01-10'), status: 'Active' as const,
    },
    {
      assetId: 'DVLA/GAR-TEM/SEC/CCT/001/25', name: 'Hikvision IP Dome Camera', categoryId: catsMap['SEC'], subcategoryId: subcatsMap['CCT'],
      brand: 'Hikvision', model: 'DS-2CD2143G0', serialNumber: 'SN-HIK-554422', regionId: regionsMap['GAR'],
      stationId: stationsMap['Tema'], departmentId: deptsMap['Licensing'],
      status: 'Under_Maintenance' as const, acquisitionDate: new Date('2025-07-15'),
      lastVerificationDate: new Date('2026-05-20'),
    },
    {
      assetId: 'DVLA/GAR-TEM/IT/DES/001/25', name: 'Dell OptiPlex 7090 Desktop', categoryId: catsMap['IT'], subcategoryId: subcatsMap['DES'],
      brand: 'Dell', model: 'OptiPlex 7090', serialNumber: 'SN-DELL-88371', regionId: regionsMap['GAR'],
      stationId: stationsMap['Tema'], departmentId: deptsMap['Licensing'],
      status: 'Damaged' as const, acquisitionDate: new Date('2025-02-10'),
      lastVerificationDate: new Date('2026-05-22'),
    },
    {
      assetId: 'DVLA/GAR-37/IT/LAP/002/25', name: 'Lenovo ThinkPad X1 Carbon', categoryId: catsMap['IT'], subcategoryId: subcatsMap['LAP'],
      brand: 'Lenovo', model: 'X1 Carbon Gen 9', serialNumber: 'SN-LEN-9922881', regionId: regionsMap['GAR'],
      stationId: stationsMap['Accra Main (37)'], departmentId: deptsMap['Audit'],
      status: 'Obsolete' as const, acquisitionDate: new Date('2025-05-15'),
      lastVerificationDate: new Date('2026-04-12'),
    },
  ];

  for (const a of assetData) {
    const existing = await db.query.assets.findFirst({
      where: eq(schema.assets.assetId, a.assetId),
    });
    if (!existing) {
      await db.insert(schema.assets).values(a);
      await db.insert(schema.assetHistory).values({
        assetId: a.assetId,
        actionType: 'Created',
        description: 'Asset registered in system',
        userId: officerId,
      });
    }
  }
  console.log(`✅ Sample Assets seeded/loaded`);

  // 10. Sample Transfer
  const transfer = await db.query.assetTransfers.findFirst();
  if (!transfer) {
    await db.insert(schema.assetTransfers).values({
      assetId: 'DVLA/GAR-TEM/SEC/CCT/001/25',
      fromRegionId: regionsMap['GAR'],
      toRegionId: regionsMap['GAR'],
      fromStationId: stationsMap['Accra Main (37)'],
      toStationId: stationsMap['Tema'],
      fromDepartmentId: deptsMap['Operations & Security'],
      toDepartmentId: deptsMap['Licensing'],
      reason: 'Transferred to Tema station for active surveillance installation',
      transferredByUserId: officerId,
    });
  }

  // 11. Sample Verifications
  const verification = await db.query.assetVerifications.findFirst();
  if (!verification) {
    await db.insert(schema.assetVerifications).values([
      { assetId: 'DVLA/GAR-37/IT/LAP/001/25', verificationType: 'Quarterly', status: 'Verified', comments: 'Working perfectly', verifiedByUserId: auditorId },
      { assetId: 'DVLA/GAR-37/IT/LAP/002/25', verificationType: 'Annual', status: 'Missing', comments: 'Not found at desk location', verifiedByUserId: auditorId },
      { assetId: 'DVLA/GAR-TEM/IT/DES/001/25', verificationType: 'Quarterly', status: 'Damaged', comments: 'Motherboard failure due to power surge', verifiedByUserId: officerId },
    ]);
  }

  // 12. Notifications
  const notification = await db.query.notifications.findFirst();
  if (!notification) {
    await db.insert(schema.notifications).values([
      { type: 'AssetTransferred', message: 'Hikvision Camera (DVLA/GAR-TEM/SEC/CCT/001/25) transferred to Tema Station', assetId: 'DVLA/GAR-TEM/SEC/CCT/001/25' },
      { type: 'AssetMissing', message: 'Lenovo ThinkPad (DVLA/GAR-37/IT/LAP/002/25) reported Missing during annual audit', assetId: 'DVLA/GAR-37/IT/LAP/002/25' },
      { type: 'VerificationOverdue', message: 'Verification overdue for Winneba Station assets' },
    ]);
  }

  // 13. Audit Logs
  const audit = await db.query.auditLogs.findFirst();
  if (!audit) {
    await db.insert(schema.auditLogs).values([
      { action: 'Login Success', userId: usersMap['admin'], ipAddress: '192.168.1.10', affectedRecord: 'User: admin' },
      { action: 'Registered Asset', userId: officerId, ipAddress: '192.168.1.12', affectedRecord: 'DVLA/GAR-37/IT/LAP/001/25' },
      { action: 'Transferred Asset', userId: officerId, ipAddress: '192.168.1.12', affectedRecord: 'DVLA/GAR-TEM/SEC/CCT/001/25' },
      { action: 'Verified Asset', userId: auditorId, ipAddress: '192.168.1.15', affectedRecord: 'DVLA/GAR-37/IT/LAP/002/25 - Missing' },
    ]);
  }

  console.log('✅ Seed complete!');
}

main()
  .then(() => {
    console.log('Finished seeding.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('Error seeding database:', err);
    process.exit(1);
  });
