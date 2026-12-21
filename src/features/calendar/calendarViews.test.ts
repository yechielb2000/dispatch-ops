import { describe, expect, it } from 'vitest';
import { addDaysToDateKey, getCalendarDateRange, getCalendarViewDates } from './calendarViews';

describe('calendar view date ranges', () => {
  it('uses Sunday-first weeks, including dates from adjacent months', () => {
    expect(getCalendarViewDates('week', '2026-01-01')).toEqual([
      '2025-12-28',
      '2025-12-29',
      '2025-12-30',
      '2025-12-31',
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
    ]);
  });

  it('returns every date in the selected month without adjacent-month dates', () => {
    const dates = getCalendarViewDates('month', '2026-02-14');
    expect(dates).toHaveLength(28);
    expect(dates[0]).toBe('2026-02-01');
    expect(dates[27]).toBe('2026-02-28');
  });

  it('makes the query end date exclusive and one day after the visible range', () => {
    expect(getCalendarDateRange('day', '2026-02-28')).toMatchObject({
      startDate: '2026-02-28',
      endExclusiveDate: '2026-03-01',
    });
    expect(addDaysToDateKey('2026-12-31', 1)).toBe('2027-01-01');
  });
});
