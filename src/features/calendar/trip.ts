export type TripStatus = 'planned' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled';
export type TripPaymentStatus = 'unpaid' | 'partially_paid' | 'paid';
export interface Trip {
  id: string;
  seriesId?: string;
  occurrenceKey?: string;
  googleCalendarEventId?: string;
  title: string;
  customerId: string;
  /** Optional display fallback for legacy trip documents. */
  customerName?: string;
  description?: string;
  origin?: string;
  destination?: string;
  startAt: Date;
  endAt: Date;
  driverId?: string;
  vehicleId?: string;
  status: TripStatus;
  cancellationReason?: string;
  paymentStatus?: TripPaymentStatus;
  customerPaidAgorot?: number;
  driverPaidAgorot?: number;
  customerPriceAgorot: number;
  driverCostAgorot: number;
  vatRateBasisPoints?: number;
  notes?: string;
  createdAt: Date;
}
