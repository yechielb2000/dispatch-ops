import { z } from 'zod';
import { getAllTrips } from '../../calendar/repository';
import { tripReceivableAgorot } from '../../finance/money';
import {
  createPaymentId,
  createTripPayment,
  getPaymentsBetween,
  getTripPayments,
  reverseTripPayment,
} from '../../payments/repository';
import type { AppTool } from '../types';

const getTripPaymentsSchema = z.object({
  tripId: z.string().min(1),
});

const searchPaymentsSchema = z.object({
  startDate: z.string().min(1).describe('ISO 8601 start date (inclusive)'),
  endDate: z.string().min(1).describe('ISO 8601 end date (exclusive)'),
});

const getUnpaidTripsSchema = z.object({
  customerId: z.string().optional(),
});

const recordTripPaymentSchema = z.object({
  tripId: z.string().min(1),
  direction: z.enum(['RECEIVABLE', 'PAYABLE']),
  amountAgorot: z.number().int().positive().describe('Amount in integer agorot'),
  method: z.enum(['BANK_TRANSFER', 'CHECK', 'CASH', 'OTHER']),
  paymentDate: z.string().min(1).describe('ISO 8601 date'),
  referenceNumber: z.string().optional(),
  notes: z.string().optional(),
});

const reversePaymentSchema = z.object({
  paymentId: z.string().min(1),
});

export const paymentsTools: AppTool<any, any>[] = [
  {
    name: 'get_trip_payments',
    description: 'Retrieve all payment records for a specific trip.',
    risk: 'read',
    schema: getTripPaymentsSchema,
    execute: async (input: z.infer<typeof getTripPaymentsSchema>) => {
      const payments = await getTripPayments(input.tripId);
      return {
        count: payments.length,
        payments: payments.map((p) => ({
          ...p,
          paymentDate: p.paymentDate.toISOString(),
          createdAt: p.createdAt.toISOString(),
        })),
      };
    },
  },
  {
    name: 'search_payments',
    description: 'Search payments within a date range.',
    risk: 'read',
    schema: searchPaymentsSchema,
    execute: async (input: z.infer<typeof searchPaymentsSchema>) => {
      const from = new Date(input.startDate);
      const to = new Date(input.endDate);
      if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime())) {
        throw new Error('Invalid startDate or endDate');
      }
      const payments = await getPaymentsBetween(from, to);
      return {
        count: payments.length,
        payments: payments.slice(0, 50).map((p) => ({
          ...p,
          paymentDate: p.paymentDate.toISOString(),
          createdAt: p.createdAt.toISOString(),
        })),
      };
    },
  },
  {
    name: 'get_unpaid_trips',
    description:
      'Retrieve trips with outstanding customer balances, optionally filtered by customerId.',
    risk: 'read',
    schema: getUnpaidTripsSchema,
    execute: async (input: z.infer<typeof getUnpaidTripsSchema>) => {
      const trips = await getAllTrips();
      const unpaid = trips
        .filter((t) => t.status !== 'cancelled')
        .filter((t) => !input.customerId || t.customerId === input.customerId)
        .map((t) => {
          const totalDueAgorot = tripReceivableAgorot(t);
          const paidAgorot =
            typeof t.customerPaidAgorot === 'number'
              ? t.customerPaidAgorot
              : t.paymentStatus === 'paid'
                ? totalDueAgorot
                : 0;
          const remainingAgorot = Math.max(0, totalDueAgorot - paidAgorot);
          return {
            tripId: t.id,
            title: t.title,
            customerId: t.customerId,
            startAt: t.startAt.toISOString(),
            totalDueAgorot,
            paidAgorot,
            remainingAgorot,
            paymentStatus: t.paymentStatus ?? 'unpaid',
          };
        })
        .filter((item) => item.remainingAgorot > 0);

      const totalOutstandingAgorot = unpaid.reduce((sum, item) => sum + item.remainingAgorot, 0);
      return {
        count: unpaid.length,
        totalOutstandingAgorot,
        trips: unpaid.slice(0, 50),
      };
    },
  },
  {
    name: 'record_trip_payment',
    description: 'Record a payment for a trip. Requires explicit user confirmation.',
    risk: 'destructive',
    schema: recordTripPaymentSchema,
    summarize: (input) => ({
      toolName: 'record_trip_payment',
      risk: 'destructive',
      summary: `רישום תשלום לנסיעה ${input.tripId} בסך ${(input.amountAgorot / 100).toFixed(2)} ₪`,
      details: {
        מזהה_נסיעה: input.tripId,
        סוג: input.direction === 'RECEIVABLE' ? 'גבייה מלקוח' : 'תשלום לנהג',
        סכום_באגורות: input.amountAgorot,
        אמצעי_תשלום: input.method,
        תאריך: input.paymentDate,
        אסמכתא: input.referenceNumber,
      },
    }),
    execute: async (input: z.infer<typeof recordTripPaymentSchema>) => {
      const paymentDate = new Date(input.paymentDate);
      if (!Number.isFinite(paymentDate.getTime())) throw new Error('Invalid paymentDate');
      const paymentId = createPaymentId();
      await createTripPayment({
        paymentId,
        tripId: input.tripId,
        direction: input.direction,
        amountAgorot: input.amountAgorot,
        method: input.method,
        paymentDate,
        referenceNumber: input.referenceNumber,
        notes: input.notes,
      });
      return { paymentId, recorded: true };
    },
  },
  {
    name: 'reverse_payment',
    description: 'Reverse an existing payment. Requires explicit user confirmation.',
    risk: 'destructive',
    schema: reversePaymentSchema,
    summarize: (input) => ({
      toolName: 'reverse_payment',
      risk: 'destructive',
      summary: `ביטול/היפוך תשלום ${input.paymentId}`,
      details: { מזהה_תשלום: input.paymentId },
    }),
    execute: async (input: z.infer<typeof reversePaymentSchema>) => {
      await reverseTripPayment(input.paymentId);
      return { paymentId: input.paymentId, reversed: true };
    },
  },
];
