import { Trip } from './trip';

export interface TripAssignmentCandidate {
  startAt: Date;
  endAt: Date;
  vehicleId?: string;
  driverId?: string;
}

export interface TripAssignmentConflict {
  trip: Trip;
  vehicleConflict: boolean;
  driverConflict: boolean;
}

export const findTripAssignmentConflicts = (
  trips: Trip[],
  candidate: TripAssignmentCandidate,
  excludeTripId?: string,
): TripAssignmentConflict[] =>
  trips
    .filter(
      (trip) =>
        trip.id !== excludeTripId &&
        trip.status !== 'cancelled' &&
        candidate.startAt < trip.endAt &&
        candidate.endAt > trip.startAt,
    )
    .map((trip) => ({
      trip,
      vehicleConflict: Boolean(candidate.vehicleId && candidate.vehicleId === trip.vehicleId),
      driverConflict: Boolean(candidate.driverId && candidate.driverId === trip.driverId),
    }))
    .filter((conflict) => conflict.vehicleConflict || conflict.driverConflict);
