import { describe, expect, it, vi } from 'vitest';

vi.mock('../../calendar/repository', () => ({
  getAllTrips: vi.fn(async () => [
    {
      id: 'trip-1',
      title: 'הסעה לתל אביב',
      customerId: 'cust-1',
      startAt: new Date('2026-12-31T08:00:00.000Z'),
      endAt: new Date('2026-12-31T10:00:00.000Z'),
      status: 'confirmed',
      customerPriceAgorot: 50000,
      driverCostAgorot: 20000,
      createdAt: new Date('2026-12-30T08:00:00.000Z'),
    },
  ]),
  getTripsBetween: vi.fn(async () => []),
  getTripById: vi.fn(),
  createTrip: vi.fn(async () => ({ id: 'trip-new' })),
  editTrip: vi.fn(),
  updateTripStatus: vi.fn(),
  deleteTrip: vi.fn(),
}));

vi.mock('../../customers/repository', () => ({
  getCustomers: vi.fn(async () => [
    { id: 'cust-1', name: 'חברת אלפא', phone: '050-1234567', isActive: true },
  ]),
  getCustomerById: vi.fn(),
  getCustomerTrips: vi.fn(),
  createCustomer: vi.fn(),
  updateCustomer: vi.fn(),
}));

vi.mock('../../fleet/repository', () => ({
  getVehicles: vi.fn(async () => []),
  getVehicleById: vi.fn(),
  getDrivers: vi.fn(async () => []),
  getDriverById: vi.fn(),
  getVehicleAssignments: vi.fn(async () => []),
  createVehicle: vi.fn(),
  updateVehicle: vi.fn(),
  createDriver: vi.fn(),
  updateDriver: vi.fn(),
}));

vi.mock('../../payments/repository', () => ({
  createPaymentId: vi.fn(() => 'pay-1'),
  createTripPayment: vi.fn(),
  getPaymentsBetween: vi.fn(async () => []),
  getTripPayments: vi.fn(async () => []),
  reverseTripPayment: vi.fn(),
}));

import { dispatchToolRegistry } from './index';

describe('Dispatch AI Tools Integration', () => {
  it('searches trips and returns serialized results', async () => {
    const result = (await dispatchToolRegistry.executeToolCall(
      'search_trips',
      { customerId: 'cust-1' },
      { userId: 'owner-1', requestConfirmation: async () => true },
    )) as { count: number; trips: Array<{ id: string }> };

    expect(result.count).toBe(1);
    expect(result.trips[0]?.id).toBe('trip-1');
  });

  it('searches customers by query', async () => {
    const result = (await dispatchToolRegistry.executeToolCall(
      'search_customers',
      { query: 'אלפא' },
      { userId: 'owner-1', requestConfirmation: async () => true },
    )) as { count: number; customers: Array<{ name: string }> };

    expect(result.count).toBe(1);
    expect(result.customers[0]?.name).toBe('חברת אלפא');
  });

  it('creates a trip only after user confirmation', async () => {
    const requestConfirmation = vi.fn(async () => true);
    const result = await dispatchToolRegistry.executeToolCall(
      'create_trip',
      {
        title: 'נסיעה לירושלים',
        customerId: 'cust-1',
        startAt: '2027-01-01T08:00:00.000Z',
        endAt: '2027-01-01T10:00:00.000Z',
        customerPriceAgorot: 60000,
        driverCostAgorot: 25000,
      },
      { userId: 'owner-1', requestConfirmation },
    );

    expect(requestConfirmation).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ id: 'trip-new', created: true });
  });
});
