import { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Card, Input, Paragraph, XStack, YStack } from 'tamagui';
import { Button } from '../src/ui/Button';
import { H1, H2 } from '../src/ui/Headings';
import { useSession } from '../src/features/auth/useSession';
import { listenTrips } from '../src/features/calendar/repository';
import type { Trip } from '../src/features/calendar/trip';
import { listenCustomers } from '../src/features/customers/repository';
import type { Customer } from '../src/features/customers/repository';
import {
  createPaymentId,
  createTripPayment,
  listenTripPayments,
  PaymentExceedsBalanceError,
  PaymentIdempotencyConflictError,
  PaymentReversalError,
  reverseTripPayment,
} from '../src/features/payments/repository';
import type { Payment, PaymentDirection, PaymentMethod } from '../src/features/payments/repository';
import { firebaseConfigured } from '../src/lib/firebase';
import { PageHeader } from '../src/ui/PageHeader';
import { parseJerusalemDateTime } from '../src/lib/dateTime';
import {
  formatIlsAgorot as ils,
  tripReceivableAgorot,
  tripVatAgorot,
} from '../src/features/finance/money';
import { FormInput } from '../src/ui/FormInput';
import { DateRangePicker } from '../src/ui/DateRangePicker';
import { useForm, useController } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

const israelMonth = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(date);
  return {
    year: Number(parts.find((part) => part.type === 'year')?.value),
    month: Number(parts.find((part) => part.type === 'month')?.value) - 1,
  };
};

const todayInIsrael = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());

const monthRange = (year: number, month: number) => ({
  start: parseJerusalemDateTime(`${year}-${String(month + 1).padStart(2, '0')}-01`, '00:00'),
  end: parseJerusalemDateTime(
    `${new Date(Date.UTC(year, month + 1, 1)).toISOString().slice(0, 7)}-01`,
    '00:00',
  ),
});

const monthLabel = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 1)).toLocaleDateString('he-IL', {
    timeZone: 'Asia/Jerusalem',
    month: 'long',
    year: 'numeric',
  });

const methodLabels: Record<PaymentMethod, string> = {
  BANK_TRANSFER: 'העברה בנקאית',
  CHECK: 'צ׳ק',
  CASH: 'מזומן',
  OTHER: 'אחר',
};
const paymentMethods: PaymentMethod[] = ['BANK_TRANSFER', 'CHECK', 'CASH', 'OTHER'];
const paymentSchema = z.object({
  direction: z.enum(['RECEIVABLE', 'PAYABLE']),
  amount: z.string().refine((value) => {
    const amount = Number(value);
    return (
      /^\d+(?:\.\d{1,2})?$/.test(value) &&
      Number.isSafeInteger(Math.round(amount * 100)) &&
      amount > 0
    );
  }, 'יש להזין סכום חיובי עד שתי ספרות אחרי הנקודה'),
  method: z.enum(['BANK_TRANSFER', 'CHECK', 'CASH', 'OTHER']),
  paymentDate: z
    .string()
    .refine(
      (value) =>
        /^\d{4}-\d{2}-\d{2}$/.test(value) && Boolean(parseJerusalemDateTime(value, '12:00')),
      'יש להזין תאריך תקין בפורמט YYYY-MM-DD',
    ),
  referenceNumber: z.string(),
  notes: z.string(),
});
type PaymentFormValues = z.infer<typeof paymentSchema>;
const emptyPayment: PaymentFormValues = {
  direction: 'RECEIVABLE',
  amount: '',
  method: 'BANK_TRANSFER',
  paymentDate: '',
  referenceNumber: '',
  notes: '',
};

const customerPaid = (trip: Trip) =>
  typeof trip.customerPaidAgorot === 'number' && Number.isSafeInteger(trip.customerPaidAgorot)
    ? trip.customerPaidAgorot
    : trip.paymentStatus === 'paid'
      ? tripReceivableAgorot(trip)
      : 0;

const driverPaid = (trip: Trip) =>
  typeof trip.driverPaidAgorot === 'number' && Number.isSafeInteger(trip.driverPaidAgorot)
    ? trip.driverPaidAgorot
    : 0;

const outstanding = (total: number, paid: number) => Math.max(0, total - paid);

export default function PaymentsScreen() {
  const router = useRouter();
  const { user, loading } = useSession();
  const [month, setMonth] = useState(() => israelMonth(new Date()));
  const [trips, setTrips] = useState<Trip[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedTrip, setSelectedTrip] = useState<Trip | null>(null);
  const [paymentId, setPaymentId] = useState('');
  const [payments, setPayments] = useState<Payment[]>([]);
  const {
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors: formErrors },
  } = useForm<PaymentFormValues>({
    resolver: zodResolver(paymentSchema),
    defaultValues: emptyPayment,
  });
  const directionField = useController({ control, name: 'direction' }).field;
  const methodField = useController({ control, name: 'method' }).field;
  const paymentDateField = useController({ control, name: 'paymentDate' }).field;
  const direction = directionField.value;
  const method = methodField.value;
  const [overpaymentConfirmation, setOverpaymentConfirmation] = useState(false);
  const [overpaymentRemaining, setOverpaymentRemaining] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [savingTripId, setSavingTripId] = useState<string | null>(null);
  const [reversingPaymentId, setReversingPaymentId] = useState<string | null>(null);
  const [confirmReversalId, setConfirmReversalId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const range = useMemo(() => monthRange(month.year, month.month), [month.year, month.month]);
  useEffect(() => {
    if (!user) return;
    return listenCustomers(setCustomers, (cause) => setError(cause.message));
  }, [user]);
  useEffect(() => {
    setTrips([]);
    if (!user || !range.start || !range.end) return;
    return listenTrips(range.start, range.end, setTrips, (cause) => setError(cause.message));
  }, [range.end, range.start, user]);

  useEffect(() => {
    setPayments([]);
    if (!selectedTrip) {
      return;
    }
    return listenTripPayments(selectedTrip.id, setPayments, (cause) => setError(cause.message));
  }, [selectedTrip?.id]);

  useEffect(() => {
    if (!loading && !user) router.replace('/');
  }, [loading, router, user]);

  const activeTrips = trips.filter((trip) => trip.status !== 'cancelled');
  const customerReceived = activeTrips.reduce((sum, trip) => sum + customerPaid(trip), 0);
  const customerOpen = activeTrips.reduce(
    (sum, trip) => sum + outstanding(tripReceivableAgorot(trip), customerPaid(trip)),
    0,
  );
  const driverPaidTotal = activeTrips.reduce(
    (sum, trip) => sum + (trip.driverId ? driverPaid(trip) : 0),
    0,
  );
  const driverOpen = activeTrips.reduce(
    (sum, trip) => sum + (trip.driverId ? outstanding(trip.driverCostAgorot, driverPaid(trip)) : 0),
    0,
  );

  const shiftMonth = (amountToShift: number) => {
    const shifted = new Date(Date.UTC(month.year, month.month + amountToShift, 1));
    setMonth({ year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() });
  };

  const openPaymentForm = (trip: Trip, paymentDirection: PaymentDirection) => {
    setSelectedTrip(trip);
    setPaymentId(createPaymentId());
    const paid = paymentDirection === 'RECEIVABLE' ? customerPaid(trip) : driverPaid(trip);
    const total =
      paymentDirection === 'RECEIVABLE' ? tripReceivableAgorot(trip) : trip.driverCostAgorot;
    reset({
      direction: paymentDirection,
      amount: (outstanding(total, paid) / 100).toFixed(2),
      method: 'BANK_TRANSFER',
      paymentDate: todayInIsrael(),
      referenceNumber: '',
      notes: '',
    });
    setOverpaymentConfirmation(false);
    setOverpaymentRemaining(null);
    setError('');
  };

  const closePaymentForm = () => {
    if (savingTripId || reversingPaymentId) return;
    setSelectedTrip(null);
    setConfirmReversalId(null);
    setOverpaymentConfirmation(false);
    setOverpaymentRemaining(null);
    setError('');
  };

  const submitReversal = async (paymentIdToReverse: string) => {
    if (!selectedTrip) return;
    setReversingPaymentId(paymentIdToReverse);
    setError('');
    try {
      const result = await reverseTripPayment(paymentIdToReverse);
      setTrips((current) =>
        current.map((trip) =>
          trip.id === selectedTrip.id
            ? {
                ...trip,
                customerPaidAgorot: result.customerPaidAgorot,
                driverPaidAgorot: result.driverPaidAgorot,
                paymentStatus: result.paymentStatus,
              }
            : trip,
        ),
      );
      setSelectedTrip((current) =>
        current?.id === selectedTrip.id
          ? {
              ...current,
              customerPaidAgorot: result.customerPaidAgorot,
              driverPaidAgorot: result.driverPaidAgorot,
              paymentStatus: result.paymentStatus,
            }
          : current,
      );
      setConfirmReversalId(null);
      setNotice('נרשמה תנועת ביטול והיתרה חושבה מחדש');
    } catch (cause) {
      if (cause instanceof PaymentReversalError) setError(cause.message);
      else setError(cause instanceof Error ? cause.message : 'ביטול התשלום נכשל');
    } finally {
      setReversingPaymentId(null);
    }
  };

  const submitPayment = async (values: PaymentFormValues, approvedOverpaymentAgorot = 0) => {
    if (!selectedTrip) return;
    const paymentDateValue = parseJerusalemDateTime(values.paymentDate, '12:00');
    const amountAgorot = Math.round(Number(values.amount) * 100);
    if (!paymentDateValue) return;
    setSavingTripId(selectedTrip.id);
    setError('');
    try {
      const result = await createTripPayment(
        {
          paymentId,
          tripId: selectedTrip.id,
          direction: values.direction,
          amountAgorot,
          method: values.method,
          paymentDate: paymentDateValue,
          referenceNumber: values.referenceNumber,
          notes: values.notes,
        },
        approvedOverpaymentAgorot,
      );
      setTrips((current) =>
        current.map((trip) =>
          trip.id === selectedTrip.id
            ? {
                ...trip,
                customerPaidAgorot: result.customerPaidAgorot,
                driverPaidAgorot: result.driverPaidAgorot,
                paymentStatus: result.paymentStatus,
              }
            : trip,
        ),
      );
      setSelectedTrip(null);
      setOverpaymentConfirmation(false);
      setOverpaymentRemaining(null);
      setNotice('התשלום נשמר והיתרה עודכנה');
    } catch (cause) {
      if (cause instanceof PaymentExceedsBalanceError) {
        setOverpaymentConfirmation(true);
        setOverpaymentRemaining(cause.remainingBalanceAgorot);
        setError(
          `הסכום גבוה מהיתרה ב־${ils(amountAgorot - cause.remainingBalanceAgorot)}. אפשר לשמור לאחר אישור.`,
        );
      } else if (cause instanceof PaymentIdempotencyConflictError) {
        setError('מזהה התשלום כבר שויך לפרטים אחרים. יש לסגור ולפתוח רישום חדש.');
      } else {
        setError(cause instanceof Error ? cause.message : 'שמירת התשלום נכשלה');
      }
    } finally {
      setSavingTripId(null);
    }
  };

  if (!firebaseConfigured || loading || !user) {
    return (
      <YStack flex={1} alignItems="center" justifyContent="center">
        <Paragraph>
          {!firebaseConfigured ? 'יש להגדיר את פרטי Firebase בקובץ ‎.env‎.' : 'טוען…'}
        </Paragraph>
      </YStack>
    );
  }

  return (
    <YStack flex={1} backgroundColor="$gray1">
      <PageHeader title="תשלומים וגבייה" description="רישום תנועות ויתרות מול לקוחות ונהגים" />
      <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center' }}>
        <YStack width="100%" maxWidth={920} gap="$4">
          <Card elevate padding="$4" gap="$3">
            <XStack alignItems="center" justifyContent="space-between">
              <Button onPress={() => shiftMonth(-1)}>חודש קודם</Button>
              <H2>{monthLabel(month.year, month.month)}</H2>
              <Button onPress={() => shiftMonth(1)}>חודש הבא</Button>
            </XStack>
            <XStack flexWrap="wrap" gap="$3">
              <Card padding="$3" flex={1} minWidth={180}>
                <Paragraph color="$gray10">התקבל מלקוחות</Paragraph>
                <H2>{ils(customerReceived)}</H2>
              </Card>
              <Card padding="$3" flex={1} minWidth={180}>
                <Paragraph color="$gray10">יתרה לגבייה</Paragraph>
                <H2>{ils(customerOpen)}</H2>
              </Card>
              <Card padding="$3" flex={1} minWidth={180}>
                <Paragraph color="$gray10">שולם לנהגים</Paragraph>
                <H2>{ils(driverPaidTotal)}</H2>
              </Card>
              <Card padding="$3" flex={1} minWidth={180}>
                <Paragraph color="$gray10">יתרה לתשלום לנהגים</Paragraph>
                <H2>{ils(driverOpen)}</H2>
              </Card>
            </XStack>
            {notice ? <Paragraph color="$blue9">{notice}</Paragraph> : null}
            {error && !selectedTrip ? <Paragraph color="$red10">{error}</Paragraph> : null}
          </Card>
          <Card elevate padding="$4" gap="$3">
            <H2>נסיעות בחודש</H2>
            {activeTrips.length === 0 ? (
              <Paragraph color="$gray10">אין נסיעות להצגה בחודש זה</Paragraph>
            ) : (
              activeTrips.map((trip) => (
                <YStack
                  key={trip.id}
                  gap="$2"
                  padding="$3"
                  borderBottomWidth={1}
                  borderColor="$gray4"
                >
                  <XStack
                    justifyContent="space-between"
                    alignItems="center"
                    flexWrap="wrap"
                    gap="$3"
                  >
                    <YStack flex={1} minWidth={180}>
                      <Paragraph fontWeight="700">{trip.title}</Paragraph>
                      <Paragraph color="$gray10">
                        {customers.find((customer) => customer.id === trip.customerId)?.name ??
                          trip.customerName ??
                          'לקוח לא ידוע'}{' '}
                        · {trip.startAt.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' })}
                      </Paragraph>
                    </YStack>
                    <YStack alignItems="flex-end">
                      <Paragraph>
                        לקוח: {ils(outstanding(tripReceivableAgorot(trip), customerPaid(trip)))}{' '}
                        לתשלום
                      </Paragraph>
                      {trip.driverId ? (
                        <Paragraph>
                          נהג: {ils(outstanding(trip.driverCostAgorot, driverPaid(trip)))} לתשלום
                        </Paragraph>
                      ) : null}
                    </YStack>
                  </XStack>
                  <XStack gap="$2" flexWrap="wrap">
                    <Button size="$2" onPress={() => openPaymentForm(trip, 'RECEIVABLE')}>
                      רישום תקבול
                    </Button>
                    {trip.driverId && trip.driverCostAgorot > 0 ? (
                      <Button size="$2" onPress={() => openPaymentForm(trip, 'PAYABLE')}>
                        רישום תשלום לנהג
                      </Button>
                    ) : null}
                  </XStack>
                </YStack>
              ))
            )}
          </Card>
        </YStack>
      </ScrollView>

      <Modal
        visible={Boolean(selectedTrip)}
        transparent
        animationType="fade"
        onRequestClose={closePaymentForm}
      >
        <YStack
          flex={1}
          backgroundColor="rgba(15,23,42,0.48)"
          alignItems="center"
          justifyContent="center"
          padding="$3"
        >
          <ScrollView
            style={{ width: '100%', maxWidth: 560, maxHeight: '92%' }}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
            keyboardShouldPersistTaps="handled"
          >
            <Card elevate padding="$4" gap="$3" width="100%">
              <XStack justifyContent="space-between" alignItems="center">
                <H2>רישום תשלום</H2>
                <Button chromeless onPress={closePaymentForm}>
                  סגירה
                </Button>
              </XStack>
              {selectedTrip ? (
                <>
                  <Paragraph fontWeight="700">
                    {selectedTrip.title} ·{' '}
                    {customers.find((customer) => customer.id === selectedTrip.customerId)?.name ??
                      selectedTrip.customerName ??
                      'לקוח לא ידוע'}
                  </Paragraph>
                  <Paragraph>
                    חיוב לפני מע״מ: {ils(selectedTrip.customerPriceAgorot)} · מע״מ:{' '}
                    {ils(tripVatAgorot(selectedTrip))} · לתשלום כולל:{' '}
                    {ils(tripReceivableAgorot(selectedTrip))}
                  </Paragraph>
                  <Paragraph>סכום (₪)</Paragraph>
                  <FormInput
                    control={control}
                    name="amount"
                    onValueChange={() => {
                      setOverpaymentConfirmation(false);
                      setOverpaymentRemaining(null);
                    }}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                  />
                  <Paragraph>אמצעי תשלום</Paragraph>
                  <XStack flexWrap="wrap" gap="$2">
                    {paymentMethods.map((value) => (
                      <Button
                        key={value}
                        size="$2"
                        theme={method === value ? 'blue' : 'alt1'}
                        onPress={() => methodField.onChange(value)}
                      >
                        {methodLabels[value]}
                      </Button>
                    ))}
                  </XStack>
                  <DateRangePicker
                    selectionMode="single"
                    date={paymentDateField.value}
                    label="תאריך תשלום"
                    dateError={formErrors.paymentDate?.message}
                    onChange={paymentDateField.onChange}
                    onClear={() => paymentDateField.onChange('')}
                  />
                  <FormInput
                    control={control}
                    name="referenceNumber"
                    placeholder="אסמכתה (לא חובה)"
                  />
                  <FormInput control={control} name="notes" placeholder="הערות (לא חובה)" />
                  {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
                  {overpaymentConfirmation && overpaymentRemaining !== null ? (
                    <Button
                      theme="blue"
                      onPress={handleSubmit((values) =>
                        submitPayment(
                          values,
                          Math.max(
                            0,
                            Math.round(Number(values.amount) * 100) - overpaymentRemaining,
                          ),
                        ),
                      )}
                      disabled={savingTripId === selectedTrip.id}
                    >
                      אישור ושמירת התשלום
                    </Button>
                  ) : (
                    <Button
                      theme="blue"
                      onPress={handleSubmit((values) => submitPayment(values, 0))}
                      disabled={savingTripId === selectedTrip.id}
                    >
                      {savingTripId === selectedTrip.id ? 'שומר…' : 'שמירת תשלום'}
                    </Button>
                  )}
                  <H2>היסטוריית תשלומים</H2>
                  {payments.length === 0 ? (
                    <Paragraph color="$gray10">אין תשלומים רשומים לנסיעה</Paragraph>
                  ) : (
                    payments.map((payment) => (
                      <XStack
                        key={payment.id}
                        justifyContent="space-between"
                        gap="$2"
                        padding="$2"
                        borderBottomWidth={1}
                        borderColor="$gray4"
                      >
                        <YStack flex={1}>
                          <Paragraph>
                            {payment.kind === 'REVERSAL'
                              ? 'ביטול תנועה'
                              : payment.direction === 'RECEIVABLE'
                                ? 'תקבול מלקוח'
                                : 'תשלום לנהג'}{' '}
                            · {methodLabels[payment.method]}
                          </Paragraph>
                          <Paragraph color="$gray10">
                            {payment.paymentDate.toLocaleDateString('he-IL', {
                              timeZone: 'Asia/Jerusalem',
                            })}
                            {payment.referenceNumber ? ` · ${payment.referenceNumber}` : ''}
                          </Paragraph>
                          {payment.kind === 'REVERSAL' ? (
                            <Paragraph color="$gray10">
                              ביטול תנועה {payment.reversalOfPaymentId}
                            </Paragraph>
                          ) : confirmReversalId === payment.id ? (
                            <YStack gap="$2" padding="$2" backgroundColor="#fff4d6">
                              <Paragraph>
                                הפעולה תוסיף רשומת ביטול קבועה ותעדכן את היתרה. לא ניתן למחוק את
                                הרשומה.
                              </Paragraph>
                              <XStack gap="$2">
                                <Button
                                  onPress={() => setConfirmReversalId(null)}
                                  disabled={reversingPaymentId === payment.id}
                                >
                                  חזרה
                                </Button>
                                <Button
                                  theme="red"
                                  onPress={() => submitReversal(payment.id)}
                                  disabled={reversingPaymentId === payment.id}
                                >
                                  {reversingPaymentId === payment.id ? 'מבטל…' : 'אישור ביטול'}
                                </Button>
                              </XStack>
                            </YStack>
                          ) : (
                            <Button
                              size="$2"
                              onPress={() => setConfirmReversalId(payment.id)}
                              disabled={Boolean(reversingPaymentId)}
                            >
                              ביטול תנועה
                            </Button>
                          )}
                        </YStack>
                        <Paragraph fontWeight="700">
                          {payment.kind === 'REVERSAL' ? '−' : ''}
                          {ils(payment.amountAgorot)}
                        </Paragraph>
                      </XStack>
                    ))
                  )}
                </>
              ) : null}
            </Card>
          </ScrollView>
        </YStack>
      </Modal>
    </YStack>
  );
}
