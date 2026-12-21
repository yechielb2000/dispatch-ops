import type { IsraelDayMarker } from './israelCalendar';
import { appTheme } from '../../ui/theme';

export const getCalendarMarkerBackground = (marker?: IsraelDayMarker) => {
  if (marker?.holidayNames.length) return appTheme.color.calendarHoliday;
  if (marker?.isShabbat) return appTheme.color.calendarSpecial;
  return undefined;
};
