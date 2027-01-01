import {
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { Transaction } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import { businessCollection, businessDocument } from '../../lib/businessData';
import { calculateVatAgorot, tripReceivableAgorot } from '../finance/money';
import type { Trip, TripStatus } from './trip';

export interface NewTrip {
  title: string;
  customerId: string;
  description?: string;
  origin?: string;
  destination?: string;
  startAt: Date;
  endAt: Date;
  driverId?: string;
  vehicleId?: string;
  customerPriceAgorot: number;
  driverCostAgorot: number;
  vatRateBasisPoints?: number;
  notes?: string;
  seriesId?: string;
  occurrenceKey?: string;
}
const tripFields = (trip: NewTrip) => ({
  title: trip.title,
  customerId: trip.customerId,
  startAt: Timestamp.fromDate(trip.startAt),
  endAt: Timestamp.fromDate(trip.endAt),
  customerPriceAgorot: trip.customerPriceAgorot,
  driverCostAgorot: trip.driverCostAgorot,
  ...(trip.vatRateBasisPoints === undefined ? {} : { vatRateBasisPoints: trip.vatRateBasisPoints }),
  ...(trip.description ? { description: trip.description } : {}),
  ...(trip.origin ? { origin: trip.origin } : {}),
  ...(trip.destination ? { destination: trip.destination } : {}),
  ...(trip.driverId ? { driverId: trip.driverId } : {}),
  ...(trip.vehicleId ? { vehicleId: trip.vehicleId } : {}),
  ...(trip.notes ? { notes: trip.notes } : {}),
  ...(trip.seriesId ? { seriesId: trip.seriesId } : {}),
  ...(trip.occurrenceKey ? { occurrenceKey: trip.occurrenceKey } : {}),
});
type ScheduleResource = 'vehicle' | 'driver';
interface ScheduleReservation {
  tripId: string;
  startAt: number;
  endAt: number;
  status: TripStatus;
}
interface ScheduleSpec {
  id: string;
  resource: ScheduleResource;
  resourceId: string;
  date: string;
  ref: ReturnType<typeof doc>;
}
type TripScheduleSource = Pick<
  Trip,
  'id' | 'startAt' | 'endAt' | 'status' | 'vehicleId' | 'driverId'
>;

export interface TripResourceConflict {
  tripId: string;
  resource: ScheduleResource;
}
export type TripActivityAction = 'created' | 'updated' | 'status_changed';
export interface TripActivity {
  id: string;
  tripId: string;
  action: TripActivityAction;
  actorUid?: string;
  occurredAt: Date;
  changedFields: string[];
  fromStatus?: TripStatus;
  toStatus?: TripStatus;
  cancellationReason?: string;
}

export class TripConflictError extends Error {
  constructor(readonly conflicts: TripResourceConflict[]) {
    super('Trip has overlapping resource assignments');
    this.name = 'TripConflictError';
  }
}

export interface SaveTripOptions {
  knownTrips: Trip[];
  allowConflicts: boolean;
  tripId?: string;
  ignoreTripIds?: string[];
}

const jerusalemDateKey = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(date);

const datesTouchedBy = (startAt: Date, endAt: Date) => {
  const first = jerusalemDateKey(startAt);
  const last = jerusalemDateKey(new Date(endAt.getTime() - 1));
  const dates: string[] = [];
  for (
    let cursor = Date.parse(`${first}T00:00:00.000Z`), end = Date.parse(`${last}T00:00:00.000Z`);
    cursor <= end;
    cursor += 86_400_000
  ) {
    dates.push(new Date(cursor).toISOString().slice(0, 10));
  }
  return dates;
};

export const getTripsForSeries = async (seriesId: string) => {
  const snapshot = await getDocs(
    query(businessCollection('trips'), where('seriesId', '==', seriesId)),
  );
  return snapshot.docs
    .map((tripDoc) => tripFromData(tripDoc.id, tripDoc.data()))
    .sort((left, right) => left.startAt.getTime() - right.startAt.getTime());
};

const scheduleSpecs = (
  trip: Pick<NewTrip, 'vehicleId' | 'driverId' | 'startAt' | 'endAt'>,
): ScheduleSpec[] => {
  const resources: Array<[ScheduleResource, string | undefined]> = [
    ['vehicle', trip.vehicleId],
    ['driver', trip.driverId],
  ];
  return resources.flatMap(([resource, resourceId]) =>
    resourceId
      ? datesTouchedBy(trip.startAt, trip.endAt).map((date) => {
          const id = `${resource}_${resourceId}_${date}`;
          return {
            id,
            resource,
            resourceId,
            date,
            ref: businessDocument('tripResourceSchedules', id),
          };
        })
      : [],
  );
};

const reservationFromTrip = (
  trip: Pick<Trip, 'id' | 'startAt' | 'endAt' | 'status'>,
): ScheduleReservation => ({
  tripId: trip.id,
  startAt: trip.startAt.getTime(),
  endAt: trip.endAt.getTime(),
  status: trip.status,
});

const legacyReservations = (
  spec: ScheduleSpec,
  knownTrips: TripScheduleSource[],
): ScheduleReservation[] =>
  knownTrips
    .filter((trip) => {
      const resourceId = spec.resource === 'vehicle' ? trip.vehicleId : trip.driverId;
      return (
        resourceId === spec.resourceId &&
        datesTouchedBy(trip.startAt, trip.endAt).includes(spec.date)
      );
    })
    .map(reservationFromTrip);

const readReservations = (value: unknown, scheduleId: string): ScheduleReservation[] => {
  if (!Array.isArray(value)) throw new Error(`Invalid trip schedule ${scheduleId}`);
  return value.map((reservation) => {
    if (
      typeof reservation?.tripId !== 'string' ||
      typeof reservation.startAt !== 'number' ||
      typeof reservation.endAt !== 'number' ||
      !Number.isFinite(reservation.startAt) ||
      !Number.isFinite(reservation.endAt)
    )
      throw new Error(`Invalid reservation in trip schedule ${scheduleId}`);
    return {
      tripId: reservation.tripId,
      startAt: reservation.startAt,
      endAt: reservation.endAt,
      status: tripStatusFromData(reservation.status),
    };
  });
};

const uniqueScheduleSpecs = (specs: ScheduleSpec[]) => [
  ...new Map(specs.map((spec) => [spec.id, spec])).values(),
];

const readScheduleStates = async (
  transaction: Transaction,
  specs: ScheduleSpec[],
  knownTrips: TripScheduleSource[],
) => {
  const snapshots = await Promise.all(specs.map((spec) => transaction.get(spec.ref)));
  return new Map(
    specs.map((spec, index) => {
      const snapshot = snapshots[index];
      const reservations = snapshot.exists()
        ? readReservations(snapshot.data().reservations, spec.id)
        : [
            ...new Map(
              legacyReservations(spec, knownTrips).map((reservation) => [
                reservation.tripId,
                reservation,
              ]),
            ).values(),
          ];
      return [spec.id, { spec, snapshot, reservations }] as const;
    }),
  );
};

const tripStatusFromData = (value: unknown): TripStatus => {
  if (
    value === 'planned' ||
    value === 'confirmed' ||
    value === 'in_progress' ||
    value === 'completed' ||
    value === 'cancelled'
  )
    return value;
  throw new Error('Trip has an invalid status');
};

const existingTripSource = (data: Record<string, unknown>, tripId: string): TripScheduleSource => {
  if (!(data.startAt instanceof Timestamp) || !(data.endAt instanceof Timestamp)) {
    throw new Error(`Trip ${tripId} has invalid schedule timestamps`);
  }
  const startAt = data.startAt.toDate();
  const endAt = data.endAt.toDate();
  if (endAt <= startAt) throw new Error(`Trip ${tripId} has an invalid time range`);
  return {
    id: tripId,
    startAt,
    endAt,
    status: tripStatusFromData(data.status),
    vehicleId: typeof data.vehicleId === 'string' ? data.vehicleId : undefined,
    driverId: typeof data.driverId === 'string' ? data.driverId : undefined,
  };
};

const existingTripResourceSpecs = (trip: TripScheduleSource) =>
  scheduleSpecs({
    startAt: trip.startAt,
    endAt: trip.endAt,
    vehicleId: trip.vehicleId,
    driverId: trip.driverId,
  });

const validateTrip = (trip: NewTrip) => {
  if (!trip.customerId.trim() || trip.customerId.includes('/'))
    throw new Error('Trip must reference a valid customer ID');
  for (const [label, id] of [
    ['driver', trip.driverId],
    ['vehicle', trip.vehicleId],
  ] as const) {
    if (id !== undefined && (!id.trim() || id.includes('/')))
      throw new Error(`Trip has an invalid ${label} ID`);
  }
  if (
    !Number.isFinite(trip.startAt.getTime()) ||
    !Number.isFinite(trip.endAt.getTime()) ||
    trip.endAt <= trip.startAt
  ) {
    throw new Error('Trip must have a valid start and end time');
  }
  if (!Number.isSafeInteger(trip.customerPriceAgorot) || trip.customerPriceAgorot < 0) {
    throw new Error('Customer price must be a non-negative integer amount in agorot');
  }
  if (!Number.isSafeInteger(trip.driverCostAgorot) || trip.driverCostAgorot < 0) {
    throw new Error('Driver cost must be a non-negative integer amount in agorot');
  }
  if (
    trip.vatRateBasisPoints !== undefined &&
    (!Number.isSafeInteger(trip.vatRateBasisPoints) ||
      trip.vatRateBasisPoints < 0 ||
      trip.vatRateBasisPoints > 10_000)
  )
    throw new Error('Trip VAT rate must be between 0 and 100 percent');
};

const getPaidAmount = (
  data: Record<string, unknown>,
  field: 'customerPaidAgorot' | 'driverPaidAgorot',
  total: number,
) => {
  const amount = data[field];
  if (amount === undefined)
    return field === 'customerPaidAgorot' && data.paymentStatus === 'paid' ? total : 0;
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0) {
    throw new Error(`Trip has an invalid ${field} balance`);
  }
  return amount;
};

const paymentStatusFor = (paid: number, due: number) => {
  if (paid >= due) return 'paid';
  return paid > 0 ? 'partially_paid' : 'unpaid';
};

const writeScheduleStates = (
  transaction: Transaction,
  states: Awaited<ReturnType<typeof readScheduleStates>>,
  now: Timestamp,
) => {
  for (const { spec, snapshot, reservations } of states.values()) {
    transaction.set(spec.ref, {
      resource: spec.resource,
      resourceId: spec.resourceId,
      date: spec.date,
      reservations,
      createdAt: snapshot.exists() ? (snapshot.data().createdAt ?? now) : now,
      updatedAt: now,
    });
  }
};

const saveTripTransaction = async (
  id: string,
  trip: NewTrip,
  options: SaveTripOptions,
  creating: boolean,
) => {
  validateTrip(trip);
  const tripRef = businessDocument('trips', id);
  const activityRef = doc(businessCollection('tripActivity'));
  const now = Timestamp.now();

  await runTransaction(db, async (transaction) => {
    let existingData: Record<string, unknown> | undefined;
    if (!creating) {
      const tripSnapshot = await transaction.get(tripRef);
      if (!tripSnapshot.exists()) throw new Error('Trip does not exist');
      existingData = tripSnapshot.data();
    } else if (options.tripId) {
      const tripSnapshot = await transaction.get(tripRef);
      if (tripSnapshot.exists()) {
        const existing = tripSnapshot.data();
        if (existing.seriesId === trip.seriesId && existing.occurrenceKey === trip.occurrenceKey)
          return;
        throw new Error('Trip ID is already in use');
      }
    }

    const customerRef = businessDocument('customers', trip.customerId);
    const driverRef = trip.driverId ? businessDocument('drivers', trip.driverId) : undefined;
    const vehicleRef = trip.vehicleId ? businessDocument('vehicles', trip.vehicleId) : undefined;
    const [customerSnapshot, driverSnapshot, vehicleSnapshot] = await Promise.all([
      transaction.get(customerRef),
      driverRef ? transaction.get(driverRef) : Promise.resolve(undefined),
      vehicleRef ? transaction.get(vehicleRef) : Promise.resolve(undefined),
    ]);
    if (!customerSnapshot.exists()) throw new Error('Trip customer does not exist');
    if (driverSnapshot && !driverSnapshot.exists()) throw new Error('Trip driver does not exist');
    if (vehicleSnapshot && !vehicleSnapshot.exists())
      throw new Error('Trip vehicle does not exist');

    const existingSource = existingData ? existingTripSource(existingData, id) : undefined;
    const oldSpecs = existingSource ? existingTripResourceSpecs(existingSource) : [];
    const newSpecs = scheduleSpecs(trip);
    const allSpecs = uniqueScheduleSpecs([...oldSpecs, ...newSpecs]);
    const knownTrips = existingSource
      ? [...options.knownTrips, existingSource]
      : options.knownTrips;
    const states = await readScheduleStates(transaction, allSpecs, knownTrips);

    for (const state of states.values()) {
      state.reservations.splice(
        0,
        state.reservations.length,
        ...state.reservations.filter((reservation) => reservation.tripId !== id),
      );
    }

    const conflicts = new Map<string, TripResourceConflict>();
    for (const spec of newSpecs) {
      const state = states.get(spec.id);
      if (!state) continue;
      for (const reservation of state.reservations) {
        if (options.ignoreTripIds?.includes(reservation.tripId)) continue;
        if (
          reservation.status !== 'cancelled' &&
          trip.startAt.getTime() < reservation.endAt &&
          trip.endAt.getTime() > reservation.startAt
        ) {
          conflicts.set(`${spec.resource}:${reservation.tripId}`, {
            tripId: reservation.tripId,
            resource: spec.resource,
          });
        }
      }
    }
    if (conflicts.size > 0 && !options.allowConflicts)
      throw new TripConflictError([...conflicts.values()]);

    const status = existingSource?.status ?? 'planned';
    const reservation = reservationFromTrip({
      id,
      startAt: trip.startAt,
      endAt: trip.endAt,
      status,
    });
    for (const spec of newSpecs) states.get(spec.id)?.reservations.push(reservation);

    const fields = tripFields(trip);
    if (creating) {
      transaction.set(tripRef, {
        ...fields,
        status: 'planned',
        source: 'manual',
        paymentStatus: 'unpaid',
        customerPaidAgorot: 0,
        driverPaidAgorot: 0,
        attachments: [],
        calendarSyncStatus: 'not_requested',
        createdAt: now,
        updatedAt: now,
      });
      transaction.set(activityRef, {
        tripId: id,
        action: 'created',
        ...(auth.currentUser?.uid ? { actorUid: auth.currentUser.uid } : {}),
        changedFields: ['trip'],
        occurredAt: now,
      });
    } else {
      if (!existingData) throw new Error('Trip does not exist');
      const existingCustomerPrice = existingData.customerPriceAgorot;
      const existingDriverCost = existingData.driverCostAgorot;
      const existingVatRate = existingData.vatRateBasisPoints;
      if (
        typeof existingCustomerPrice !== 'number' ||
        !Number.isSafeInteger(existingCustomerPrice) ||
        existingCustomerPrice < 0 ||
        typeof existingDriverCost !== 'number' ||
        !Number.isSafeInteger(existingDriverCost) ||
        existingDriverCost < 0 ||
        (existingVatRate !== undefined &&
          (typeof existingVatRate !== 'number' ||
            !Number.isSafeInteger(existingVatRate) ||
            existingVatRate < 0 ||
            existingVatRate > 10_000))
      )
        throw new Error('Trip has invalid financial amounts');
      const existingReceivable =
        existingCustomerPrice +
        calculateVatAgorot(
          existingCustomerPrice,
          typeof existingVatRate === 'number' ? existingVatRate : 0,
        );
      const customerPaidAgorot = getPaidAmount(
        existingData,
        'customerPaidAgorot',
        existingReceivable,
      );
      const driverPaidAgorot = getPaidAmount(existingData, 'driverPaidAgorot', existingDriverCost);
      transaction.update(tripRef, {
        ...fields,
        customerName: deleteField(),
        description: trip.description ?? deleteField(),
        origin: trip.origin ?? deleteField(),
        destination: trip.destination ?? deleteField(),
        driverId: trip.driverId ?? deleteField(),
        vehicleId: trip.vehicleId ?? deleteField(),
        notes: trip.notes ?? deleteField(),
        customerPaidAgorot,
        driverPaidAgorot,
        paymentStatus: paymentStatusFor(customerPaidAgorot, tripReceivableAgorot(trip)),
        updatedAt: now,
      });
      const comparableFields: Record<string, unknown> = {
        title: trip.title,
        customerId: trip.customerId,
        description: trip.description,
        origin: trip.origin,
        destination: trip.destination,
        startAt: trip.startAt.getTime(),
        endAt: trip.endAt.getTime(),
        driverId: trip.driverId,
        vehicleId: trip.vehicleId,
        customerPriceAgorot: trip.customerPriceAgorot,
        driverCostAgorot: trip.driverCostAgorot,
        vatRateBasisPoints: trip.vatRateBasisPoints,
        notes: trip.notes,
      };
      const changedFields = Object.entries(comparableFields)
        .filter(([key, next]) => {
          const current = existingData?.[key];
          const currentValue = current instanceof Timestamp ? current.toMillis() : current;
          return currentValue !== next;
        })
        .map(([key]) => key);
      if (changedFields.length > 0) {
        transaction.set(activityRef, {
          tripId: id,
          action: 'updated',
          ...(auth.currentUser?.uid ? { actorUid: auth.currentUser.uid } : {}),
          changedFields,
          occurredAt: now,
        });
      }
    }
    writeScheduleStates(transaction, states, now);
  });
};

const isNonNegativeAgorot = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

export const tripFromData = (id: string, data: Record<string, unknown>): Trip => {
  if (
    typeof data.title !== 'string' ||
    typeof data.customerId !== 'string' ||
    !(data.startAt instanceof Timestamp) ||
    !(data.endAt instanceof Timestamp) ||
    !(data.createdAt instanceof Timestamp) ||
    !isNonNegativeAgorot(data.customerPriceAgorot) ||
    !isNonNegativeAgorot(data.driverCostAgorot)
  )
    throw new Error(`Trip ${id} has invalid data`);
  const optionalString = (key: string) => {
    const value = data[key];
    if (value !== undefined && typeof value !== 'string')
      throw new Error(`Trip ${id} has invalid ${key}`);
    return value;
  };

  const paymentStatus = data.paymentStatus;
  if (
    paymentStatus !== undefined &&
    paymentStatus !== 'unpaid' &&
    paymentStatus !== 'partially_paid' &&
    paymentStatus !== 'paid'
  )
    throw new Error(`Trip ${id} has invalid payment status`);
  const optionalAmount = (key: string) => {
    const value = data[key];
    if (value !== undefined && !isNonNegativeAgorot(value)) {
      throw new Error(`Trip ${id} has invalid ${key}`);
    }
    return value;
  };
  const vatRateBasisPoints = data.vatRateBasisPoints;
  if (
    vatRateBasisPoints !== undefined &&
    (typeof vatRateBasisPoints !== 'number' ||
      !Number.isSafeInteger(vatRateBasisPoints) ||
      vatRateBasisPoints < 0 ||
      vatRateBasisPoints > 10_000)
  )
    throw new Error(`Trip ${id} has an invalid VAT rate`);
  return {
    id,
    title: data.title,
    customerId: data.customerId,
    ...(typeof data.customerName === 'string' ? { customerName: data.customerName } : {}),
    description: optionalString('description'),
    origin: optionalString('origin'),
    destination: optionalString('destination'),
    startAt: data.startAt.toDate(),
    endAt: data.endAt.toDate(),
    driverId: optionalString('driverId'),
    vehicleId: optionalString('vehicleId'),
    status: tripStatusFromData(data.status),
    cancellationReason: optionalString('cancellationReason'),
    paymentStatus,
    customerPaidAgorot: optionalAmount('customerPaidAgorot'),
    driverPaidAgorot: optionalAmount('driverPaidAgorot'),
    customerPriceAgorot: data.customerPriceAgorot,
    driverCostAgorot: data.driverCostAgorot,
    ...(typeof vatRateBasisPoints === 'number' ? { vatRateBasisPoints } : {}),
    notes: optionalString('notes'),
    seriesId: optionalString('seriesId'),
    occurrenceKey: optionalString('occurrenceKey'),
    googleCalendarEventId: optionalString('googleCalendarEventId'),
    createdAt: data.createdAt.toDate(),
  };
};

export const getTripById = async (id: string): Promise<Trip> => {
  const snapshot = await getDoc(businessDocument('trips', id));
  if (!snapshot.exists()) throw new Error(`Trip ${id} does not exist`);
  return tripFromData(snapshot.id, snapshot.data());
};

export const listenTrips = (
  from: Date,
  to: Date,
  next: (items: Trip[]) => void,
  fail: (error: Error) => void,
) =>
  onSnapshot(
    query(
      businessCollection('trips'),
      where('startAt', '>=', Timestamp.fromDate(from)),
      where('startAt', '<', Timestamp.fromDate(to)),
      orderBy('startAt'),
    ),
    (snapshot) => {
      let items: Trip[];
      try {
        items = snapshot.docs.map((tripDoc) => tripFromData(tripDoc.id, tripDoc.data()));
      } catch (cause) {
        fail(cause instanceof Error ? cause : new Error('Trip data is invalid'));
        return;
      }
      next(items);
    },
    fail,
  );

export const getTripsBetween = async (from: Date, to: Date) => {
  const snapshot = await getDocs(
    query(
      businessCollection('trips'),
      where('startAt', '>=', Timestamp.fromDate(from)),
      where('startAt', '<', Timestamp.fromDate(to)),
      orderBy('startAt'),
    ),
  );
  return snapshot.docs.map((tripDoc) => tripFromData(tripDoc.id, tripDoc.data()));
};

export const getAllTrips = async () => {
  const snapshot = await getDocs(query(businessCollection('trips'), orderBy('startAt', 'desc')));
  return snapshot.docs.map((tripDoc) => tripFromData(tripDoc.id, tripDoc.data()));
};

export const saveGoogleCalendarEventId = (tripId: string, eventId: string) =>
  updateDoc(businessDocument('trips', tripId), {
    googleCalendarEventId: eventId,
    calendarSyncStatus: 'synced',
  });

export const listenAllTrips = (next: (items: Trip[]) => void, fail: (error: Error) => void) =>
  onSnapshot(
    query(businessCollection('trips'), orderBy('startAt', 'desc')),
    (snapshot) => {
      try {
        next(snapshot.docs.map((tripDoc) => tripFromData(tripDoc.id, tripDoc.data())));
      } catch (cause) {
        fail(cause instanceof Error ? cause : new Error('Trip data is invalid'));
      }
    },
    fail,
  );

export const listenTripActivity = (
  tripId: string,
  next: (items: TripActivity[]) => void,
  fail: (error: Error) => void,
) =>
  onSnapshot(
    query(businessCollection('tripActivity'), where('tripId', '==', tripId)),
    (snapshot) => {
      try {
        const items = snapshot.docs.map((activityDoc): TripActivity => {
          const data = activityDoc.data();
          const isTripStatus = (value: unknown): value is TripStatus =>
            value === 'planned' ||
            value === 'confirmed' ||
            value === 'in_progress' ||
            value === 'completed' ||
            value === 'cancelled';
          if (
            data.tripId !== tripId ||
            (data.action !== 'created' &&
              data.action !== 'updated' &&
              data.action !== 'status_changed') ||
            !(data.occurredAt instanceof Timestamp) ||
            !Array.isArray(data.changedFields) ||
            !data.changedFields.every(
              (field: unknown) => typeof field === 'string' && field.length > 0,
            ) ||
            (data.actorUid !== undefined && typeof data.actorUid !== 'string') ||
            (data.fromStatus !== undefined && !isTripStatus(data.fromStatus)) ||
            (data.toStatus !== undefined && !isTripStatus(data.toStatus)) ||
            (data.action === 'status_changed' &&
              (!isTripStatus(data.fromStatus) || !isTripStatus(data.toStatus))) ||
            (data.cancellationReason !== undefined && typeof data.cancellationReason !== 'string')
          )
            throw new Error(`Trip activity ${activityDoc.id} has invalid data`);
          return {
            id: activityDoc.id,
            tripId,
            action: data.action,
            actorUid: data.actorUid,
            occurredAt: data.occurredAt.toDate(),
            changedFields: data.changedFields,
            fromStatus: data.fromStatus,
            toStatus: data.toStatus,
            cancellationReason: data.cancellationReason,
          };
        });
        next(items.sort((left, right) => right.occurredAt.getTime() - left.occurredAt.getTime()));
      } catch (cause) {
        fail(cause instanceof Error ? cause : new Error('Trip activity data is invalid'));
      }
    },
    fail,
  );
const defaultSaveOptions: SaveTripOptions = { knownTrips: [], allowConflicts: false };

export const createTrip = async (trip: NewTrip, options: SaveTripOptions = defaultSaveOptions) => {
  const tripRef = options.tripId
    ? businessDocument('trips', options.tripId)
    : doc(businessCollection('trips'));
  await saveTripTransaction(tripRef.id, trip, options, true);
  return tripRef;
};

export const editTrip = async (
  id: string,
  trip: NewTrip,
  options: SaveTripOptions = defaultSaveOptions,
) => saveTripTransaction(id, trip, options, false);

export const updateTripStatus = async (
  id: string,
  status: TripStatus,
  knownTrips: Trip[] = [],
  cancellationReason?: string,
) => {
  if (status === 'cancelled' && cancellationReason !== undefined && !cancellationReason.trim()) {
    throw new Error('Cancellation reason cannot be empty');
  }
  const tripRef = businessDocument('trips', id);
  const activityRef = doc(businessCollection('tripActivity'));
  const now = Timestamp.now();
  await runTransaction(db, async (transaction) => {
    const tripSnapshot = await transaction.get(tripRef);
    if (!tripSnapshot.exists()) throw new Error('Trip does not exist');
    const trip = existingTripSource(tripSnapshot.data(), id);
    if (trip.status === status) return;
    const specs = existingTripResourceSpecs(trip);
    const states = await readScheduleStates(transaction, specs, [...knownTrips, trip]);
    const reservation = reservationFromTrip({ ...trip, status });
    for (const state of states.values()) {
      state.reservations.splice(
        0,
        state.reservations.length,
        ...state.reservations.filter((item) => item.tripId !== id),
      );
      state.reservations.push(reservation);
    }

    transaction.update(tripRef, {
      status,
      updatedAt: now,
      ...(status === 'completed' ? { completedAt: now } : {}),
      ...(status === 'cancelled'
        ? {
            cancelledAt: now,
            ...(cancellationReason?.trim()
              ? { cancellationReason: cancellationReason.trim() }
              : {}),
          }
        : {}),
    });
    transaction.set(activityRef, {
      tripId: id,
      action: 'status_changed',
      ...(auth.currentUser?.uid ? { actorUid: auth.currentUser.uid } : {}),
      changedFields: ['status'],
      fromStatus: trip.status,
      toStatus: status,
      ...(status === 'cancelled' && cancellationReason?.trim()
        ? { cancellationReason: cancellationReason.trim() }
        : {}),
      occurredAt: now,
    });
    writeScheduleStates(transaction, states, now);
  });
};

export const deleteTrip = async (id: string, knownTrips: Trip[] = []) => {
  const tripRef = businessDocument('trips', id);
  const now = Timestamp.now();
  await runTransaction(db, async (transaction) => {
    const tripSnapshot = await transaction.get(tripRef);
    if (!tripSnapshot.exists()) throw new Error('Trip does not exist');
    const trip = existingTripSource(tripSnapshot.data(), id);
    if (trip.status !== 'cancelled') throw new Error('Only cancelled trips can be removed');
    const specs = existingTripResourceSpecs(trip);
    const states = await readScheduleStates(transaction, specs, [...knownTrips, trip]);
    for (const state of states.values()) {
      state.reservations.splice(
        0,
        state.reservations.length,
        ...state.reservations.filter((item) => item.tripId !== id),
      );
    }
    transaction.delete(tripRef);
    writeScheduleStates(transaction, states, now);
  });

  const activitySnapshot = await getDocs(
    query(businessCollection('tripActivity'), where('tripId', '==', id)),
  );
  await Promise.all(activitySnapshot.docs.map((activityDoc) => deleteDoc(activityDoc.ref)));
};
