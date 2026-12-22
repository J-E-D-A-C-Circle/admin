'use client';

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import type {
  Vehicle,
  MaintenanceLog,
  FuelLog,
  Station,
  AssignmentLog,
  Driver,
  CMSData,
  TripLog,
  SystemSettings,
  AuthUser,
  FleetAuditLog,
} from '@/types/fleet';
import { DEFAULT_CMS_DATA, DEFAULT_SYSTEM_SETTINGS } from '@/data/mockFleetData';
import { useToast } from '@/components/ui/toast';
import { LogoSpinner } from '@/components/ui/logo-spinner';

export type { SystemSettings } from '@/types/fleet';

interface ApiErrorPayload {
  message?: string;
}

async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });
  const data = (await res.json().catch(() => ({}))) as T & ApiErrorPayload;
  if (!res.ok) {
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  return data;
}

interface FleetContextType {
  currentUser: AuthUser | null;
  loading: boolean;
  vehicles: Vehicle[];
  maintenanceLogs: MaintenanceLog[];
  fuelLogs: FuelLog[];
  assignmentLogs: AssignmentLog[];
  tripLogs: TripLog[];
  stations: Station[];
  systemSettings: SystemSettings;
  drivers: Driver[];
  cmsData: CMSData;
  auditLogs: FleetAuditLog[];
  refreshFleet: () => Promise<void>;
  getVehicleCurrentOdometer: (vehicleId: string) => number;
  addVehicle: (vehicle: Partial<Vehicle>) => Promise<Vehicle>;
  bulkImportVehicles: (
    vehicles: Partial<Vehicle>[]
  ) => Promise<{ importedCount: number; skippedCount: number }>;
  updateVehicle: (vehicle: Vehicle) => Promise<Vehicle>;
  deleteVehicle: (id: string) => Promise<void>;
  addMaintenance: (log: Partial<MaintenanceLog>) => Promise<MaintenanceLog>;
  updateMaintenance: (log: MaintenanceLog) => Promise<MaintenanceLog>;
  resolveMaintenance: (
    logId: string,
    payload: {
      cost: number;
      partsReplaced: string[];
      otherWorkDone?: string;
      odometerReading?: number;
      vendorName?: string;
      invoiceRef?: string;
      serviceDate?: string;
    }
  ) => Promise<MaintenanceLog>;
  deleteMaintenance: (id: string) => Promise<void>;
  renewRoadWorthy: (
    vehicleId: string,
    payload: { newExpiryDate: string; registrationDate: string; cost?: number; notes?: string }
  ) => Promise<void>;
  renewInsurance: (
    vehicleId: string,
    payload: { newExpiryDate: string; policyNumber: string; company: string }
  ) => Promise<void>;
  addFuel: (log: Partial<FuelLog>) => Promise<FuelLog>;
  updateFuel: (log: FuelLog) => Promise<FuelLog>;
  deleteFuel: (id: string) => Promise<void>;
  addTrip: (trip: Partial<TripLog>) => Promise<TripLog>;
  updateTrip: (trip: TripLog) => Promise<TripLog>;
  completeTrip: (
    tripId: string,
    payload: { endOdometer: number; returnTime: string; notes?: string }
  ) => Promise<TripLog>;
  deleteTrip: (id: string) => Promise<void>;
  reassignVehicle: (vehicleId: string, stationId: string, driver: string) => Promise<void>;
  updateSettings: (settings: Partial<SystemSettings>) => Promise<void>;
  addStation: (station: Partial<Station>) => Promise<Station>;
  updateStation: (station: Station) => Promise<Station>;
  deleteStation: (stationId: string) => Promise<void>;
  addDriver: (driver: Partial<Driver>) => Promise<Driver>;
  updateDriver: (driver: Driver) => Promise<Driver>;
  deleteDriver: (id: string) => Promise<void>;
  addCMSItem: (category: keyof CMSData, item: string) => Promise<boolean>;
  deleteCMSItem: (category: keyof CMSData, item: string) => Promise<boolean>;
  resetDatabase: () => Promise<void>;
  simulateFleetTravel: () => Promise<void>;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
}

const FleetContext = createContext<FleetContextType | undefined>(undefined);

export function FleetProvider({
  children,
  initialUser,
}: {
  children: React.ReactNode;
  initialUser: AuthUser | null;
}) {
  const toast = useToast();
  const [currentUser] = useState<AuthUser | null>(initialUser);
  const [loading, setLoading] = useState(true);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [maintenanceLogs, setMaintenanceLogs] = useState<MaintenanceLog[]>([]);
  const [fuelLogs, setFuelLogs] = useState<FuelLog[]>([]);
  const [assignmentLogs, setAssignmentLogs] = useState<AssignmentLog[]>([]);
  const [tripLogs, setTripLogs] = useState<TripLog[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [cmsData, setCmsData] = useState<CMSData>(DEFAULT_CMS_DATA);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(DEFAULT_SYSTEM_SETTINGS);
  const [auditLogs, setAuditLogs] = useState<FleetAuditLog[]>([]);
  const [theme, setTheme] = useState<'dark' | 'light'>('light');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const storedTheme = localStorage.getItem('fleet-theme');
      setTheme(storedTheme === 'dark' ? 'dark' : 'light');
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const nextTheme = prev === 'dark' ? 'light' : 'dark';
      if (typeof window !== 'undefined') {
        localStorage.setItem('fleet-theme', nextTheme);
      }
      return nextTheme;
    });
  }, []);

  const applyBootstrap = useCallback(
    (data: {
      stations: Station[];
      vehicles: Vehicle[];
      drivers: Driver[];
      maintenanceLogs: MaintenanceLog[];
      fuelLogs: FuelLog[];
      assignmentLogs: AssignmentLog[];
      tripLogs: TripLog[];
      cmsData: CMSData;
      systemSettings: SystemSettings;
      auditLogs?: FleetAuditLog[];
    }) => {
      setStations(data.stations || []);
      setVehicles(data.vehicles || []);
      setDrivers(data.drivers || []);
      setMaintenanceLogs(data.maintenanceLogs || []);
      setFuelLogs(data.fuelLogs || []);
      setAssignmentLogs(data.assignmentLogs || []);
      setTripLogs(data.tripLogs || []);
      setCmsData(data.cmsData || DEFAULT_CMS_DATA);
      setSystemSettings(data.systemSettings || DEFAULT_SYSTEM_SETTINGS);
      if (data.auditLogs) setAuditLogs(data.auditLogs);
    },
    []
  );

  const refreshFleet = useCallback(async () => {
    const data = await apiJson<{
      stations: Station[];
      vehicles: Vehicle[];
      drivers: Driver[];
      maintenanceLogs: MaintenanceLog[];
      fuelLogs: FuelLog[];
      assignmentLogs: AssignmentLog[];
      tripLogs: TripLog[];
      cmsData: CMSData;
      systemSettings: SystemSettings;
      auditLogs: FleetAuditLog[];
    }>('/api/fleet/bootstrap');
    applyBootstrap(data);
  }, [applyBootstrap]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await refreshFleet();
      } catch (err) {
        console.error('Fleet bootstrap failed:', err);
        if (active) {
          toast.error(
            err instanceof Error ? err.message : 'Unable to connect to fleet database.',
            'Database Connection Error'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshFleet, toast]);

  const getVehicleCurrentOdometer = useCallback(
    (vehicleId: string): number => {
      const v = vehicles.find((u) => u.id === vehicleId);
      const base = v ? v.baseMileage : 0;
      const lastSvc = v ? v.lastServiceMileage : 0;
      const maxFuel = fuelLogs
        .filter((f) => f.vehicleId === vehicleId)
        .reduce((max, f) => Math.max(max, f.odometerReading), 0);
      const maxTrip = tripLogs
        .filter((t) => t.vehicleId === vehicleId && typeof t.endOdometer === 'number')
        .reduce((max, t) => Math.max(max, t.endOdometer || 0), 0);
      return Math.max(base, lastSvc, maxFuel, maxTrip);
    },
    [vehicles, fuelLogs, tripLogs]
  );

  const addVehicle = useCallback(
    async (newVehicle: Partial<Vehicle>) => {
      const res = await apiJson<{ vehicle: Vehicle }>('/api/vehicles', {
        method: 'POST',
        body: JSON.stringify(newVehicle),
      });
      await refreshFleet();
      return res.vehicle;
    },
    [refreshFleet]
  );

  const bulkImportVehicles = useCallback(
    async (items: Partial<Vehicle>[]) => {
      const res = await apiJson<{ importedCount: number; skippedCount: number }>(
        '/api/vehicles',
        {
          method: 'POST',
          body: JSON.stringify({ action: 'bulk_import', vehicles: items }),
        }
      );
      await refreshFleet();
      return res;
    },
    [refreshFleet]
  );

  const updateVehicle = useCallback(
    async (updatedVehicle: Vehicle) => {
      const res = await apiJson<{ vehicle: Vehicle }>(
        `/api/vehicles/${encodeURIComponent(updatedVehicle.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(updatedVehicle),
        }
      );
      await refreshFleet();
      return res.vehicle;
    },
    [refreshFleet]
  );

  const deleteVehicle = useCallback(
    async (id: string) => {
      await apiJson<{ ok: boolean }>(`/api/vehicles/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await refreshFleet();
    },
    [refreshFleet]
  );

  const reassignVehicle = useCallback(
    async (vehicleId: string, stationId: string, driver: string) => {
      await apiJson<{ vehicle: Vehicle }>(
        `/api/vehicles/${encodeURIComponent(vehicleId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            action: 'reassign',
            stationId,
            currentDriver: driver,
          }),
        }
      );
      await refreshFleet();
    },
    [refreshFleet]
  );

  const renewRoadWorthy = useCallback(
    async (
      vehicleId: string,
      payload: { newExpiryDate: string; registrationDate: string; cost?: number; notes?: string }
    ) => {
      await apiJson<{ vehicle: Vehicle }>(
        `/api/vehicles/${encodeURIComponent(vehicleId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            action: 'renew_road_worthy',
            ...payload,
          }),
        }
      );
      await refreshFleet();
    },
    [refreshFleet]
  );

  const renewInsurance = useCallback(
    async (
      vehicleId: string,
      payload: { newExpiryDate: string; policyNumber: string; company: string }
    ) => {
      await apiJson<{ vehicle: Vehicle }>(
        `/api/vehicles/${encodeURIComponent(vehicleId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            action: 'renew_insurance',
            ...payload,
          }),
        }
      );
      await refreshFleet();
    },
    [refreshFleet]
  );

  const addMaintenance = useCallback(
    async (newLog: Partial<MaintenanceLog>) => {
      const res = await apiJson<{ maintenanceLog: MaintenanceLog }>('/api/maintenance', {
        method: 'POST',
        body: JSON.stringify(newLog),
      });
      await refreshFleet();
      return res.maintenanceLog;
    },
    [refreshFleet]
  );

  const updateMaintenance = useCallback(
    async (log: MaintenanceLog) => {
      const res = await apiJson<{ maintenanceLog: MaintenanceLog }>(
        `/api/maintenance/${encodeURIComponent(log.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(log),
        }
      );
      await refreshFleet();
      return res.maintenanceLog;
    },
    [refreshFleet]
  );

  const resolveMaintenance = useCallback(
    async (
      logId: string,
      payload: {
        cost: number;
        partsReplaced: string[];
        otherWorkDone?: string;
        odometerReading?: number;
        vendorName?: string;
        invoiceRef?: string;
        serviceDate?: string;
      }
    ) => {
      const res = await apiJson<{ maintenanceLog: MaintenanceLog }>(
        `/api/maintenance/${encodeURIComponent(logId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({ action: 'resolve', ...payload }),
        }
      );
      await refreshFleet();
      return res.maintenanceLog;
    },
    [refreshFleet]
  );

  const deleteMaintenance = useCallback(
    async (id: string) => {
      await apiJson<{ ok: boolean }>(`/api/maintenance/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await refreshFleet();
    },
    [refreshFleet]
  );

  const addFuel = useCallback(
    async (newLog: Partial<FuelLog>) => {
      const res = await apiJson<{ fuelLog: FuelLog }>('/api/fuel', {
        method: 'POST',
        body: JSON.stringify(newLog),
      });
      await refreshFleet();
      return res.fuelLog;
    },
    [refreshFleet]
  );

  const updateFuel = useCallback(
    async (log: FuelLog) => {
      const res = await apiJson<{ fuelLog: FuelLog }>(
        `/api/fuel/${encodeURIComponent(log.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(log),
        }
      );
      await refreshFleet();
      return res.fuelLog;
    },
    [refreshFleet]
  );

  const deleteFuel = useCallback(
    async (id: string) => {
      await apiJson<{ ok: boolean }>(`/api/fuel/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await refreshFleet();
    },
    [refreshFleet]
  );

  const addTrip = useCallback(
    async (trip: Partial<TripLog>) => {
      const res = await apiJson<{ tripLog: TripLog }>('/api/trips', {
        method: 'POST',
        body: JSON.stringify(trip),
      });
      await refreshFleet();
      return res.tripLog;
    },
    [refreshFleet]
  );

  const updateTrip = useCallback(
    async (trip: TripLog) => {
      const res = await apiJson<{ tripLog: TripLog }>(
        `/api/trips/${encodeURIComponent(trip.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(trip),
        }
      );
      await refreshFleet();
      return res.tripLog;
    },
    [refreshFleet]
  );

  const completeTrip = useCallback(
    async (
      tripId: string,
      payload: { endOdometer: number; returnTime: string; notes?: string }
    ) => {
      const res = await apiJson<{ tripLog: TripLog }>(
        `/api/trips/${encodeURIComponent(tripId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({ action: 'complete', ...payload }),
        }
      );
      await refreshFleet();
      return res.tripLog;
    },
    [refreshFleet]
  );

  const deleteTrip = useCallback(
    async (id: string) => {
      await apiJson<{ ok: boolean }>(`/api/trips/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await refreshFleet();
    },
    [refreshFleet]
  );

  const updateSettings = useCallback(
    async (newSettings: Partial<SystemSettings>) => {
      const res = await apiJson<{ systemSettings: SystemSettings }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(newSettings),
      });
      setSystemSettings(res.systemSettings);
    },
    []
  );

  const addStation = useCallback(
    async (newStation: Partial<Station>) => {
      const res = await apiJson<{ station: Station }>('/api/stations', {
        method: 'POST',
        body: JSON.stringify(newStation),
      });
      await refreshFleet();
      return res.station;
    },
    [refreshFleet]
  );

  const updateStation = useCallback(
    async (updatedStation: Station) => {
      const res = await apiJson<{ station: Station }>(
        `/api/stations/${encodeURIComponent(updatedStation.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(updatedStation),
        }
      );
      await refreshFleet();
      return res.station;
    },
    [refreshFleet]
  );

  const deleteStation = useCallback(
    async (stationId: string) => {
      await apiJson<{ ok: boolean }>(`/api/stations/${encodeURIComponent(stationId)}`, {
        method: 'DELETE',
      });
      await refreshFleet();
    },
    [refreshFleet]
  );

  const addDriver = useCallback(
    async (newDriver: Partial<Driver>) => {
      const res = await apiJson<{ driver: Driver }>('/api/drivers', {
        method: 'POST',
        body: JSON.stringify(newDriver),
      });
      await refreshFleet();
      return res.driver;
    },
    [refreshFleet]
  );

  const updateDriver = useCallback(
    async (updatedDriver: Driver) => {
      const res = await apiJson<{ driver: Driver }>(
        `/api/drivers/${encodeURIComponent(updatedDriver.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(updatedDriver),
        }
      );
      await refreshFleet();
      return res.driver;
    },
    [refreshFleet]
  );

  const deleteDriver = useCallback(
    async (id: string) => {
      await apiJson<{ ok: boolean }>(`/api/drivers/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await refreshFleet();
    },
    [refreshFleet]
  );

  const addCMSItem = useCallback(
    async (category: keyof CMSData, item: string): Promise<boolean> => {
      const trimmed = item.trim();
      if (!trimmed) return false;
      try {
        const res = await apiJson<{ cmsData: CMSData }>('/api/settings', {
          method: 'POST',
          body: JSON.stringify({ category, item: trimmed }),
        });
        setCmsData(res.cmsData);
        return true;
      } catch (err) {
        toast.warning(
          err instanceof Error ? err.message : 'Unable to add CMS option.',
          'CMS Update Skipped'
        );
        return false;
      }
    },
    [toast]
  );

  const deleteCMSItem = useCallback(
    async (category: keyof CMSData, item: string): Promise<boolean> => {
      try {
        const res = await apiJson<{ cmsData: CMSData }>('/api/settings', {
          method: 'DELETE',
          body: JSON.stringify({ category, item }),
        });
        setCmsData(res.cmsData);
        return true;
      } catch (err) {
        toast.warning(
          err instanceof Error ? err.message : 'Unable to remove CMS option.',
          'CMS Update Skipped'
        );
        return false;
      }
    },
    [toast]
  );

  const resetDatabase = useCallback(async () => {
    const res = await apiJson<{
      stations: Station[];
      vehicles: Vehicle[];
      drivers: Driver[];
      maintenanceLogs: MaintenanceLog[];
      fuelLogs: FuelLog[];
      assignmentLogs: AssignmentLog[];
      tripLogs: TripLog[];
      cmsData: CMSData;
      systemSettings: SystemSettings;
      auditLogs: FleetAuditLog[];
    }>('/api/settings', {
      method: 'POST',
      body: JSON.stringify({ action: 'reset_database' }),
    });
    applyBootstrap(res);
    toast.success(
      'Database reset successful. All values restored to initial DVLA seeds.',
      'Database Restored'
    );
  }, [applyBootstrap, toast]);

  const simulateFleetTravel = useCallback(async () => {
    try {
      const res = await apiJson<{ fuelLogs: FuelLog[] }>('/api/fuel', {
        method: 'POST',
        body: JSON.stringify({ action: 'simulate' }),
      });
      await refreshFleet();
      toast.success(
        `Simulated ${res.fuelLogs.length} fleet travel dispatch(es) and persisted to database.`,
        'Simulation Complete'
      );
    } catch (err) {
      toast.warning(
        err instanceof Error ? err.message : 'Simulation failed.',
        'Simulation Error'
      );
    }
  }, [refreshFleet, toast]);

  if (loading) {
    return <LogoSpinner fullScreen size="lg" label="Loading DVLA Fleet database..." />;
  }

  return (
    <FleetContext.Provider
      value={{
        currentUser,
        loading,
        vehicles,
        maintenanceLogs,
        fuelLogs,
        assignmentLogs,
        tripLogs,
        stations,
        systemSettings,
        drivers,
        cmsData,
        auditLogs,
        refreshFleet,
        getVehicleCurrentOdometer,
        addVehicle,
        bulkImportVehicles,
        updateVehicle,
        deleteVehicle,
        addMaintenance,
        updateMaintenance,
        resolveMaintenance,
        deleteMaintenance,
        renewRoadWorthy,
        renewInsurance,
        addFuel,
        updateFuel,
        deleteFuel,
        addTrip,
        updateTrip,
        completeTrip,
        deleteTrip,
        reassignVehicle,
        updateSettings,
        addStation,
        updateStation,
        deleteStation,
        addDriver,
        updateDriver,
        deleteDriver,
        addCMSItem,
        deleteCMSItem,
        resetDatabase,
        simulateFleetTravel,
        theme,
        toggleTheme,
      }}
    >
      {children}
    </FleetContext.Provider>
  );
}

export function useFleet() {
  const context = useContext(FleetContext);
  if (!context) {
    throw new Error('useFleet must be used within a FleetProvider');
  }
  return context;
}
