export type CalendarView = 'day' | 'week' | 'month';

export const addDaysToDateKey = (dateKey: string, days: number) => {
  const date = new Date(`${dateKey}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

export const getCalendarViewDates = (view: CalendarView, focusDate: string): string[] => {
  if (view === 'day') return [focusDate];

  const focus = new Date(`${focusDate}T12:00:00.000Z`);
  if (view === 'week') {
    const sunday = addDaysToDateKey(focusDate, -focus.getUTCDay());
    return Array.from({ length: 7 }, (_, index) => addDaysToDateKey(sunday, index));
  }

  const year = focus.getUTCFullYear();
  const month = focus.getUTCMonth();
  const dayCount = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Array.from({ length: dayCount }, (_, index) => {
    const date = new Date(Date.UTC(year, month, index + 1));
    return date.toISOString().slice(0, 10);
  });
};

export const getCalendarDateRange = (view: CalendarView, focusDate: string) => {
  const dates = getCalendarViewDates(view, focusDate);
  return {
    dates,
    startDate: dates[0],
    endExclusiveDate: addDaysToDateKey(dates[dates.length - 1], 1),
  };
};
