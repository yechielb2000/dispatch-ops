import { describe, expect, it } from 'vitest';
import { buildReport } from './reportData';
import type { Trip } from '../calendar/trip';

const trip = (overrides: Partial<Trip> = {}): Trip => ({
  id: 'trip-1',
  title: 'נסיעת מבחן',
  customerId: 'customer-1',
  customerName: 'לקוח א',
  startAt: new Date('2026-12-01T08:00:00Z'),
  endAt: new Date('2026-12-01T09:00:00Z'),
  driverId: 'driver-1',
  vehicleId: 'vehicle-1',
  status: 'completed',
  customerPriceAgorot: 10_000,
  driverCostAgorot: 4_000,
  customerPaidAgorot: 5_000,
  driverPaidAgorot: 1_000,
  vatRateBasisPoints: 1_800,
  createdAt: new Date('2026-11-30T12:00:00Z'),
  ...overrides,
});

describe('report data', () => {
  it('reports tax-inclusive receivables, expenses, and pre-tax profit in agorot', () => {
    const report = buildReport('profitability', [trip()], [], []);
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0]).toMatchObject({ revenue: 10_000, expense: 4_000, profit: 6_000 });

    const revenue = buildReport('revenue', [trip()], [], []);
    expect(revenue.rows[0]).toMatchObject({ revenue: 10_000, vat: 1_800, total: 11_800 });

    const debts = buildReport('debts', [trip()], [], []);
    expect(debts.rows[0]).toMatchObject({ customerBalance: 6_800, driverBalance: 3_000 });
  });

  it('excludes cancelled trips from financial reports but keeps them in trip reports', () => {
    const cancelled = trip({ status: 'cancelled' });
    expect(buildReport('revenue', [cancelled], [], []).rows).toHaveLength(0);
    expect(buildReport('trips', [cancelled], [], []).rows).toHaveLength(1);
  });
});
