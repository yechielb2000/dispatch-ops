import type { TripStatus } from './trip';

export interface CalendarTripEntry<T> {
  dateKey: string;
  trip: T;
}

export function getVisibleCalendarTrips<T extends { status: TripStatus; startAt: Date }>(
  visibleDates: readonly string[],
  tripsByDay: ReadonlyMap<string, T[]>,
  statusFilter: TripStatus | 'all',
): CalendarTripEntry<T>[] {
  return visibleDates
    .flatMap((dateKey) =>
      (tripsByDay.get(dateKey) ?? [])
        .filter((trip) => statusFilter === 'all' || trip.status === statusFilter)
        .map((trip) => ({ dateKey, trip })),
    )
    .sort((a, b) => a.trip.startAt.getTime() - b.trip.startAt.getTime());
}
