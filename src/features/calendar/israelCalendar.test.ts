import { describe, expect, it } from 'vitest';
import { getIsraelCalendarMarkers } from './israelCalendar';

describe('Israel calendar markers', () => {
  it('marks Shabbat and Israeli holidays in Gregorian date ranges', () => {
    const markers = getIsraelCalendarMarkers('2026-09-11', '2026-09-14');
    expect(markers['2026-09-12']?.isShabbat).toBe(true);
    expect(markers['2026-09-12']?.holidayNames.some((name) => name.includes('רֹאשׁ הַשָּׁנָה'))).toBe(
      true,
    );
    expect(markers['2026-09-11']?.holidayNames.length).toBeGreaterThan(0);
    expect(markers['2026-09-13']?.isShabbat).toBe(false);
  });

  it('rejects invalid or reversed date ranges', () => {
    expect(() => getIsraelCalendarMarkers('2026-02-30', '2026-03-01')).toThrow();
    expect(() => getIsraelCalendarMarkers('2026-03-01', '2026-02-28')).toThrow();
  });
});
