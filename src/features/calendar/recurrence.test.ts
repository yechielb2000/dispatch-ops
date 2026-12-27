import { describe, expect, it } from 'vitest';
import { generateOccurrenceDates } from './recurrence';

describe('recurring trip dates', () => {
  it('generates daily dates with excluded occurrences', () => {
    expect(
      generateOccurrenceDates({
        frequency: 'DAILY',
        interval: 2,
        weekdays: [],
        startDate: '2026-12-01',
        endDate: '2026-12-06',
        excludedDates: ['2026-12-03'],
      }),
    ).toEqual(['2026-12-01', '2026-12-05']);
  });

  it('uses Sunday-first weeks for weekly weekday rules', () => {
    expect(
      generateOccurrenceDates({
        frequency: 'WEEKLY',
        interval: 1,
        weekdays: [0, 3],
        startDate: '2026-12-02',
        endDate: '2026-12-13',
      }),
    ).toEqual(['2026-12-02', '2026-12-06', '2026-12-09', '2026-12-13']);
  });

  it('skips months without the series day and rejects unbounded expansion', () => {
    expect(
      generateOccurrenceDates({
        frequency: 'MONTHLY',
        interval: 1,
        weekdays: [],
        startDate: '2026-01-31',
        endDate: '2026-04-30',
      }),
    ).toEqual(['2026-01-31', '2026-03-31']);
    expect(() =>
      generateOccurrenceDates({
        frequency: 'DAILY',
        interval: 1,
        weekdays: [],
        startDate: '2020-01-01',
        endDate: '2022-01-01',
      }),
    ).toThrow(/cannot exceed/);
  });
});
