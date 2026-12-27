import { describe, expect, it } from 'vitest';
import { findTripAssignmentConflicts } from './conflicts';
import type { Trip } from './trip';

const trip = (
  id: string,
  start: string,
  end: string,
  status: Trip['status'] = 'confirmed',
): Trip => ({
  id,
  title: id,
  customerId: 'customer-1',
  customerName: 'לקוח',
  startAt: new Date(start),
  endAt: new Date(end),
  driverId: 'driver-1',
  vehicleId: 'vehicle-1',
  status,
  customerPriceAgorot: 0,
  driverCostAgorot: 0,
  createdAt: new Date(start),
});

describe('trip resource conflicts', () => {
  it('detects overlapping assignments but allows adjacent trips and ignores cancellations', () => {
    const trips = [
      trip('overlap', '2026-12-01T08:00:00Z', '2026-12-01T10:00:00Z'),
      trip('adjacent', '2026-12-01T10:00:00Z', '2026-12-01T11:00:00Z'),
      trip('cancelled', '2026-12-01T08:30:00Z', '2026-12-01T09:30:00Z', 'cancelled'),
    ];
    const conflicts = findTripAssignmentConflicts(trips, {
      startAt: new Date('2026-12-01T09:00:00Z'),
      endAt: new Date('2026-12-01T09:30:00Z'),
      driverId: 'driver-1',
    });
    expect(conflicts.map((item) => item.trip.id)).toEqual(['overlap']);
    expect(conflicts[0].driverConflict).toBe(true);
    expect(conflicts[0].vehicleConflict).toBe(false);
  });
});
