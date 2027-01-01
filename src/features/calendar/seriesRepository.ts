import {
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { businessCollection, businessDocument } from '../../lib/businessData';
import { findTripAssignmentConflicts } from './conflicts';
import {
  createTrip,
  getTripsBetween,
  getTripsForSeries,
  TripConflictError,
  updateTripStatus,
} from './repository';
import { editTrip } from './repository';
import type { NewTrip, SaveTripOptions } from './repository';
import { generateOccurrenceDates } from './recurrence';
import type {
  TripSeries,
  CreateTripSeriesInput,
  SeriesEditScope,
  TripSeriesTemplate,
} from './recurrence';
import type { Trip } from './trip';
import type { TripAssignmentConflict } from './conflicts';
import { parseJerusalemDateTime } from '../../lib/dateTime';

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');
const isWeekdayArray = (value: unknown): value is number[] =>
  Array.isArray(value) &&
  value.every(
    (item) => typeof item === 'number' && Number.isInteger(item) && item >= 0 && item <= 6,
  );
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isPositiveInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

const parseSeries = (id: string, value: Record<string, unknown>): TripSeries => {
  if (
    (value.frequency !== 'DAILY' &&
      value.frequency !== 'WEEKLY' &&
      value.frequency !== 'MONTHLY' &&
      value.frequency !== 'CUSTOM') ||
    !isPositiveInteger(value.interval) ||
    typeof value.startDate !== 'string' ||
    typeof value.endDate !== 'string' ||
    typeof value.localStartTime !== 'string' ||
    !isPositiveInteger(value.durationMinutes) ||
    value.timeZone !== 'Asia/Jerusalem' ||
    typeof value.isActive !== 'boolean' ||
    !isWeekdayArray(value.weekdays) ||
    !isStringArray(value.excludedDates) ||
    !(value.createdAt instanceof Timestamp) ||
    !(value.updatedAt instanceof Timestamp) ||
    !isRecord(value.template)
  )
    throw new Error(`Trip series ${id} has invalid data`);
  const weekdays = value.weekdays;
  const template = value.template;
  if (
    typeof template.title !== 'string' ||
    typeof template.customerId !== 'string' ||
    typeof template.customerPriceAgorot !== 'number' ||
    !Number.isSafeInteger(template.customerPriceAgorot) ||
    template.customerPriceAgorot < 0 ||
    typeof template.driverCostAgorot !== 'number' ||
    !Number.isSafeInteger(template.driverCostAgorot) ||
    template.driverCostAgorot < 0 ||
    (template.vatRateBasisPoints !== undefined &&
      (typeof template.vatRateBasisPoints !== 'number' ||
        !Number.isSafeInteger(template.vatRateBasisPoints) ||
        template.vatRateBasisPoints < 0 ||
        template.vatRateBasisPoints > 10_000))
  )
    throw new Error(`Trip series ${id} has invalid template data`);
  const optionalString = (key: string) => {
    const item = template[key];
    if (item !== undefined && typeof item !== 'string')
      throw new Error(`Trip series ${id} has invalid template ${key}`);
    return item;
  };
  return {
    id,
    frequency: value.frequency,
    interval: value.interval,
    weekdays,
    startDate: value.startDate,
    endDate: value.endDate,
    excludedDates: value.excludedDates,
    localStartTime: value.localStartTime,
    durationMinutes: value.durationMinutes,
    timeZone: 'Asia/Jerusalem',
    template: {
      title: template.title,
      customerId: template.customerId,
      ...(typeof template.customerName === 'string' ? { customerName: template.customerName } : {}),
      description: optionalString('description'),
      origin: optionalString('origin'),
      destination: optionalString('destination'),
      driverId: optionalString('driverId'),
      vehicleId: optionalString('vehicleId'),
      customerPriceAgorot: template.customerPriceAgorot,
      driverCostAgorot: template.driverCostAgorot,
      ...(typeof template.vatRateBasisPoints === 'number'
        ? { vatRateBasisPoints: template.vatRateBasisPoints }
        : {}),
      notes: optionalString('notes'),
    },
    isActive: value.isActive,
    createdAt: value.createdAt.toDate(),
    updatedAt: value.updatedAt.toDate(),
  };
};

const validateSeriesInput = (input: CreateTripSeriesInput) => {
  if (!input.template.customerId || !input.template.title.trim())
    throw new Error('Trip series needs a customer and title');
  if (
    input.template.customerId.includes('/') ||
    input.template.driverId?.includes('/') ||
    input.template.vehicleId?.includes('/')
  ) {
    throw new Error('Trip series contains an invalid linked record ID');
  }
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.localStartTime))
    throw new Error('Trip series has an invalid local start time');
  if (
    !Number.isSafeInteger(input.durationMinutes) ||
    input.durationMinutes < 1 ||
    input.durationMinutes > 1440
  ) {
    throw new Error('Trip duration must be between 1 and 1440 minutes');
  }
  if (
    !Number.isSafeInteger(input.template.customerPriceAgorot) ||
    input.template.customerPriceAgorot < 0 ||
    !Number.isSafeInteger(input.template.driverCostAgorot) ||
    input.template.driverCostAgorot < 0 ||
    (input.template.vatRateBasisPoints !== undefined &&
      (!Number.isSafeInteger(input.template.vatRateBasisPoints) ||
        input.template.vatRateBasisPoints < 0 ||
        input.template.vatRateBasisPoints > 10_000))
  )
    throw new Error('Trip series amounts must be non-negative agorot');
  generateOccurrenceDates(input);
};

const comparableSeriesInput = (input: CreateTripSeriesInput) => ({
  frequency: input.frequency,
  interval: input.interval,
  weekdays: [...new Set(input.weekdays)],
  startDate: input.startDate,
  endDate: input.endDate,
  localStartTime: input.localStartTime,
  durationMinutes: input.durationMinutes,
  timeZone: 'Asia/Jerusalem',
  template: {
    title: input.template.title.trim(),
    customerId: input.template.customerId,
    ...(input.template.description?.trim()
      ? { description: input.template.description.trim() }
      : {}),
    ...(input.template.origin?.trim() ? { origin: input.template.origin.trim() } : {}),
    ...(input.template.destination?.trim()
      ? { destination: input.template.destination.trim() }
      : {}),
    ...(input.template.driverId ? { driverId: input.template.driverId } : {}),
    ...(input.template.vehicleId ? { vehicleId: input.template.vehicleId } : {}),
    customerPriceAgorot: input.template.customerPriceAgorot,
    driverCostAgorot: input.template.driverCostAgorot,
    ...(input.template.vatRateBasisPoints === undefined
      ? {}
      : { vatRateBasisPoints: input.template.vatRateBasisPoints }),
    ...(input.template.notes?.trim() ? { notes: input.template.notes.trim() } : {}),
  },
  excludedDates: input.excludedDates ?? [],
});

export const createTripSeriesId = () => doc(businessCollection('tripSeries')).id;

export const createTripSeries = async (id: string, input: CreateTripSeriesInput) => {
  if (!id.trim() || id.includes('/')) throw new Error('Trip series ID is invalid');
  validateSeriesInput(input);
  const now = Timestamp.now();
  const reference = businessDocument('tripSeries', id);
  const expected = comparableSeriesInput(input);
  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(reference);
    if (snapshot.exists()) {
      const current = parseSeries(id, snapshot.data());
      const comparableCurrent = {
        frequency: current.frequency,
        interval: current.interval,
        weekdays: current.weekdays,
        startDate: current.startDate,
        endDate: current.endDate,
        localStartTime: current.localStartTime,
        durationMinutes: current.durationMinutes,
        timeZone: current.timeZone,
        template: current.template,
        excludedDates: current.excludedDates,
      };
      if (!current.isActive || JSON.stringify(comparableCurrent) !== JSON.stringify(expected)) {
        throw new Error('Trip series ID is already in use');
      }
      return id;
    }
    transaction.set(reference, {
      ...expected,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  });
};

export const listenTripSeries = (
  next: (items: TripSeries[]) => void,
  fail: (error: Error) => void,
) =>
  onSnapshot(
    query(businessCollection('tripSeries'), orderBy('createdAt', 'desc')),
    (snapshot) => {
      let items: TripSeries[];
      try {
        items = snapshot.docs.map((seriesDoc) => parseSeries(seriesDoc.id, seriesDoc.data()));
      } catch (cause) {
        fail(cause instanceof Error ? cause : new Error('Trip series data is invalid'));
        return;
      }
      next(items);
    },
    fail,
  );

export const setTripSeriesActive = async (id: string, isActive: boolean) => {
  if (!id.trim() || id.includes('/')) throw new Error('Trip series ID is invalid');
  if (typeof isActive !== 'boolean') throw new Error('Trip series active state is invalid');
  await updateDoc(businessDocument('tripSeries', id), { isActive, updatedAt: Timestamp.now() });
};

export const updateTripSeriesTemplate = async (
  id: string,
  input: {
    template: TripSeriesTemplate;
    localStartTime: string;
    durationMinutes: number;
    startDate?: string;
  },
) => {
  if (!id.trim() || id.includes('/')) throw new Error('Trip series ID is invalid');
  if (
    !input.template.customerId.trim() ||
    input.template.customerId.includes('/') ||
    !input.template.title.trim()
  ) {
    throw new Error('Trip series needs a valid customer and title');
  }
  if (input.template.driverId?.includes('/') || input.template.vehicleId?.includes('/')) {
    throw new Error('Trip series contains an invalid linked record ID');
  }
  if (
    !Number.isSafeInteger(input.template.customerPriceAgorot) ||
    input.template.customerPriceAgorot < 0 ||
    !Number.isSafeInteger(input.template.driverCostAgorot) ||
    input.template.driverCostAgorot < 0
  )
    throw new Error('Trip series amounts must be non-negative agorot');
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.localStartTime))
    throw new Error('Trip series has an invalid local start time');
  if (!isPositiveInteger(input.durationMinutes) || input.durationMinutes > 1440)
    throw new Error('Trip duration is invalid');
  if (
    input.template.vatRateBasisPoints !== undefined &&
    (!Number.isSafeInteger(input.template.vatRateBasisPoints) ||
      input.template.vatRateBasisPoints < 0 ||
      input.template.vatRateBasisPoints > 10_000)
  )
    throw new Error('Trip series VAT rate must be between 0 and 100 percent');
  const template = {
    title: input.template.title.trim(),
    customerId: input.template.customerId,
    ...(input.template.description?.trim()
      ? { description: input.template.description.trim() }
      : {}),
    ...(input.template.origin?.trim() ? { origin: input.template.origin.trim() } : {}),
    ...(input.template.destination?.trim()
      ? { destination: input.template.destination.trim() }
      : {}),
    ...(input.template.driverId ? { driverId: input.template.driverId } : {}),
    ...(input.template.vehicleId ? { vehicleId: input.template.vehicleId } : {}),
    customerPriceAgorot: input.template.customerPriceAgorot,
    driverCostAgorot: input.template.driverCostAgorot,
    ...(input.template.vatRateBasisPoints === undefined
      ? {}
      : { vatRateBasisPoints: input.template.vatRateBasisPoints }),
    ...(input.template.notes?.trim() ? { notes: input.template.notes.trim() } : {}),
  };
  await updateDoc(businessDocument('tripSeries', id), {
    template,
    localStartTime: input.localStartTime,
    durationMinutes: input.durationMinutes,
    ...(input.startDate ? { startDate: input.startDate } : {}),
    updatedAt: Timestamp.now(),
  });
};

export class TripSeriesUpdateError extends Error {
  constructor(
    readonly updatedCount: number,
    readonly conflicts: TripAssignmentConflict[],
    readonly originalError?: Error,
    readonly failedTripId?: string,
  ) {
    super(
      conflicts.length
        ? 'Trip series update has assignment conflicts'
        : 'Could not update all trip occurrences',
    );
    this.name = 'TripSeriesUpdateError';
  }
}

const seriesDateKey = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(date);

export const updateTripSeriesOccurrences = async (
  series: TripSeries,
  scope: SeriesEditScope,
  occurrenceId: string,
  effectiveDate: string,
  input: { template: TripSeriesTemplate; localStartTime: string; durationMinutes: number },
  allowConflicts: boolean,
) => {
  const allOccurrences = await getTripsForSeries(series.id);
  const editable = allOccurrences.filter(
    (trip) => trip.status !== 'completed' && trip.status !== 'cancelled',
  );
  const targets =
    scope === 'THIS_OCCURRENCE'
      ? editable.filter((trip) => trip.id === occurrenceId)
      : editable.filter(
          (trip) => scope === 'ENTIRE_SERIES' || seriesDateKey(trip.startAt) >= effectiveDate,
        );
  if (!targets.length) throw new Error('No editable occurrences match the selected scope');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) throw new Error('Effective date is invalid');
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.localStartTime))
    throw new Error('Trip series has an invalid local start time');
  if (!isPositiveInteger(input.durationMinutes) || input.durationMinutes > 1440)
    throw new Error('Trip duration is invalid');

  const proposed = targets.map((trip) => {
    const date = seriesDateKey(trip.startAt);
    const startAt = parseJerusalemDateTime(date, input.localStartTime);
    if (!startAt) throw new Error(`Could not calculate the trip time for ${date}`);
    const newTrip: NewTrip = {
      ...input.template,
      seriesId: series.id,
      occurrenceKey: trip.occurrenceKey,
      startAt,
      endAt: new Date(startAt.getTime() + input.durationMinutes * 60_000),
    };
    return {
      id: trip.id,
      data: newTrip,
      preview: { ...trip, ...newTrip },
    };
  });

  const from = parseJerusalemDateTime(series.startDate, '00:00');
  const to = parseJerusalemDateTime(series.endDate, '23:59');
  if (!from || !to) throw new Error('Trip series has invalid date boundaries');
  const existingTrips = await getTripsBetween(from, new Date(to.getTime() + 60_000));
  const targetIds = new Set(targets.map((trip) => trip.id));
  const knownForConflicts = [
    ...new Map(
      [...existingTrips, ...allOccurrences]
        .filter((trip) => !targetIds.has(trip.id))
        .map((trip) => [trip.id, trip]),
    ).values(),
  ];
  knownForConflicts.push(...proposed.map((item) => item.preview));
  const transactionKnownTrips = [
    ...new Map([...existingTrips, ...allOccurrences].map((trip) => [trip.id, trip])).values(),
  ];
  const found = new Map<string, TripAssignmentConflict>();
  for (const candidate of proposed) {
    for (const conflict of findTripAssignmentConflicts(
      knownForConflicts,
      candidate.preview,
      candidate.id,
    )) {
      found.set(
        `${candidate.id}:${conflict.trip.id}:${conflict.vehicleConflict}:${conflict.driverConflict}`,
        conflict,
      );
    }
  }
  const conflicts = [...found.values()];
  if (conflicts.length && !allowConflicts) throw new TripSeriesUpdateError(0, conflicts);

  let updatedCount = 0;
  for (const candidate of proposed) {
    try {
      await editTrip(candidate.id, candidate.data, {
        knownTrips: transactionKnownTrips,
        allowConflicts,
        ignoreTripIds: [...targetIds],
      });
      updatedCount += 1;
    } catch (cause) {
      throw new TripSeriesUpdateError(
        updatedCount,
        cause instanceof TripConflictError
          ? cause.conflicts.map((conflict) => ({
              trip: allOccurrences.find((trip) => trip.id === conflict.tripId) ?? candidate.preview,
              vehicleConflict: conflict.resource === 'vehicle',
              driverConflict: conflict.resource === 'driver',
            }))
          : [],
        cause instanceof Error ? cause : undefined,
        candidate.id,
      );
    }
  }

  if (scope !== 'THIS_OCCURRENCE') {
    await updateTripSeriesTemplate(series.id, {
      ...input,
      ...(scope === 'THIS_AND_FUTURE' ? { startDate: effectiveDate } : {}),
    });
  }
  return updatedCount;
};

export class TripSeriesCancellationError extends Error {
  constructor(
    readonly cancelledCount: number,
    readonly failedTripId: string,
    readonly originalError: Error,
  ) {
    super('Could not cancel all future trips in this series');
    this.name = 'TripSeriesCancellationError';
  }
}

export const cancelFutureTripSeriesOccurrences = async (
  seriesId: string,
  reason: string,
  knownTrips: Trip[] = [],
) => {
  const trimmedReason = reason.trim();
  if (!trimmedReason) throw new Error('Cancellation reason is required');
  await setTripSeriesActive(seriesId, false);
  const occurrences = await getTripsForSeries(seriesId);
  const now = Date.now();
  const future = occurrences.filter(
    (trip) =>
      trip.startAt.getTime() >= now && trip.status !== 'completed' && trip.status !== 'cancelled',
  );
  let cancelledCount = 0;
  for (const trip of future) {
    try {
      await updateTripStatus(trip.id, 'cancelled', [...knownTrips, ...occurrences], trimmedReason);
      cancelledCount += 1;
    } catch (cause) {
      throw new TripSeriesCancellationError(
        cancelledCount,
        trip.id,
        cause instanceof Error ? cause : new Error('Trip cancellation failed'),
      );
    }
  }
  return cancelledCount;
};

export class TripSeriesMaterializationError extends Error {
  constructor(
    readonly seriesId: string,
    readonly failedDate: string,
    readonly processedCount: number,
    readonly conflict?: TripConflictError,
    readonly originalError?: Error,
  ) {
    super(
      conflict
        ? 'A trip occurrence conflicts with another assignment'
        : 'Could not materialize trip occurrences',
    );
    this.name = 'TripSeriesMaterializationError';
  }
}

export const materializeTripSeries = async (
  series: TripSeries,
  allowConflicts: boolean,
  knownTrips: Trip[] = [],
) => {
  if (!series.isActive) throw new Error('Trip series is inactive');
  const dates = generateOccurrenceDates(series);
  const rangeStart = parseJerusalemDateTime(series.startDate, '00:00');
  const rangeEnd = parseJerusalemDateTime(series.endDate, '23:59');
  if (!rangeStart || !rangeEnd) throw new Error('Trip series has invalid date boundaries');
  const tripsInRange = await getTripsBetween(rangeStart, new Date(rangeEnd.getTime() + 60_000));
  const knownById = new Map([...knownTrips, ...tripsInRange].map((trip) => [trip.id, trip]));
  const known = [...knownById.values()];
  let processedCount = 0;

  for (const date of dates) {
    const startAt = parseJerusalemDateTime(date, series.localStartTime);
    if (!startAt) throw new Error(`Trip series has invalid start time on ${date}`);
    const occurrenceKey = `${series.id}__${date}`;
    const trip: NewTrip = {
      ...series.template,
      seriesId: series.id,
      occurrenceKey,
      startAt,
      endAt: new Date(startAt.getTime() + series.durationMinutes * 60_000),
    };
    const options: SaveTripOptions = {
      knownTrips: known,
      allowConflicts,
      tripId: occurrenceKey,
    };
    try {
      await createTrip(trip, options);
      if (!knownById.has(occurrenceKey)) {
        const newTrip: Trip = {
          ...trip,
          id: occurrenceKey,
          status: 'planned',
          customerPaidAgorot: 0,
          driverPaidAgorot: 0,
          paymentStatus: 'unpaid',
          createdAt: new Date(),
        };
        knownById.set(newTrip.id, newTrip);
        known.push(newTrip);
      }
      processedCount += 1;
    } catch (cause) {
      throw new TripSeriesMaterializationError(
        series.id,
        date,
        processedCount,
        cause instanceof TripConflictError ? cause : undefined,
        cause instanceof Error ? cause : undefined,
      );
    }
  }
  return processedCount;
};
