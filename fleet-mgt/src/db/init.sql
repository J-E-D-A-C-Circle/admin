-- ========================================================
-- DVLA FLEET MANAGEMENT SYSTEM DATABASE
-- Database: fleet_db
-- ========================================================

CREATE DATABASE IF NOT EXISTS `fleet_db` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `fleet_db`;

-- 1. USERS TABLE
CREATE TABLE IF NOT EXISTS `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `username` varchar(50) NOT NULL UNIQUE,
  `email` varchar(100) NOT NULL UNIQUE,
  `password_hash` varchar(255) NOT NULL,
  `name` varchar(150) NOT NULL,
  `role` varchar(50) NOT NULL DEFAULT 'Super Admin',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `users` (`id`, `username`, `email`, `password_hash`, `name`, `role`) VALUES
(1, 'admin', 'admin@dvla.gov.gh', '$2a$10$HLKAF3hrbE3doKPN6NULEOdjXfn6o8QMSGDc9WezRIYFsy.dne7.m', 'DVLA Fleet Administrator', 'Super Admin'),
(2, 'fleet_manager', 'fleet.manager@dvla.gov.gh', '$2a$10$HLKAF3hrbE3doKPN6NULEOdjXfn6o8QMSGDc9WezRIYFsy.dne7.m', 'Fleet Manager', 'Fleet Manager'),
(3, 'transport_officer', 'transport.officer@dvla.gov.gh', '$2a$10$HLKAF3hrbE3doKPN6NULEOdjXfn6o8QMSGDc9WezRIYFsy.dne7.m', 'Transport Officer', 'Transport Officer'),
(4, 'fleet_auditor', 'fleet.auditor@dvla.gov.gh', '$2a$10$HLKAF3hrbE3doKPN6NULEOdjXfn6o8QMSGDc9WezRIYFsy.dne7.m', 'Fleet Auditor', 'Fleet Auditor')
ON DUPLICATE KEY UPDATE `password_hash` = VALUES(`password_hash`), `name` = VALUES(`name`), `role` = VALUES(`role`);

-- 2. STATIONS
CREATE TABLE IF NOT EXISTS `stations` (
  `id` varchar(50) NOT NULL,
  `name` varchar(100) NOT NULL,
  `location` varchar(100) NOT NULL,
  `code` varchar(20) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `stations` (`id`, `name`, `location`, `code`) VALUES
('accra', 'Accra Central Hub', 'Greater Accra', 'ACC-01'),
('kumasi', 'Kumasi Regional Station', 'Ashanti Region', 'KMS-02'),
('tema', 'Tema Port Transit Station', 'Greater Accra', 'TMA-03'),
('takoradi', 'Takoradi Harbor Depot', 'Western Region', 'TKD-04')
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

-- 3. DRIVERS
CREATE TABLE IF NOT EXISTS `drivers` (
  `id` varchar(50) NOT NULL,
  `name` varchar(150) NOT NULL,
  `license_number` varchar(50) NOT NULL,
  `phone` varchar(30) NOT NULL,
  `email` varchar(100) NOT NULL,
  `license_class` varchar(20) NOT NULL,
  `station_id` varchar(50) NOT NULL,
  `license_expiry` date NULL,
  `medical_cert_expiry` date NULL,
  `status` varchar(30) NOT NULL DEFAULT 'Active',
  PRIMARY KEY (`id`),
  FOREIGN KEY (`station_id`) REFERENCES `stations`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `drivers` (`id`, `name`, `license_number`, `phone`, `email`, `license_class`, `station_id`, `license_expiry`, `medical_cert_expiry`, `status`) VALUES
('d1', 'Emmanuel Osei', 'DL-2022091', '0244112233', 'emmanuel@dvla.gov.gh', 'Class C', 'accra', '2028-04-15', '2027-08-20', 'Active'),
('d2', 'Kofi Mensah', 'DL-2020188', '0205889900', 'kofi.mensah@dvla.gov.gh', 'Class D', 'kumasi', '2026-10-15', '2027-03-10', 'Active'),
('d3', 'Kwame Owusu', 'DL-2023012', '0277884433', 'kowusu@dvla.gov.gh', 'Class C', 'tema', '2026-12-12', '2027-06-30', 'Active'),
('d4', 'Yaw Boateng', 'DL-2021054', '0555667788', 'yboateng@dvla.gov.gh', 'Class E', 'takoradi', '2028-01-25', '2026-12-10', 'Active'),
('d5', 'Andrews Addo', 'DL-2022415', '0243123456', 'a.addo@dvla.gov.gh', 'Class B', 'accra', '2027-11-01', '2027-11-01', 'Active'),
('d6', 'Amma Serwaa', 'DL-2021889', '0202998877', 'aserwaa@dvla.gov.gh', 'Class B', 'kumasi', '2028-03-18', '2027-09-12', 'Active'),
('d7', 'Ebenezer Tetteh', 'DL-2023901', '0544556677', 'etetteh@dvla.gov.gh', 'Class C', 'tema', '2027-09-30', '2027-05-15', 'Active')
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

-- 4. VEHICLES
CREATE TABLE IF NOT EXISTS `vehicles` (
  `id` varchar(50) NOT NULL,
  `plate_number` varchar(50) NOT NULL,
  `chassis_number` varchar(100) NOT NULL,
  `make` varchar(100) NOT NULL,
  `model` varchar(100) NOT NULL,
  `year_of_manufacture` int NOT NULL,
  `year_of_purchase` int NOT NULL,
  `designation` varchar(100) NOT NULL,
  `status` enum('Active','In Service','Maintenance','Out of Service') NOT NULL DEFAULT 'Active',
  `road_worthy_expiry` date NOT NULL,
  `station_id` varchar(50) NOT NULL,
  `current_driver` varchar(150) NOT NULL,
  `base_mileage` int NOT NULL,
  `fuel_capacity` int NOT NULL,
  `insurance_company` varchar(150) NOT NULL,
  `insurance_policy_number` varchar(100) NOT NULL,
  `insurance_expiry_date` date NOT NULL,
  `last_service_date` date NOT NULL,
  `last_service_mileage` int NOT NULL,
  PRIMARY KEY (`id`),
  FOREIGN KEY (`station_id`) REFERENCES `stations`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `vehicles` (`id`, `plate_number`, `chassis_number`, `make`, `model`, `year_of_manufacture`, `year_of_purchase`, `designation`, `status`, `road_worthy_expiry`, `station_id`, `current_driver`, `base_mileage`, `fuel_capacity`, `insurance_company`, `insurance_policy_number`, `insurance_expiry_date`, `last_service_date`, `last_service_mileage`) VALUES
('1', 'GP-201-22', 'AHTX12E99002130', 'Toyota', 'Hilux Double Cabin', 2021, 2022, 'Operational / Patrol Unit', 'Active', '2027-09-15', 'accra', 'Emmanuel Osei', 42000, 80, 'Enterprise Insurance Co. Ltd', 'POL-ENT-9021-2025', '2027-10-15', '2026-10-12', 43500),
('2', 'GV-405-20', 'JN8AZ01D0092305', 'Nissan', 'Patrol SUV', 2019, 2020, 'Executive Transport', 'In Service', '2026-05-10', 'kumasi', 'Kofi Mensah', 78000, 95, 'SIC Insurance PLC', 'POL-SIC-8812-2025', '2026-06-01', '2026-02-15', 75000),
('3', 'GP-880-23', '1FTFW1E80552019', 'Ford', 'Ranger Wildtrak', 2022, 2023, 'Utility / Field Operations', 'Maintenance', '2026-12-15', 'tema', 'Kwame Owusu', 25000, 80, 'Star Assurance Co. Ltd', 'POL-STA-5541-2025', '2026-12-20', '2026-10-02', 26150),
('4', 'GV-112-21', 'JTDKB20U0018873', 'Toyota', 'HiAce Ambulance', 2020, 2021, 'Ambulance / Emergency Unit', 'Active', '2027-11-20', 'takoradi', 'Yaw Boateng', 105000, 70, 'Vanguard Assurance Co. Ltd', 'POL-VNG-1129-2025', '2027-11-15', '2026-09-20', 104000),
('5', 'GP-701-19', 'MMBJRKB40034291', 'Mitsubishi', 'L200 Pick-Up', 2018, 2019, 'Pool Vehicle', 'Out of Service', '2026-03-01', 'accra', 'Unassigned (In Shop)', 142000, 75, 'Glico General Insurance Ltd', 'POL-GLI-3302-2025', '2026-04-10', '2025-11-10', 135000),
('6', 'GV-220-22', 'AHTX12E99003890', 'Toyota', 'Hilux Single Cabin', 2021, 2022, 'Utility / Field Operations', 'Active', '2027-12-10', 'accra', 'Andrews Addo', 53000, 80, 'Enterprise Insurance Co. Ltd', 'POL-ENT-7782-2025', '2027-12-05', '2026-10-25', 54000),
('7', 'GP-315-21', 'KMHDH4AE9001150', 'Hyundai', 'Elantra Sedan', 2020, 2021, 'Staff Bus / Transport', 'Active', '2027-07-05', 'kumasi', 'Amma Serwaa', 61000, 50, 'SIC Insurance PLC', 'POL-SIC-9910-2025', '2027-07-02', '2026-10-08', 62280),
('8', 'GV-504-23', 'KNEFN22D0089201', 'Kia', 'K2500 Light Truck', 2022, 2023, 'Utility / Field Operations', 'Active', '2027-09-18', 'tema', 'Ebenezer Tetteh', 38000, 65, 'Star Assurance Co. Ltd', 'POL-STA-4491-2025', '2027-09-10', '2026-09-10', 36500)
ON DUPLICATE KEY UPDATE `plate_number` = VALUES(`plate_number`);

-- 5. MAINTENANCE LOGS
CREATE TABLE IF NOT EXISTS `maintenance_logs` (
  `id` varchar(50) NOT NULL,
  `vehicle_id` varchar(50) NOT NULL,
  `service_date` date NOT NULL,
  `service_type` varchar(100) NOT NULL,
  `cost` decimal(10,2) NOT NULL,
  `notes` text,
  `status` varchar(30) NOT NULL DEFAULT 'Pending',
  `parts_replaced` text,
  `other_work_done` text NULL,
  `odometer_reading` int NULL,
  `vendor_name` varchar(150) NULL,
  `invoice_ref` varchar(100) NULL,
  PRIMARY KEY (`id`),
  FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `maintenance_logs` (`id`, `vehicle_id`, `service_date`, `service_type`, `cost`, `notes`, `status`, `parts_replaced`, `other_work_done`, `odometer_reading`, `vendor_name`, `invoice_ref`) VALUES
('m1', '1', '2026-05-12', 'Engine Oil Change', 480.00, 'Standard synthetic oil replacement and oil filter check.', 'Completed', 'Engine Oil, Oil Filter', 'Checked tire pressure and refilled windshield fluid.', 43500, 'DVLA Central Workshop', 'INV-2026-0112'),
('m2', '1', '2026-05-12', 'Air Condition Service', 650.00, 'Flushed AC refrigerant gas and replaced cabin pollen filter.', 'Completed', 'Cabin AC Filter', 'Sanitized ventilation ductwork.', 43510, 'CoolAir Auto Ghana', 'INV-2026-0118'),
('m3', '2', '2026-04-18', 'Brake Pad Replacement', 550.00, 'Front brake pads were completely worn out. Installed heavy-duty ceramics.', 'Completed', 'Brakes', NULL, 79000, 'Kumasi Fleet Auto Care', 'INV-2026-0094'),
('m4', '2', '2026-04-18', 'Battery Replacement', 950.00, 'Replaced failing lead-acid battery with new maintenance-free Varta battery.', 'Completed', 'Battery', NULL, 79000, 'Kumasi Fleet Auto Care', 'INV-2026-0095'),
('m5', '3', '2026-06-02', 'Air Filter Check', 150.00, 'Cleaned cabin filter and replaced primary engine air filter.', 'Completed', 'Air Filter', NULL, 26150, 'Tema Transit Garage', 'INV-2026-0141'),
('m6', '3', '2026-12-05', 'Scheduled Inspection & Repair', 1200.00, 'Transmission fluid flush and check minor oil leak.', 'Scheduled', '', NULL, NULL, 'Tema Transit Garage', NULL),
('m7', '4', '2026-03-20', 'Oxygen Sensor Replacement', 650.00, 'Solved Check Engine Light issue by swapping sensor 1.', 'Completed', 'Oxygen Sensor', NULL, 105100, 'Western Auto Diagnostics', 'INV-2026-0077'),
('m8', '5', '2026-05-30', 'Suspension Overhaul', 3200.00, 'Rebuild rear leaf springs and swap shock absorbers. Overdue repair.', 'Pending', '', NULL, NULL, 'DVLA Central Workshop', NULL),
('m9', '6', '2026-05-25', 'Air Condition Service', 500.00, 'Recharged compressor gas and replaced AC belt.', 'Completed', 'AC Compressor Belt', NULL, 54100, 'CoolAir Auto Ghana', 'INV-2026-0133'),
('m10', '7', '2026-06-08', 'Wheel Alignment & Balance', 250.00, 'Adjusted alignment after driver reported slight pull to the left.', 'Completed', '', NULL, 62280, 'Kumasi Tire Center', 'INV-2026-0155')
ON DUPLICATE KEY UPDATE `cost` = VALUES(`cost`);

-- 6. FUEL LOGS
CREATE TABLE IF NOT EXISTS `fuel_logs` (
  `id` varchar(50) NOT NULL,
  `vehicle_id` varchar(50) NOT NULL,
  `date` date NOT NULL,
  `liters` decimal(10,2) NOT NULL,
  `cost` decimal(10,2) NOT NULL,
  `odometer_reading` int NOT NULL,
  PRIMARY KEY (`id`),
  FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `fuel_logs` (`id`, `vehicle_id`, `date`, `liters`, `cost`, `odometer_reading`) VALUES
('f1', '1', '2026-04-05', 70.00, 1050.00, 42350),
('f2', '1', '2026-04-22', 68.00, 1020.00, 42920),
('f3', '1', '2026-05-08', 72.00, 1080.00, 43510),
('f4', '1', '2026-05-24', 70.00, 1050.00, 44095),
('f5', '1', '2026-06-05', 75.00, 1125.00, 44715),
('f6', '2', '2026-04-10', 85.00, 1275.00, 78500),
('f7', '2', '2026-04-28', 80.00, 1200.00, 79150),
('f8', '2', '2026-05-12', 88.00, 1320.00, 79850),
('f9', '2', '2026-05-30', 82.00, 1230.00, 80480),
('f10', '2', '2026-06-09', 85.00, 1275.00, 81140),
('f11', '3', '2026-05-01', 65.00, 975.00, 25100),
('f12', '3', '2026-05-18', 62.00, 930.00, 25620),
('f13', '3', '2026-06-01', 64.00, 960.00, 26150),
('f14', '4', '2026-04-12', 60.00, 900.00, 105400),
('f15', '4', '2026-05-02', 58.00, 870.00, 105950),
('f16', '4', '2026-05-20', 62.00, 930.00, 106520),
('f17', '4', '2026-06-07', 60.00, 900.00, 107080),
('f18', '6', '2026-04-15', 68.00, 1020.00, 53500),
('f19', '6', '2026-05-10', 72.00, 1080.00, 54100),
('f20', '6', '2026-06-01', 70.00, 1050.00, 54680),
('f21', '7', '2026-04-20', 40.00, 600.00, 61350),
('f22', '7', '2026-05-15', 42.00, 630.00, 61820),
('f23', '7', '2026-06-02', 41.00, 615.00, 62280)
ON DUPLICATE KEY UPDATE `cost` = VALUES(`cost`);

-- 7. ASSIGNMENT LOGS
CREATE TABLE IF NOT EXISTS `assignment_logs` (
  `id` varchar(50) NOT NULL,
  `vehicle_id` varchar(50) NOT NULL,
  `date` date NOT NULL,
  `driver_name` varchar(150) NOT NULL,
  `station_id` varchar(50) NOT NULL,
  `notes` text,
  PRIMARY KEY (`id`),
  FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`),
  FOREIGN KEY (`station_id`) REFERENCES `stations`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `assignment_logs` (`id`, `vehicle_id`, `date`, `driver_name`, `station_id`, `notes`) VALUES
('a1', '1', '2026-05-10', 'Emmanuel Osei', 'accra', 'Initial registry allocation.'),
('a2', '2', '2026-05-12', 'Kofi Mensah', 'kumasi', 'Initial registry allocation.'),
('a3', '3', '2026-05-15', 'Kwame Owusu', 'tema', 'Initial registry allocation.'),
('a4', '4', '2026-05-18', 'Yaw Boateng', 'takoradi', 'Initial registry allocation.'),
('a5', '5', '2026-05-20', 'Unassigned (In Shop)', 'accra', 'Initial registry allocation.'),
('a6', '6', '2026-05-22', 'Andrews Addo', 'accra', 'Initial registry allocation.'),
('a7', '7', '2026-05-25', 'Amma Serwaa', 'kumasi', 'Initial registry allocation.'),
('a8', '8', '2026-05-28', 'Ebenezer Tetteh', 'tema', 'Initial registry allocation.')
ON DUPLICATE KEY UPDATE `driver_name` = VALUES(`driver_name`);

-- 8. CMS ITEMS
CREATE TABLE IF NOT EXISTS `cms_items` (
  `id` int NOT NULL AUTO_INCREMENT,
  `category` varchar(50) NOT NULL,
  `value` varchar(200) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_cms_cat_val` (`category`, `value`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `cms_items` (`category`, `value`) VALUES
('insuranceCompanies', 'Enterprise Insurance Co. Ltd'),
('insuranceCompanies', 'SIC Insurance PLC'),
('insuranceCompanies', 'Star Assurance Co. Ltd'),
('insuranceCompanies', 'Vanguard Assurance Co. Ltd'),
('insuranceCompanies', 'Glico General Insurance Ltd'),
('vehicleDesignations', 'Pool Vehicle'),
('vehicleDesignations', 'Executive Transport'),
('vehicleDesignations', 'Staff Bus / Transport'),
('vehicleDesignations', 'Operational / Patrol Unit'),
('vehicleDesignations', 'Utility / Field Operations'),
('vehicleDesignations', 'Ambulance / Emergency Unit'),
('licenseClasses', 'Class A'),
('licenseClasses', 'Class B'),
('licenseClasses', 'Class C'),
('licenseClasses', 'Class D'),
('licenseClasses', 'Class E'),
('licenseClasses', 'Class F'),
('serviceTypes', 'Air Condition Service'),
('serviceTypes', 'Engine Oil Change'),
('serviceTypes', 'Brake Pad Replacement'),
('serviceTypes', 'Tire Replacement'),
('serviceTypes', 'Battery Replacement'),
('serviceTypes', 'Air Filter Check'),
('serviceTypes', 'Suspension Overhaul'),
('serviceTypes', 'Wheel Alignment & Balance'),
('serviceTypes', 'Oxygen Sensor Replacement'),
('serviceTypes', 'Scheduled Inspection & Repair'),
('serviceTypes', 'Road Worthy Inspection & Certification');

-- 9. SYSTEM SETTINGS
CREATE TABLE IF NOT EXISTS `system_settings` (
  `id` int NOT NULL DEFAULT 1,
  `road_worthy_threshold` int NOT NULL DEFAULT 30,
  `insurance_threshold` int NOT NULL DEFAULT 30,
  `service_reminder_threshold` int NOT NULL DEFAULT 14,
  `service_months_threshold` int NOT NULL DEFAULT 3,
  `service_mileage_threshold` int NOT NULL DEFAULT 5000,
  `admin_name` varchar(150) NOT NULL DEFAULT 'System Admin',
  `admin_branch` varchar(150) NOT NULL DEFAULT 'DVLA Headquarters',
  `fuel_price_per_liter` decimal(10,2) NOT NULL DEFAULT 15.00,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `system_settings` (`id`, `road_worthy_threshold`, `insurance_threshold`, `service_reminder_threshold`, `service_months_threshold`, `service_mileage_threshold`, `admin_name`, `admin_branch`, `fuel_price_per_liter`) VALUES
(1, 30, 30, 14, 3, 5000, 'System Admin', 'DVLA Headquarters', 15.00);

-- 10. TRIP LOGS
CREATE TABLE IF NOT EXISTS `trip_logs` (
  `id` varchar(50) NOT NULL,
  `vehicle_id` varchar(50) NOT NULL,
  `driver_name` varchar(150) NOT NULL,
  `purpose` varchar(255) NOT NULL,
  `origin` varchar(150) NOT NULL,
  `destination` varchar(150) NOT NULL,
  `requesting_department` varchar(150) NOT NULL,
  `authorizing_officer` varchar(150) NOT NULL,
  `departure_time` varchar(40) NOT NULL,
  `return_time` varchar(40) NULL,
  `start_odometer` int NOT NULL,
  `end_odometer` int NULL,
  `distance_km` int NULL,
  `status` varchar(30) NOT NULL DEFAULT 'In Progress',
  `notes` text NULL,
  PRIMARY KEY (`id`),
  FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `trip_logs` (`id`, `vehicle_id`, `driver_name`, `purpose`, `origin`, `destination`, `requesting_department`, `authorizing_officer`, `departure_time`, `return_time`, `start_odometer`, `end_odometer`, `distance_km`, `status`, `notes`) VALUES
('t1', '1', 'Emmanuel Osei', 'Regional Licensing Inspection & Compliance Audit', 'DVLA HQ Accra', 'Tema Regional Office', 'Operations & Compliance', 'Manager Transport', '2026-11-20T08:15', '2026-11-20T16:40', 44715, 44802, 87, 'Completed', 'Completed inspection smoothly with zero incident.'),
('t2', '2', 'Kofi Mensah', 'Executive Transport for Ashanti Regional Director', 'Kumasi Regional Station', 'Sunyani Zonal Office', 'Executive Directorate', 'Assistant Manager', '2026-11-24T07:30', NULL, 81140, NULL, NULL, 'In Progress', 'Two-day official stakeholder engagement.'),
('t3', '6', 'Andrews Addo', 'Number Plate Consignment Delivery', 'Accra Central Hub', 'Koforidua Station', 'Logistics & Stores', 'Fleet Manager', '2026-11-22T09:00', '2026-11-22T15:10', 54680, 54856, 176, 'Completed', 'All 420 plate sets signed off by Koforidua storekeeper.')
ON DUPLICATE KEY UPDATE `status` = VALUES(`status`);

-- 11. AUDIT LOGS
CREATE TABLE IF NOT EXISTS `fleet_audit_logs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `actor_username` varchar(100) NOT NULL,
  `actor_role` varchar(50) NOT NULL,
  `action` varchar(80) NOT NULL,
  `entity_type` varchar(60) NOT NULL,
  `entity_id` varchar(80) NOT NULL,
  `summary` text NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
