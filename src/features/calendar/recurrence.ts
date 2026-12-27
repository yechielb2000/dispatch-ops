export type RecurrenceFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';
export type SeriesEditScope = 'THIS_OCCURRENCE' | 'THIS_AND_FUTURE' | 'ENTIRE_SERIES';

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  interval: number;
  weekdays: number[];
  startDate: string;
  endDate: string;
  excludedDates?: string[];
}

export interface TripSeriesTemplate {
  title: string;
  customerId: string;
  /** Optional display fallback for legacy series templates. */
  customerName?: string;
  description?: string;
  origin?: string;
  destination?: string;
  driverId?: string;
  vehicleId?: string;
  customerPriceAgorot: number;
  driverCostAgorot: number;
  vatRateBasisPoints?: number;
  notes?: string;
}

export interface TripSeries extends RecurrenceRule {
  id: string;
  localStartTime: string;
  durationMinutes: number;
  timeZone: 'Asia/Jerusalem';
  template: TripSeriesTemplate;
  excludedDates: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateTripSeriesInput extends RecurrenceRule {
  localStartTime: string;
  durationMinutes: number;
  template: TripSeriesTemplate;
}

export const MAX_RECURRENCE_OCCURRENCES = 500;

const utcDayNumber = (date: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Dates must use YYYY-MM-DD format');
  const timestamp = Date.parse(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) {
    throw new Error('Recurrence contains an invalid date');
  }
  return Math.floor(timestamp / 86_400_000);
};

const formatUtcDay = (dayNumber: number) =>
  new Date(dayNumber * 86_400_000).toISOString().slice(0, 10);

export const generateOccurrenceDates = (rule: RecurrenceRule): string[] => {
  const startDay = utcDayNumber(rule.startDate);
  const endDay = utcDayNumber(rule.endDate);
  if (endDay < startDay) throw new Error('End date must be on or after the start date');
  if (!Number.isSafeInteger(rule.interval) || rule.interval < 1)
    throw new Error('Recurrence interval must be a positive integer');

  const weekdays = [...new Set(rule.weekdays)];
  if (
    (rule.frequency === 'WEEKLY' || rule.frequency === 'CUSTOM') &&
    (weekdays.length === 0 ||
      weekdays.some((weekday) => !Number.isInteger(weekday) || weekday < 0 || weekday > 6))
  )
    throw new Error('Choose at least one valid weekday');

  const excludedDates = new Set(rule.excludedDates ?? []);
  for (const date of excludedDates) utcDayNumber(date);
  const occurrences: string[] = [];
  const addOccurrence = (date: string) => {
    if (excludedDates.has(date)) return;
    if (occurrences.length === MAX_RECURRENCE_OCCURRENCES) {
      throw new Error(`A series cannot exceed ${MAX_RECURRENCE_OCCURRENCES} occurrences`);
    }
    occurrences.push(date);
  };

  if (rule.frequency === 'MONTHLY') {
    const [year, month, dayOfMonth] = rule.startDate.split('-').map(Number);
    for (let monthOffset = 0; ; monthOffset += rule.interval) {
      const occurrence = new Date(Date.UTC(year, month - 1 + monthOffset, dayOfMonth));
      if (
        occurrence.getUTCFullYear() > Number(rule.endDate.slice(0, 4)) ||
        occurrence.toISOString().slice(0, 10) > rule.endDate
      )
        break;
      if (occurrence.getUTCDate() === dayOfMonth)
        addOccurrence(formatUtcDay(Math.floor(occurrence.getTime() / 86_400_000)));
    }
    return occurrences;
  }

  const firstWeekStart = startDay - new Date(startDay * 86_400_000).getUTCDay();
  for (let dayNumber = startDay; dayNumber <= endDay; dayNumber += 1) {
    const dayOffset = dayNumber - startDay;
    const occurrenceDate = formatUtcDay(dayNumber);
    const isDaily = rule.frequency === 'DAILY' && dayOffset % rule.interval === 0;
    const weekIndex = Math.floor((dayNumber - firstWeekStart) / 7);
    const isWeekly =
      (rule.frequency === 'WEEKLY' || rule.frequency === 'CUSTOM') &&
      weekIndex % rule.interval === 0 &&
      weekdays.includes(new Date(dayNumber * 86_400_000).getUTCDay());
    if (isDaily || isWeekly) addOccurrence(occurrenceDate);
  }
  return occurrences;
};
