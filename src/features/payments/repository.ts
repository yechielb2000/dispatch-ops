import {
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { businessCollection, businessDocument } from '../../lib/businessData';
import { reversePaidAgorot, tripReceivableAgorot } from '../finance/money';
import type { TripPaymentStatus } from '../calendar/trip';

export type PaymentDirection = 'RECEIVABLE' | 'PAYABLE';
export type PaymentMethod = 'BANK_TRANSFER' | 'CHECK' | 'CASH' | 'OTHER';
export type PaymentKind = 'PAYMENT' | 'REVERSAL';

export interface Payment {
  id: string;
  tripId: string;
  kind: PaymentKind;
  reversalOfPaymentId?: string;
  direction: PaymentDirection;
  amountAgorot: number;
  currency: 'ILS';
  method: PaymentMethod;
  paymentDate: Date;
  referenceNumber?: string;
  notes?: string;
  createdAt: Date;
}

export interface CreatePaymentInput {
  paymentId: string;
  tripId: string;
  direction: PaymentDirection;
  amountAgorot: number;
  method: PaymentMethod;
  paymentDate: Date;
  referenceNumber?: string;
  notes?: string;
}

export class PaymentExceedsBalanceError extends Error {
  constructor(readonly remainingBalanceAgorot: number) {
    super('Payment exceeds the outstanding balance');
    this.name = 'PaymentExceedsBalanceError';
  }
}

export class PaymentIdempotencyConflictError extends Error {
  constructor() {
    super('Payment ID is already associated with different payment details');
    this.name = 'PaymentIdempotencyConflictError';
  }
}

export const createPaymentId = () => doc(businessCollection('payments')).id;

const isSafeAgorot = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const paidAmountFromTrip = (
  trip: Record<string, unknown>,
  field: 'customerPaidAgorot' | 'driverPaidAgorot',
  legacyTotal: number,
) => {
  const amount = trip[field];
  if (amount === undefined)
    return field === 'customerPaidAgorot' && trip.paymentStatus === 'paid' ? legacyTotal : 0;
  if (!isSafeAgorot(amount)) throw new Error(`Trip has an invalid ${field} balance`);
  return amount;
};

const paymentStatusFor = (paid: number, due: number): TripPaymentStatus => {
  if (paid >= due) return 'paid';
  if (paid > 0) return 'partially_paid';
  return 'unpaid';
};
const isPaymentDirection = (value: unknown): value is PaymentDirection =>
  value === 'RECEIVABLE' || value === 'PAYABLE';
const isPaymentMethod = (value: unknown): value is PaymentMethod =>
  value === 'BANK_TRANSFER' || value === 'CHECK' || value === 'CASH' || value === 'OTHER';

export const createTripPayment = async (
  input: CreatePaymentInput,
  approvedOverpaymentAgorot = 0,
) => {
  if (!input.paymentId || input.paymentId.includes('/')) throw new Error('Payment ID is invalid');
  if (!isSafeAgorot(input.amountAgorot) || input.amountAgorot === 0) {
    throw new Error('Payment amount must be a positive integer in agorot');
  }
  if (!Number.isFinite(input.paymentDate.getTime())) throw new Error('Payment date is invalid');
  if (!isSafeAgorot(approvedOverpaymentAgorot))
    throw new Error('Overpayment approval must be a non-negative integer amount');
  if (!['RECEIVABLE', 'PAYABLE'].includes(input.direction))
    throw new Error('Payment direction is invalid');
  if (!['BANK_TRANSFER', 'CHECK', 'CASH', 'OTHER'].includes(input.method))
    throw new Error('Payment method is invalid');

  const tripRef = businessDocument('trips', input.tripId);
  const paymentRef = businessDocument('payments', input.paymentId);
  const now = Timestamp.now();

  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(tripRef);
    const existingPaymentSnapshot = await transaction.get(paymentRef);
    if (!snapshot.exists()) throw new Error('Trip does not exist');
    const trip = snapshot.data();
    const customerPrice = trip.customerPriceAgorot;
    const driverCost = trip.driverCostAgorot;
    const vatRateBasisPoints = trip.vatRateBasisPoints;
    if (!isSafeAgorot(customerPrice) || !isSafeAgorot(driverCost))
      throw new Error('Trip has invalid financial amounts');
    if (
      vatRateBasisPoints !== undefined &&
      (!Number.isSafeInteger(vatRateBasisPoints) ||
        vatRateBasisPoints < 0 ||
        vatRateBasisPoints > 10_000)
    ) {
      throw new Error('Trip has an invalid VAT rate');
    }
    const receivableTotal = tripReceivableAgorot({
      customerPriceAgorot: customerPrice,
      vatRateBasisPoints: typeof vatRateBasisPoints === 'number' ? vatRateBasisPoints : undefined,
    });
    if (input.direction === 'PAYABLE' && (!trip.driverId || driverCost === 0)) {
      throw new Error('A payable requires an assigned driver and a positive driver cost');
    }

    const isReceivable = input.direction === 'RECEIVABLE';
    const totalDue = isReceivable ? receivableTotal : driverCost;
    const paidField = isReceivable ? 'customerPaidAgorot' : 'driverPaidAgorot';
    const currentPaid = paidAmountFromTrip(trip, paidField, totalDue);
    const nextCustomerPaid = paidAmountFromTrip(trip, 'customerPaidAgorot', receivableTotal);
    const nextDriverPaid = paidAmountFromTrip(trip, 'driverPaidAgorot', driverCost);
    if (existingPaymentSnapshot.exists()) {
      const existing = existingPaymentSnapshot.data();
      const paymentDate = existing.paymentDate;
      if (
        existing.tripId !== input.tripId ||
        existing.direction !== input.direction ||
        existing.amountAgorot !== input.amountAgorot ||
        existing.method !== input.method ||
        !(paymentDate instanceof Timestamp) ||
        paymentDate.toMillis() !== input.paymentDate.getTime() ||
        existing.referenceNumber !== (input.referenceNumber?.trim() || undefined) ||
        existing.notes !== (input.notes?.trim() || undefined) ||
        !(existing.createdAt instanceof Timestamp)
      )
        throw new PaymentIdempotencyConflictError();

      return {
        payment: {
          id: paymentRef.id,
          tripId: input.tripId,
          kind: 'PAYMENT',
          direction: input.direction,
          amountAgorot: input.amountAgorot,
          currency: 'ILS' as const,
          method: input.method,
          paymentDate: paymentDate.toDate(),
          referenceNumber: existing.referenceNumber,
          notes: existing.notes,
          createdAt: existing.createdAt.toDate(),
        },
        customerPaidAgorot: nextCustomerPaid,
        driverPaidAgorot: nextDriverPaid,
        paymentStatus: paymentStatusFor(nextCustomerPaid, receivableTotal),
      };
    }

    const remaining = Math.max(0, totalDue - currentPaid);
    const overpayment = Math.max(0, input.amountAgorot - remaining);
    if (overpayment > approvedOverpaymentAgorot) throw new PaymentExceedsBalanceError(remaining);

    const newCustomerPaid = isReceivable ? currentPaid + input.amountAgorot : nextCustomerPaid;
    const newDriverPaid = isReceivable ? nextDriverPaid : currentPaid + input.amountAgorot;
    const paymentStatus = paymentStatusFor(newCustomerPaid, receivableTotal);
    const paymentDate = Timestamp.fromDate(input.paymentDate);

    transaction.set(paymentRef, {
      tripId: input.tripId,
      kind: 'PAYMENT',
      direction: input.direction,
      amountAgorot: input.amountAgorot,
      currency: 'ILS',
      method: input.method,
      paymentDate,
      ...(input.referenceNumber?.trim() ? { referenceNumber: input.referenceNumber.trim() } : {}),
      ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
      createdAt: now,
      updatedAt: now,
    });
    transaction.update(tripRef, {
      customerPaidAgorot: newCustomerPaid,
      driverPaidAgorot: newDriverPaid,
      paymentStatus,
      updatedAt: now,
    });

    return {
      payment: {
        id: paymentRef.id,
        tripId: input.tripId,
        kind: 'PAYMENT',
        direction: input.direction,
        amountAgorot: input.amountAgorot,
        currency: 'ILS' as const,
        method: input.method,
        paymentDate: input.paymentDate,
        referenceNumber: input.referenceNumber?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        createdAt: now.toDate(),
      },
      customerPaidAgorot: newCustomerPaid,
      driverPaidAgorot: newDriverPaid,
      paymentStatus,
    };
  });
};

export class PaymentReversalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaymentReversalError';
  }
}

export const reverseTripPayment = async (paymentId: string) => {
  if (!paymentId || paymentId.includes('/'))
    throw new PaymentReversalError('Payment ID is invalid');
  const originalRef = businessDocument('payments', paymentId);
  const reversalRef = businessDocument('payments', `REV_${paymentId}`);
  const now = Timestamp.now();
  return runTransaction(db, async (transaction) => {
    const originalSnapshot = await transaction.get(originalRef);
    if (!originalSnapshot.exists()) throw new PaymentReversalError('Payment does not exist');
    const original = originalSnapshot.data();
    if (
      (original.kind !== undefined && original.kind !== 'PAYMENT') ||
      typeof original.tripId !== 'string' ||
      !isPaymentDirection(original.direction) ||
      !isSafeAgorot(original.amountAgorot) ||
      original.amountAgorot === 0 ||
      original.currency !== 'ILS' ||
      !isPaymentMethod(original.method)
    )
      throw new PaymentReversalError('Only a valid original payment can be reversed');

    const tripRef = businessDocument('trips', original.tripId);
    const [tripSnapshot, existingReversalSnapshot] = await Promise.all([
      transaction.get(tripRef),
      transaction.get(reversalRef),
    ]);
    if (!tripSnapshot.exists()) throw new PaymentReversalError('Payment trip does not exist');
    const trip = tripSnapshot.data();
    const customerPrice = trip.customerPriceAgorot;
    const driverCost = trip.driverCostAgorot;
    const vatRate = trip.vatRateBasisPoints;
    if (
      !isSafeAgorot(customerPrice) ||
      !isSafeAgorot(driverCost) ||
      (vatRate !== undefined && (!Number.isSafeInteger(vatRate) || vatRate < 0 || vatRate > 10_000))
    )
      throw new PaymentReversalError('Trip has invalid financial amounts');
    const customerDue = tripReceivableAgorot({
      customerPriceAgorot: customerPrice,
      vatRateBasisPoints: typeof vatRate === 'number' ? vatRate : undefined,
    });
    const customerPaid = paidAmountFromTrip(trip, 'customerPaidAgorot', customerDue);
    const driverPaid = paidAmountFromTrip(trip, 'driverPaidAgorot', driverCost);
    if (existingReversalSnapshot.exists()) {
      const existing = existingReversalSnapshot.data();
      if (
        existing.kind !== 'REVERSAL' ||
        existing.reversalOfPaymentId !== paymentId ||
        existing.tripId !== original.tripId ||
        existing.direction !== original.direction ||
        existing.amountAgorot !== original.amountAgorot ||
        existing.currency !== 'ILS' ||
        existing.method !== original.method ||
        !(existing.paymentDate instanceof Timestamp) ||
        !(existing.createdAt instanceof Timestamp) ||
        !(existing.updatedAt instanceof Timestamp)
      ) {
        throw new PaymentReversalError('A conflicting reversal record already exists');
      }
      return {
        paymentId: existingReversalSnapshot.id,
        customerPaidAgorot: customerPaid,
        driverPaidAgorot: driverPaid,
        paymentStatus: paymentStatusFor(customerPaid, customerDue),
      };
    }

    const isReceivable = original.direction === 'RECEIVABLE';
    const currentPaid = isReceivable ? customerPaid : driverPaid;
    if (currentPaid < original.amountAgorot) {
      throw new PaymentReversalError('The payment has already been fully or partially reversed');
    }
    const remainingPaid = reversePaidAgorot(currentPaid, original.amountAgorot);
    const nextCustomerPaid = isReceivable ? remainingPaid : customerPaid;
    const nextDriverPaid = isReceivable ? driverPaid : remainingPaid;
    const paymentStatus = paymentStatusFor(nextCustomerPaid, customerDue);
    transaction.set(reversalRef, {
      tripId: original.tripId,
      kind: 'REVERSAL',
      reversalOfPaymentId: paymentId,
      direction: original.direction,
      amountAgorot: original.amountAgorot,
      currency: 'ILS',
      method: original.method,
      paymentDate: now,
      notes: `ביטול תנועה ${paymentId}`,
      createdAt: now,
      updatedAt: now,
    });
    transaction.update(tripRef, {
      customerPaidAgorot: nextCustomerPaid,
      driverPaidAgorot: nextDriverPaid,
      paymentStatus,
      updatedAt: now,
    });
    return {
      paymentId: reversalRef.id,
      customerPaidAgorot: nextCustomerPaid,
      driverPaidAgorot: nextDriverPaid,
      paymentStatus,
    };
  });
};

const paymentFromData = (
  id: string,
  data: Record<string, unknown>,
  expectedTripId?: string,
): Payment => {
  const kind = data.kind === undefined ? 'PAYMENT' : data.kind;
  if (
    typeof data.tripId !== 'string' ||
    (expectedTripId !== undefined && data.tripId !== expectedTripId) ||
    !isPaymentDirection(data.direction) ||
    !isSafeAgorot(data.amountAgorot) ||
    data.amountAgorot === 0 ||
    data.currency !== 'ILS' ||
    !isPaymentMethod(data.method) ||
    (kind !== 'PAYMENT' && kind !== 'REVERSAL') ||
    (kind === 'REVERSAL' && typeof data.reversalOfPaymentId !== 'string') ||
    (kind === 'PAYMENT' && data.reversalOfPaymentId !== undefined) ||
    !(data.paymentDate instanceof Timestamp) ||
    !(data.createdAt instanceof Timestamp) ||
    (data.referenceNumber !== undefined && typeof data.referenceNumber !== 'string') ||
    (data.notes !== undefined && typeof data.notes !== 'string')
  )
    throw new Error(`Payment ${id} has invalid data`);
  return {
    id,
    tripId: data.tripId,
    kind,
    reversalOfPaymentId:
      typeof data.reversalOfPaymentId === 'string' ? data.reversalOfPaymentId : undefined,
    direction: data.direction,
    amountAgorot: data.amountAgorot,
    currency: data.currency,
    method: data.method,
    paymentDate: data.paymentDate.toDate(),
    referenceNumber: typeof data.referenceNumber === 'string' ? data.referenceNumber : undefined,
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    createdAt: data.createdAt.toDate(),
  };
};

export const listenTripPayments = (
  tripId: string,
  next: (payments: Payment[]) => void,
  fail: (error: Error) => void,
) =>
  onSnapshot(
    query(businessCollection('payments'), where('tripId', '==', tripId)),
    (snapshot) => {
      try {
        next(
          snapshot.docs
            .map((paymentDoc) => paymentFromData(paymentDoc.id, paymentDoc.data(), tripId))
            .sort((left, right) => right.paymentDate.getTime() - left.paymentDate.getTime()),
        );
      } catch (cause) {
        fail(cause instanceof Error ? cause : new Error('Payment data is invalid'));
      }
    },
    fail,
  );

export const listenPaymentsBetween = (
  from: Date,
  to: Date,
  next: (payments: Payment[]) => void,
  fail: (error: Error) => void,
) =>
  onSnapshot(
    query(
      businessCollection('payments'),
      where('paymentDate', '>=', Timestamp.fromDate(from)),
      where('paymentDate', '<', Timestamp.fromDate(to)),
      orderBy('paymentDate', 'desc'),
    ),
    (snapshot) => {
      try {
        next(snapshot.docs.map((paymentDoc) => paymentFromData(paymentDoc.id, paymentDoc.data())));
      } catch (cause) {
        fail(cause instanceof Error ? cause : new Error('Payment data is invalid'));
      }
    },
    fail,
  );

const once = <T>(
  subscribe: (next: (items: T) => void, fail: (error: Error) => void) => () => void,
): Promise<T> =>
  new Promise((resolve, reject) => {
    let settled = false;
    let unsubscribe: (() => void) | undefined;
    unsubscribe = subscribe(
      (items) => {
        if (settled) return;
        settled = true;
        unsubscribe?.();
        resolve(items);
      },
      (error) => {
        if (settled) return;
        settled = true;
        unsubscribe?.();
        reject(error);
      },
    );
  });

export const getTripPayments = (tripId: string): Promise<Payment[]> =>
  once((next, fail) => listenTripPayments(tripId, next, fail));

export const getPaymentsBetween = (from: Date, to: Date): Promise<Payment[]> =>
  once((next, fail) => listenPaymentsBetween(from, to, next, fail));
