import { describe, expect, it } from 'vitest';
import { getVisibleCalendarTrips } from './calendarEventEntries';

describe('visible calendar trips', () => {
  const firstTrip = {
    title: 'מוקדם',
    status: 'planned' as const,
    startAt: new Date('2026-02-01T07:00:00Z'),
  };
  const secondTrip = {
    title: 'מאוחר',
    status: 'confirmed' as const,
    startAt: new Date('2026-02-02T09:00:00Z'),
  };
  const hiddenTrip = {
    title: 'מחוץ לתקופה',
    status: 'planned' as const,
    startAt: new Date('2026-02-02T08:00:00Z'),
  };

  it('returns only trips from visible dates, chronologically, with the selected status filter', () => {
    const tripsByDay = new Map([
      ['2026-02-01', [secondTrip, firstTrip]],
      ['2026-02-02', [hiddenTrip]],
    ]);

    expect(getVisibleCalendarTrips(['2026-02-01'], tripsByDay, 'planned')).toEqual([
      { dateKey: '2026-02-01', trip: firstTrip },
    ]);
  });
});
