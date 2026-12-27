import { describe, expect, it } from 'vitest';
import { filterVehicles } from './vehicleSearch';

const vehicles = [
  {
    id: '1',
    name: 'Toyota Corolla',
    registrationNumber: '12-345-67',
    status: 'AVAILABLE' as const,
  },
  { id: '2', name: 'Hyundai Ioniq', registrationNumber: '89-012-34', status: 'IN_USE' as const },
  {
    id: '3',
    name: 'Toyota Yaris',
    registrationNumber: '56-789-01',
    status: 'MAINTENANCE' as const,
  },
];

describe('filterVehicles', () => {
  it('matches vehicle names and registration numbers without case sensitivity', () => {
    expect(filterVehicles(vehicles, ' toyota ').map(({ id }) => id)).toEqual(['1', '3']);
    expect(filterVehicles(vehicles, '012-34').map(({ id }) => id)).toEqual(['2']);
  });

  it('returns all vehicles when the search term is empty', () => {
    expect(filterVehicles(vehicles, '  ')).toEqual(vehicles);
  });

  it('filters by multiple statuses and combines status filters with search', () => {
    expect(filterVehicles(vehicles, '', ['AVAILABLE', 'MAINTENANCE']).map(({ id }) => id)).toEqual([
      '1',
      '3',
    ]);
    expect(filterVehicles(vehicles, 'toyota', ['MAINTENANCE']).map(({ id }) => id)).toEqual(['3']);
  });

  it('returns all statuses when no status filter is selected', () => {
    expect(filterVehicles(vehicles, 'ioniq', []).map(({ id }) => id)).toEqual(['2']);
  });
});
