import { calendar } from '@hebcal/core';

export interface IsraelDayMarker {
  isShabbat: boolean;
  holidayNames: string[];
}

const dateKeyFromDate = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: 'year' | 'month' | 'day') =>
    parts.find((value) => value.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
};

const isValidDateKey = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export const getIsraelCalendarMarkers = (
  startDate: string,
  endExclusiveDate: string,
): Record<string, IsraelDayMarker> => {
  if (
    !isValidDateKey(startDate) ||
    !isValidDateKey(endExclusiveDate) ||
    endExclusiveDate <= startDate
  ) {
    throw new Error('Calendar range must be a valid, increasing ISO date range');
  }
  const markers: Record<string, IsraelDayMarker> = {};
  const startYear = Number(startDate.slice(0, 4));
  const endYear = Number(endExclusiveDate.slice(0, 4));
  for (let year = startYear; year <= endYear; year += 1) {
    const events = calendar({
      year,
      isHebrewYear: false,
      il: true,
      locale: 'he',
      candlelighting: false,
      sedrot: false,
      omer: false,
    });
    for (const event of events) {
      const dateKey = dateKeyFromDate(event.getDate().greg());
      if (dateKey < startDate || dateKey >= endExclusiveDate) continue;
      const marker = markers[dateKey] ?? { isShabbat: false, holidayNames: [] };
      const label = event.render('he');
      if (label && !marker.holidayNames.includes(label)) marker.holidayNames.push(label);
      markers[dateKey] = marker;
    }
  }
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endExclusiveDate}T00:00:00.000Z`);
  for (let day = start.getTime(); day < end.getTime(); day += 86_400_000) {
    const dateKey = new Date(day).toISOString().slice(0, 10);
    if (new Date(`${dateKey}T00:00:00.000Z`).getUTCDay() !== 6) continue;
    const marker = markers[dateKey] ?? { isShabbat: false, holidayNames: [] };
    marker.isShabbat = true;
    markers[dateKey] = marker;
  }
  return markers;
};
