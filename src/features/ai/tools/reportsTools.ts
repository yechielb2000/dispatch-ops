import { z } from 'zod';
import { getTripsBetween } from '../../calendar/repository';
import { getCustomers } from '../../customers/repository';
import { tripReceivableAgorot, tripVatAgorot } from '../../finance/money';
import type { AppTool } from '../types';

const operationalSummarySchema = z.object({
  startDate: z.string().min(1).describe('ISO 8601 start date (inclusive)'),
  endDate: z.string().min(1).describe('ISO 8601 end date (exclusive)'),
});

export const reportsTools: AppTool<any, any>[] = [
  {
    name: 'get_operational_summary',
    description:
      'Get operational and financial summary for a date range: trip count, revenue before/with VAT, driver costs, outstanding customer balances, and revenue by customer.',
    risk: 'read',
    schema: operationalSummarySchema,
    execute: async (input: z.infer<typeof operationalSummarySchema>) => {
      const from = new Date(input.startDate);
      const to = new Date(input.endDate);
      if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime())) {
        throw new Error('Invalid startDate or endDate');
      }
      const [trips, customers] = await Promise.all([getTripsBetween(from, to), getCustomers()]);
      const customerNames = new Map(customers.map((c) => [c.id, c.name]));

      let activeTripCount = 0;
      let cancelledTripCount = 0;
      let revenueBeforeVatAgorot = 0;
      let vatAgorot = 0;
      let revenueWithVatAgorot = 0;
      let driverCostAgorot = 0;
      let outstandingCustomerAgorot = 0;
      const byCustomer = new Map<
        string,
        {
          customerId: string;
          customerName: string;
          tripCount: number;
          revenueWithVatAgorot: number;
        }
      >();

      for (const trip of trips) {
        if (trip.status === 'cancelled') {
          cancelledTripCount += 1;
          continue;
        }
        activeTripCount += 1;
        const vat = tripVatAgorot(trip);
        const total = tripReceivableAgorot(trip);
        const paid =
          typeof trip.customerPaidAgorot === 'number'
            ? trip.customerPaidAgorot
            : trip.paymentStatus === 'paid'
              ? total
              : 0;

        revenueBeforeVatAgorot += trip.customerPriceAgorot;
        vatAgorot += vat;
        revenueWithVatAgorot += total;
        driverCostAgorot += trip.driverCostAgorot;
        outstandingCustomerAgorot += Math.max(0, total - paid);

        const existing = byCustomer.get(trip.customerId) ?? {
          customerId: trip.customerId,
          customerName: customerNames.get(trip.customerId) ?? trip.customerName ?? trip.customerId,
          tripCount: 0,
          revenueWithVatAgorot: 0,
        };
        existing.tripCount += 1;
        existing.revenueWithVatAgorot += total;
        byCustomer.set(trip.customerId, existing);
      }

      return {
        startDate: from.toISOString(),
        endDate: to.toISOString(),
        activeTripCount,
        cancelledTripCount,
        revenueBeforeVatAgorot,
        vatAgorot,
        revenueWithVatAgorot,
        driverCostAgorot,
        grossProfitBeforeVatAgorot: revenueBeforeVatAgorot - driverCostAgorot,
        outstandingCustomerAgorot,
        revenueByCustomer: Array.from(byCustomer.values()).sort(
          (a, b) => b.revenueWithVatAgorot - a.revenueWithVatAgorot,
        ),
      };
    },
  },
];
