import { z } from 'zod';
import {
  createDriver,
  createVehicle,
  getDriverById,
  getDrivers,
  getVehicleAssignments,
  getVehicleById,
  getVehicles,
  updateDriver,
  updateVehicle,
} from '../../fleet/repository';
import type { AppTool } from '../types';

const vehicleStatusSchema = z.enum(['AVAILABLE', 'IN_USE', 'MAINTENANCE', 'OUT_OF_SERVICE']);
const driverStatusSchema = z.enum(['ACTIVE', 'INACTIVE']);

const searchDriversSchema = z.object({
  query: z.string().optional(),
  status: driverStatusSchema.optional(),
});

const getDriverSchema = z.object({
  driverId: z.string().min(1),
});

const createDriverSchema = z.object({
  fullName: z.string().min(1),
  phone: z.string().optional(),
  email: z.string().optional(),
  licenseNumber: z.string().optional(),
  licenseExpiryDate: z.string().optional().describe('YYYY-MM-DD'),
  notes: z.string().optional(),
  status: driverStatusSchema.default('ACTIVE'),
});

const updateDriverSchema = z.object({
  driverId: z.string().min(1),
  fullName: z.string().min(1).optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  licenseNumber: z.string().optional(),
  licenseExpiryDate: z.string().optional().describe('YYYY-MM-DD'),
  notes: z.string().optional(),
  status: driverStatusSchema.optional(),
});

const searchVehiclesSchema = z.object({
  query: z.string().optional(),
  status: vehicleStatusSchema.optional(),
});

const getVehicleSchema = z.object({
  vehicleId: z.string().min(1),
});

const createVehicleSchema = z.object({
  name: z.string().min(1),
  registrationNumber: z.string().min(1),
  manufacturer: z.string().optional(),
  model: z.string().optional(),
  year: z.number().int().optional(),
  seatCount: z.number().int().optional(),
  status: vehicleStatusSchema.default('AVAILABLE'),
  testExpiryDate: z.string().optional().describe('YYYY-MM-DD'),
  insuranceExpiryDate: z.string().optional().describe('YYYY-MM-DD'),
  notes: z.string().optional(),
});

const updateVehicleSchema = z.object({
  vehicleId: z.string().min(1),
  name: z.string().min(1).optional(),
  registrationNumber: z.string().min(1).optional(),
  manufacturer: z.string().optional(),
  model: z.string().optional(),
  year: z.number().int().optional(),
  seatCount: z.number().int().optional(),
  status: vehicleStatusSchema.optional(),
  testExpiryDate: z.string().optional().describe('YYYY-MM-DD'),
  insuranceExpiryDate: z.string().optional().describe('YYYY-MM-DD'),
  notes: z.string().optional(),
});

const getAssignmentsSchema = z.object({
  vehicleId: z.string().optional(),
  driverId: z.string().optional(),
  openOnly: z.boolean().optional().default(true),
});

const getExpiringDocumentsSchema = z.object({
  withinDays: z.number().int().min(1).max(365).optional().default(30),
});

export const fleetTools: AppTool<any, any>[] = [
  {
    name: 'search_drivers',
    description: 'Search and list drivers by name, phone, license number, or status.',
    risk: 'read',
    schema: searchDriversSchema,
    execute: async (input: z.infer<typeof searchDriversSchema>) => {
      const drivers = await getDrivers();
      const q = input.query?.trim().toLowerCase() ?? '';
      const filtered = drivers.filter((d) => {
        if (input.status && d.status !== input.status) return false;
        if (!q) return true;
        return [d.fullName, d.phone, d.email, d.licenseNumber].some((v) =>
          v?.toLowerCase().includes(q),
        );
      });
      return { count: filtered.length, drivers: filtered.slice(0, 50) };
    },
  },
  {
    name: 'get_driver',
    description: 'Retrieve driver details by driverId.',
    risk: 'read',
    schema: getDriverSchema,
    execute: async (input: z.infer<typeof getDriverSchema>) => {
      const driver = await getDriverById(input.driverId);
      if (!driver) throw new Error('Driver not found');
      return driver;
    },
  },
  {
    name: 'create_driver',
    description: 'Create a new driver. Requires user confirmation.',
    risk: 'write',
    schema: createDriverSchema,
    summarize: (input) => ({
      toolName: 'create_driver',
      risk: 'write',
      summary: `יצירת נהג חדש: ${input.fullName}`,
      details: {
        שם_מלא: input.fullName,
        טלפון: input.phone,
        מספר_רישיון: input.licenseNumber,
        תוקף_רישיון: input.licenseExpiryDate,
        סטטוס: input.status,
      },
    }),
    execute: async (input: z.infer<typeof createDriverSchema>) => {
      const ref = await createDriver(input);
      return { id: ref.id, created: true };
    },
  },
  {
    name: 'update_driver',
    description: 'Update an existing driver. Requires user confirmation.',
    risk: 'write',
    schema: updateDriverSchema,
    summarize: (input) => ({
      toolName: 'update_driver',
      risk: 'write',
      summary: `עדכון פרטי נהג ${input.driverId}`,
      details: {
        מזהה_נהג: input.driverId,
        שם_מלא: input.fullName,
        טלפון: input.phone,
        סטטוס: input.status,
      },
    }),
    execute: async (input: z.infer<typeof updateDriverSchema>) => {
      const existing = await getDriverById(input.driverId);
      if (!existing) throw new Error('Driver not found');
      await updateDriver(input.driverId, {
        fullName: input.fullName ?? existing.fullName,
        phone: input.phone ?? existing.phone,
        email: input.email ?? existing.email,
        licenseNumber: input.licenseNumber ?? existing.licenseNumber,
        licenseExpiryDate: input.licenseExpiryDate ?? existing.licenseExpiryDate,
        notes: input.notes ?? existing.notes,
        status: input.status ?? existing.status,
      });
      return { id: input.driverId, updated: true };
    },
  },
  {
    name: 'search_vehicles',
    description: 'Search and list vehicles by name, registration number, manufacturer, or status.',
    risk: 'read',
    schema: searchVehiclesSchema,
    execute: async (input: z.infer<typeof searchVehiclesSchema>) => {
      const vehicles = await getVehicles();
      const q = input.query?.trim().toLowerCase() ?? '';
      const filtered = vehicles.filter((v) => {
        if (input.status && v.status !== input.status) return false;
        if (!q) return true;
        return [v.name, v.registrationNumber, v.manufacturer, v.model].some((val) =>
          val?.toLowerCase().includes(q),
        );
      });
      return { count: filtered.length, vehicles: filtered.slice(0, 50) };
    },
  },
  {
    name: 'get_vehicle',
    description: 'Retrieve vehicle details by vehicleId.',
    risk: 'read',
    schema: getVehicleSchema,
    execute: async (input: z.infer<typeof getVehicleSchema>) => {
      const vehicle = await getVehicleById(input.vehicleId);
      if (!vehicle) throw new Error('Vehicle not found');
      return vehicle;
    },
  },
  {
    name: 'create_vehicle',
    description: 'Create a new vehicle. Requires user confirmation.',
    risk: 'write',
    schema: createVehicleSchema,
    summarize: (input) => ({
      toolName: 'create_vehicle',
      risk: 'write',
      summary: `יצירת רכב חדש: ${input.name} (${input.registrationNumber})`,
      details: {
        שם: input.name,
        מספר_רישוי: input.registrationNumber,
        סטטוס: input.status,
      },
    }),
    execute: async (input: z.infer<typeof createVehicleSchema>) => {
      const ref = await createVehicle(input);
      return { id: ref.id, created: true };
    },
  },
  {
    name: 'update_vehicle',
    description: 'Update an existing vehicle. Requires user confirmation.',
    risk: 'write',
    schema: updateVehicleSchema,
    summarize: (input) => ({
      toolName: 'update_vehicle',
      risk: 'write',
      summary: `עדכון פרטי רכב ${input.vehicleId}`,
      details: {
        מזהה_רכב: input.vehicleId,
        שם: input.name,
        מספר_רישוי: input.registrationNumber,
        סטטוס: input.status,
      },
    }),
    execute: async (input: z.infer<typeof updateVehicleSchema>) => {
      const existing = await getVehicleById(input.vehicleId);
      if (!existing) throw new Error('Vehicle not found');
      await updateVehicle(input.vehicleId, {
        name: input.name ?? existing.name,
        registrationNumber: input.registrationNumber ?? existing.registrationNumber,
        manufacturer: input.manufacturer ?? existing.manufacturer,
        model: input.model ?? existing.model,
        year: input.year ?? existing.year,
        seatCount: input.seatCount ?? existing.seatCount,
        status: input.status ?? existing.status,
        condition: existing.condition,
        conditionDescription: existing.conditionDescription,
        testExpiryDate: input.testExpiryDate ?? existing.testExpiryDate,
        insuranceExpiryDate: input.insuranceExpiryDate ?? existing.insuranceExpiryDate,
        safetyOfficerName: existing.safetyOfficerName,
        safetyOfficerPhone: existing.safetyOfficerPhone,
        notes: input.notes ?? existing.notes,
      });
      return { id: input.vehicleId, updated: true };
    },
  },
  {
    name: 'get_vehicle_assignments',
    description: 'Retrieve vehicle-to-driver assignment records.',
    risk: 'read',
    schema: getAssignmentsSchema,
    execute: async (input: z.infer<typeof getAssignmentsSchema>) => {
      const assignments = await getVehicleAssignments();
      const filtered = assignments.filter((a) => {
        if (input.openOnly && a.status !== 'OPEN') return false;
        if (input.vehicleId && a.vehicleId !== input.vehicleId) return false;
        if (input.driverId && a.driverId !== input.driverId) return false;
        return true;
      });
      return {
        count: filtered.length,
        assignments: filtered.slice(0, 50).map((a) => ({
          ...a,
          startAt: a.startAt.toISOString(),
          endAt: a.endAt?.toISOString(),
        })),
      };
    },
  },
  {
    name: 'get_expiring_fleet_documents',
    description:
      'Find vehicles with upcoming or expired test/insurance dates and drivers with upcoming or expired license dates.',
    risk: 'read',
    schema: getExpiringDocumentsSchema,
    execute: async (input: z.infer<typeof getExpiringDocumentsSchema>) => {
      const [vehicles, drivers] = await Promise.all([getVehicles(), getDrivers()]);
      const now = new Date();
      const cutoff = new Date(now.getTime() + input.withinDays * 24 * 60 * 60 * 1000);
      const cutoffStr = cutoff.toISOString().slice(0, 10);

      const vehicleExpirations = vehicles.flatMap((v) => {
        const items: Array<{
          vehicleId: string;
          name: string;
          registrationNumber: string;
          documentType: 'test' | 'insurance';
          expiryDate: string;
        }> = [];
        if (v.testExpiryDate && v.testExpiryDate <= cutoffStr) {
          items.push({
            vehicleId: v.id,
            name: v.name,
            registrationNumber: v.registrationNumber,
            documentType: 'test',
            expiryDate: v.testExpiryDate,
          });
        }
        if (v.insuranceExpiryDate && v.insuranceExpiryDate <= cutoffStr) {
          items.push({
            vehicleId: v.id,
            name: v.name,
            registrationNumber: v.registrationNumber,
            documentType: 'insurance',
            expiryDate: v.insuranceExpiryDate,
          });
        }
        return items;
      });

      const driverExpirations = drivers
        .filter((d) => d.licenseExpiryDate && d.licenseExpiryDate <= cutoffStr)
        .map((d) => ({
          driverId: d.id,
          fullName: d.fullName,
          licenseExpiryDate: d.licenseExpiryDate,
        }));

      return {
        withinDays: input.withinDays,
        vehicleExpirations,
        driverExpirations,
      };
    },
  },
];
