import { z } from 'zod';
import {
  createTrip,
  deleteTrip,
  editTrip,
  getAllTrips,
  getTripById,
  getTripsBetween,
  updateTripStatus,
} from '../../calendar/repository';
import type { Trip } from '../../calendar/trip';
import type { AppTool } from '../types';

const tripStatusSchema = z.enum(['planned', 'confirmed', 'in_progress', 'completed', 'cancelled']);

const serializeTrip = (trip: Trip) => ({
  id: trip.id,
  title: trip.title,
  customerId: trip.customerId,
  customerName: trip.customerName,
  origin: trip.origin,
  destination: trip.destination,
  startAt: trip.startAt.toISOString(),
  endAt: trip.endAt.toISOString(),
  driverId: trip.driverId,
  vehicleId: trip.vehicleId,
  status: trip.status,
  paymentStatus: trip.paymentStatus ?? 'unpaid',
  customerPriceAgorot: trip.customerPriceAgorot,
  driverCostAgorot: trip.driverCostAgorot,
  customerPaidAgorot: trip.customerPaidAgorot ?? 0,
  driverPaidAgorot: trip.driverPaidAgorot ?? 0,
  vatRateBasisPoints: trip.vatRateBasisPoints,
  notes: trip.notes,
});

const searchTripsSchema = z.object({
  startDate: z.string().optional().describe('ISO 8601 start date/time filter (inclusive)'),
  endDate: z.string().optional().describe('ISO 8601 end date/time filter (exclusive)'),
  customerId: z.string().optional().describe('Filter by customer ID'),
  driverId: z.string().optional().describe('Filter by driver ID'),
  vehicleId: z.string().optional().describe('Filter by vehicle ID'),
  status: tripStatusSchema.optional().describe('Filter by trip status'),
});

const getTripSchema = z.object({
  tripId: z.string().min(1).describe('The trip ID'),
});

const createTripSchema = z.object({
  title: z.string().min(1).describe('Trip title'),
  customerId: z.string().min(1).describe('Customer ID'),
  origin: z.string().optional().describe('Origin address or city'),
  destination: z.string().optional().describe('Destination address or city'),
  startAt: z.string().min(1).describe('ISO 8601 start date-time'),
  endAt: z.string().min(1).describe('ISO 8601 end date-time'),
  driverId: z.string().optional().describe('Assigned driver ID'),
  vehicleId: z.string().optional().describe('Assigned vehicle ID'),
  customerPriceAgorot: z.number().int().nonnegative().describe('Customer price in agorot'),
  driverCostAgorot: z.number().int().nonnegative().describe('Driver cost in agorot'),
  vatRateBasisPoints: z.number().int().min(0).max(10000).optional(),
  notes: z.string().optional(),
  allowConflicts: z.boolean().optional().default(false),
});

const updateTripSchema = z.object({
  tripId: z.string().min(1).describe('Trip ID to update'),
  title: z.string().min(1).optional(),
  customerId: z.string().min(1).optional(),
  origin: z.string().optional(),
  destination: z.string().optional(),
  startAt: z.string().optional().describe('ISO 8601 start date-time'),
  endAt: z.string().optional().describe('ISO 8601 end date-time'),
  driverId: z.string().optional(),
  vehicleId: z.string().optional(),
  customerPriceAgorot: z.number().int().nonnegative().optional(),
  driverCostAgorot: z.number().int().nonnegative().optional(),
  notes: z.string().optional(),
  allowConflicts: z.boolean().optional().default(false),
});

const changeTripStatusSchema = z.object({
  tripId: z.string().min(1).describe('Trip ID'),
  status: tripStatusSchema.describe('New trip status'),
  cancellationReason: z.string().optional().describe('Required if status is cancelled'),
});

const deleteTripSchema = z.object({
  tripId: z.string().min(1).describe('Trip ID to delete'),
});

export const tripsTools: AppTool<any, any>[] = [
  {
    name: 'search_trips',
    description:
      'Search trips by date range, customerId, driverId, vehicleId, or status. Returns matching trips.',
    risk: 'read',
    schema: searchTripsSchema,
    execute: async (input: z.infer<typeof searchTripsSchema>) => {
      let trips: Trip[];
      if (input.startDate && input.endDate) {
        const from = new Date(input.startDate);
        const to = new Date(input.endDate);
        if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime())) {
          throw new Error('Invalid startDate or endDate');
        }
        trips = await getTripsBetween(from, to);
      } else {
        trips = await getAllTrips();
        if (input.startDate) {
          const from = new Date(input.startDate);
          if (!Number.isFinite(from.getTime())) throw new Error('Invalid startDate');
          trips = trips.filter((t) => t.startAt >= from);
        }
        if (input.endDate) {
          const to = new Date(input.endDate);
          if (!Number.isFinite(to.getTime())) throw new Error('Invalid endDate');
          trips = trips.filter((t) => t.startAt < to);
        }
      }

      const filtered = trips.filter((t) => {
        if (input.customerId && t.customerId !== input.customerId) return false;
        if (input.driverId && t.driverId !== input.driverId) return false;
        if (input.vehicleId && t.vehicleId !== input.vehicleId) return false;
        if (input.status && t.status !== input.status) return false;
        return true;
      });

      return {
        count: filtered.length,
        trips: filtered.slice(0, 50).map(serializeTrip),
        truncated: filtered.length > 50,
      };
    },
  },
  {
    name: 'get_trip',
    description: 'Retrieve full details of a single trip by its ID.',
    risk: 'read',
    schema: getTripSchema,
    execute: async (input: z.infer<typeof getTripSchema>) => {
      const trip = await getTripById(input.tripId);
      return serializeTrip(trip);
    },
  },
  {
    name: 'create_trip',
    description: 'Create a new trip. Requires user confirmation before execution.',
    risk: 'write',
    schema: createTripSchema,
    summarize: (input) => ({
      toolName: 'create_trip',
      risk: 'write',
      summary: `יצירת נסיעה: ${input.title}`,
      details: {
        כותרת: input.title,
        לקוח: input.customerId,
        מוצא: input.origin,
        יעד: input.destination,
        התחלה: input.startAt,
        סיום: input.endAt,
        מחיר_באגורות: input.customerPriceAgorot,
        עלות_נהג_באגורות: input.driverCostAgorot,
      },
    }),
    execute: async (input: z.infer<typeof createTripSchema>) => {
      const startAt = new Date(input.startAt);
      const endAt = new Date(input.endAt);
      if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime())) {
        throw new Error('Invalid startAt or endAt date');
      }
      const knownTrips = await getAllTrips();
      const ref = await createTrip(
        {
          title: input.title,
          customerId: input.customerId,
          origin: input.origin,
          destination: input.destination,
          startAt,
          endAt,
          driverId: input.driverId,
          vehicleId: input.vehicleId,
          customerPriceAgorot: input.customerPriceAgorot,
          driverCostAgorot: input.driverCostAgorot,
          vatRateBasisPoints: input.vatRateBasisPoints,
          notes: input.notes,
        },
        { knownTrips, allowConflicts: input.allowConflicts ?? false },
      );
      return { id: ref.id, created: true };
    },
  },
  {
    name: 'update_trip',
    description: 'Update an existing trip. Requires user confirmation before execution.',
    risk: 'write',
    schema: updateTripSchema,
    summarize: (input) => ({
      toolName: 'update_trip',
      risk: 'write',
      summary: `עדכון נסיעה ${input.tripId}`,
      details: {
        מזהה_נסיעה: input.tripId,
        כותרת: input.title,
        נהג: input.driverId,
        רכב: input.vehicleId,
        התחלה: input.startAt,
        סיום: input.endAt,
      },
    }),
    execute: async (input: z.infer<typeof updateTripSchema>) => {
      const existing = await getTripById(input.tripId);
      const knownTrips = await getAllTrips();
      const startAt = input.startAt ? new Date(input.startAt) : existing.startAt;
      const endAt = input.endAt ? new Date(input.endAt) : existing.endAt;
      if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime())) {
        throw new Error('Invalid startAt or endAt date');
      }
      await editTrip(
        input.tripId,
        {
          title: input.title ?? existing.title,
          customerId: input.customerId ?? existing.customerId,
          origin: input.origin ?? existing.origin,
          destination: input.destination ?? existing.destination,
          startAt,
          endAt,
          driverId: input.driverId ?? existing.driverId,
          vehicleId: input.vehicleId ?? existing.vehicleId,
          customerPriceAgorot: input.customerPriceAgorot ?? existing.customerPriceAgorot,
          driverCostAgorot: input.driverCostAgorot ?? existing.driverCostAgorot,
          vatRateBasisPoints: existing.vatRateBasisPoints,
          notes: input.notes ?? existing.notes,
        },
        { knownTrips, allowConflicts: input.allowConflicts ?? false },
      );
      return { id: input.tripId, updated: true };
    },
  },
  {
    name: 'change_trip_status',
    description: 'Change the status of a trip. Requires user confirmation.',
    risk: 'destructive',
    schema: changeTripStatusSchema,
    summarize: (input) => ({
      toolName: 'change_trip_status',
      risk: input.status === 'cancelled' ? 'destructive' : 'write',
      summary: `שינוי סטטוס נסיעה ${input.tripId} ל-${input.status}`,
      details: {
        מזהה_נסיעה: input.tripId,
        סטטוס_חדש: input.status,
        סיבת_ביטול: input.cancellationReason,
      },
    }),
    execute: async (input: z.infer<typeof changeTripStatusSchema>) => {
      const knownTrips = await getAllTrips();
      await updateTripStatus(input.tripId, input.status, knownTrips, input.cancellationReason);
      return { id: input.tripId, status: input.status, updated: true };
    },
  },
  {
    name: 'delete_trip',
    description: 'Permanently delete a trip. Requires explicit user confirmation.',
    risk: 'destructive',
    schema: deleteTripSchema,
    summarize: (input) => ({
      toolName: 'delete_trip',
      risk: 'destructive',
      summary: `מחיקת נסיעה ${input.tripId}`,
      details: { מזהה_נסיעה: input.tripId },
    }),
    execute: async (input: z.infer<typeof deleteTripSchema>) => {
      const knownTrips = await getAllTrips();
      await deleteTrip(input.tripId, knownTrips);
      return { id: input.tripId, deleted: true };
    },
  },
];
