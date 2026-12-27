import type { Trip } from '../calendar/trip';

export const MAX_VAT_RATE_BASIS_POINTS = 10_000;

export const formatIlsAgorot = (amountAgorot: number) =>
  `₪${(amountAgorot / 100).toLocaleString('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const calculateVatAgorot = (amountAgorot: number, rateBasisPoints = 0) => {
  if (!Number.isSafeInteger(amountAgorot) || amountAgorot < 0) {
    throw new Error('Amount must be a non-negative integer in agorot');
  }
  if (
    !Number.isSafeInteger(rateBasisPoints) ||
    rateBasisPoints < 0 ||
    rateBasisPoints > MAX_VAT_RATE_BASIS_POINTS
  ) {
    throw new Error('VAT rate must be between 0 and 100 percent');
  }
  const vat = (BigInt(amountAgorot) * BigInt(rateBasisPoints) + 5_000n) / 10_000n;
  if (vat > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error('VAT amount exceeds the safe integer range');
  return Number(vat);
};

export const tripVatAgorot = (trip: Pick<Trip, 'customerPriceAgorot' | 'vatRateBasisPoints'>) =>
  calculateVatAgorot(trip.customerPriceAgorot, trip.vatRateBasisPoints ?? 0);

export const tripReceivableAgorot = (
  trip: Pick<Trip, 'customerPriceAgorot' | 'vatRateBasisPoints'>,
) => {
  const total = trip.customerPriceAgorot + tripVatAgorot(trip);
  if (!Number.isSafeInteger(total)) throw new Error('Trip total exceeds the safe integer range');
  return total;
};

export const reversePaidAgorot = (paidAgorot: number, reversalAgorot: number) => {
  if (
    !Number.isSafeInteger(paidAgorot) ||
    paidAgorot < 0 ||
    !Number.isSafeInteger(reversalAgorot) ||
    reversalAgorot <= 0
  ) {
    throw new Error('Payment reversal amounts must be valid integer agorot');
  }
  if (reversalAgorot > paidAgorot) throw new Error('Payment reversal exceeds the paid balance');
  return paidAgorot - reversalAgorot;
};
