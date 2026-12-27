import { describe, expect, it } from 'vitest';
import {
  calculateVatAgorot,
  reversePaidAgorot,
  tripReceivableAgorot,
  tripVatAgorot,
} from './money';
import type { Trip } from '../calendar/trip';

const trip = (vatRateBasisPoints?: number): Trip => ({
  id: 'trip-1',
  title: 'נסיעה',
  customerId: 'customer-1',
  customerName: 'לקוח',
  startAt: new Date('2026-01-01T08:00:00Z'),
  endAt: new Date('2026-01-01T09:00:00Z'),
  status: 'planned',
  customerPriceAgorot: 12_500,
  driverCostAgorot: 5_000,
  vatRateBasisPoints,
  createdAt: new Date('2026-01-01T07:00:00Z'),
});

describe('finance money calculations', () => {
  it('calculates VAT in integer agorot and rounds half an agora upward', () => {
    expect(calculateVatAgorot(12_500, 1_800)).toBe(2_250);
    expect(calculateVatAgorot(1, 5_000)).toBe(1);
    expect(calculateVatAgorot(1, 4_999)).toBe(0);
  });

  it('treats an unset VAT rate as no VAT and computes gross receivables', () => {
    expect(tripVatAgorot(trip())).toBe(0);
    expect(tripReceivableAgorot(trip())).toBe(12_500);
    expect(tripVatAgorot(trip(1_800))).toBe(2_250);
    expect(tripReceivableAgorot(trip(1_800))).toBe(14_750);
  });

  it('rejects invalid money amounts and VAT rates', () => {
    expect(() => calculateVatAgorot(-1, 1_800)).toThrow();
    expect(() => calculateVatAgorot(1, 10_001)).toThrow();
    expect(() =>
      tripReceivableAgorot({
        customerPriceAgorot: Number.MAX_SAFE_INTEGER,
        vatRateBasisPoints: 10_000,
      }),
    ).toThrow();
  });

  it('reverses a payment from a paid balance without allowing negative balances', () => {
    expect(reversePaidAgorot(12_000, 2_500)).toBe(9_500);
    expect(reversePaidAgorot(2_500, 2_500)).toBe(0);
    expect(() => reversePaidAgorot(2_000, 2_500)).toThrow();
    expect(() => reversePaidAgorot(2_000, 0)).toThrow();
  });
});
