import { describe, expect, it } from 'vitest';
import { getCalendarMarkerBackground } from './calendarPresentation';
import { appTheme } from '../../ui/theme';

describe('getCalendarMarkerBackground', () => {
  it('uses the holiday background for Hebrew holidays', () => {
    expect(getCalendarMarkerBackground({ isShabbat: false, holidayNames: ['חג'] })).toBe(
      appTheme.color.calendarHoliday,
    );
  });

  it('uses the special-day background for Shabbat', () => {
    expect(getCalendarMarkerBackground({ isShabbat: true, holidayNames: [] })).toBe(
      appTheme.color.calendarSpecial,
    );
  });

  it('prioritizes the holiday background when it overlaps Shabbat', () => {
    expect(getCalendarMarkerBackground({ isShabbat: true, holidayNames: ['חג'] })).toBe(
      appTheme.color.calendarHoliday,
    );
  });
});
