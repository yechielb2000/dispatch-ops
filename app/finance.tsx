import { useEffect, useMemo, useState } from 'react';
import { ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Input } from '../src/ui/Input';
import { Card, Paragraph, XStack, YStack } from 'tamagui';
import { Button } from '../src/ui/Button';
import { H2 } from '../src/ui/Headings';
import { useSession } from '../src/features/auth/useSession';
import { getTripById, listenTrips } from '../src/features/calendar/repository';
import type { Trip } from '../src/features/calendar/trip';
import { listenCustomers } from '../src/features/customers/repository';
import type { Customer } from '../src/features/customers/repository';
import { listenDrivers } from '../src/features/fleet/repository';
import type { Driver } from '../src/features/fleet/repository';
import { firebaseConfigured } from '../src/lib/firebase';
import { PageHeader } from '../src/ui/PageHeader';
import { parseJerusalemDateTime } from '../src/lib/dateTime';
import {
  formatIlsAgorot as ils,
  tripReceivableAgorot,
  tripVatAgorot,
} from '../src/features/finance/money';
import { listenPaymentsBetween } from '../src/features/payments/repository';
import type { Payment, PaymentMethod } from '../src/features/payments/repository';
import { DateRangePicker } from '../src/ui/DateRangePicker';
import { useTranslation } from 'react-i18next';

type Period = 'week' | 'month' | 'quarter' | 'year' | 'custom';
type LedgerDirection = 'all' | 'RECEIVABLE' | 'PAYABLE';
type BalanceFilter = 'all' | 'open' | 'settled';
type PaymentMethodFilter = 'all' | PaymentMethod;
type CustomerBalance = {
  id: string;
  name: string;
  charges: number;
  received: number;
  balance: number;
  openTrips: number;
};
type DriverBalance = {
  id: string;
  name: string;
  charges: number;
  paid: number;
  balance: number;
  openTrips: number;
};

const israelDateKey = (date: Date) => {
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
const addUtcDays = (date: string, days: number) => {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const makeRange = (startDate: string, endExclusiveDate: string) => {
  const start = parseJerusalemDateTime(startDate, '00:00');
  const end = parseJerusalemDateTime(endExclusiveDate, '00:00');
  return start && end ? { start, end } : null;
};
const balancePaid = (trip: Trip) =>
  typeof trip.customerPaidAgorot === 'number' && Number.isSafeInteger(trip.customerPaidAgorot)
    ? trip.customerPaidAgorot
    : trip.paymentStatus === 'paid'
      ? tripReceivableAgorot(trip)
      : 0;
const driverPaid = (trip: Trip) =>
  typeof trip.driverPaidAgorot === 'number' && Number.isSafeInteger(trip.driverPaidAgorot)
    ? trip.driverPaidAgorot
    : 0;
const openBalance = (amount: number, paid: number) => Math.max(0, amount - paid);

const presetRange = (period: Exclude<Period, 'custom'>, today: string) => {
  const date = new Date(`${today}T00:00:00.000Z`);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  if (period === 'week') {
    const start = addUtcDays(today, -date.getUTCDay());
    return makeRange(start, addUtcDays(start, 7));
  }
  if (period === 'month') {
    const start = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
    const end = new Date(Date.UTC(year, month + 1, 1)).toISOString().slice(0, 10);
    return makeRange(start, end);
  }
  if (period === 'quarter') {
    const quarterStartMonth = Math.floor(month / 3) * 3;
    const start = new Date(Date.UTC(year, quarterStartMonth, 1)).toISOString().slice(0, 10);
    const end = new Date(Date.UTC(year, quarterStartMonth + 3, 1)).toISOString().slice(0, 10);
    return makeRange(start, end);
  }
  const start = `${year}-01-01`;
  return makeRange(start, `${year + 1}-01-01`);
};

const aggregateReceivables = (trips: Trip[]): CustomerBalance[] => {
  const groups = new Map<string, CustomerBalance>();
  for (const trip of trips) {
    if (trip.status === 'cancelled') continue;
    const current = groups.get(trip.customerId) ?? {
      id: trip.customerId,
      name: trip.customerName ?? 'לקוח לא ידוע',
      charges: 0,
      received: 0,
      balance: 0,
      openTrips: 0,
    };
    const paid = balancePaid(trip);
    const charge = tripReceivableAgorot(trip);
    const balance = openBalance(charge, paid);
    current.charges += charge;
    current.received += paid;
    current.balance += balance;
    if (balance > 0) current.openTrips += 1;
    groups.set(trip.customerId, current);
  }
  return [...groups.values()]
    .filter((item) => item.balance > 0)
    .sort((a, b) => b.balance - a.balance);
};

const aggregatePayables = (trips: Trip[], drivers: Driver[]): DriverBalance[] => {
  const driverNames = new Map(drivers.map((driver) => [driver.id, driver.fullName]));
  const groups = new Map<string, DriverBalance>();
  for (const trip of trips) {
    if (trip.status === 'cancelled' || !trip.driverId || trip.driverCostAgorot <= 0) continue;
    const current = groups.get(trip.driverId) ?? {
      id: trip.driverId,
      name: driverNames.get(trip.driverId) ?? 'נהג לא ידוע',
      charges: 0,
      paid: 0,
      balance: 0,
      openTrips: 0,
    };
    const paid = driverPaid(trip);
    const balance = openBalance(trip.driverCostAgorot, paid);
    current.charges += trip.driverCostAgorot;
    current.paid += paid;
    current.balance += balance;
    if (balance > 0) current.openTrips += 1;
    groups.set(trip.driverId, current);
  }
  return [...groups.values()]
    .filter((item) => item.balance > 0)
    .sort((a, b) => b.balance - a.balance);
};

export default function FinanceScreen() {
  const { t, i18n } = useTranslation();
  const periodLabels: Record<Period, string> = {
    week: t('financeUi.periods.week'),
    month: t('financeUi.periods.month'),
    quarter: t('financeUi.periods.quarter'),
    year: t('financeUi.periods.year'),
    custom: t('financeUi.periods.custom'),
  };
  const paymentMethodLabels: Record<PaymentMethod, string> = {
    BANK_TRANSFER: t('paymentUi.bank'),
    CHECK: t('paymentUi.check'),
    CASH: t('paymentUi.cash'),
    OTHER: t('paymentUi.other'),
  };
  const locale = i18n.language === 'en' ? 'en-US' : 'he-IL';
  const router = useRouter();
  const { user, loading } = useSession();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [paymentTrips, setPaymentTrips] = useState<Record<string, Trip>>({});
  const [period, setPeriod] = useState<Period>('month');
  const [customStart, setCustomStart] = useState(() => {
    const today = israelDateKey(new Date());
    return `${today.slice(0, 7)}-01`;
  });
  const [customEnd, setCustomEnd] = useState(israelDateKey(new Date()));
  const [appliedCustomRange, setAppliedCustomRange] = useState<{
    start: string;
    end: string;
  } | null>(null);
  const [tab, setTab] = useState<'summary' | 'ledger' | 'receivables' | 'payables'>('summary');
  const [direction, setDirection] = useState<LedgerDirection>('all');
  const [balanceFilter, setBalanceFilter] = useState<BalanceFilter>('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<PaymentMethodFilter>('all');
  const [customerFilter, setCustomerFilter] = useState('');
  const [dataLoading, setDataLoading] = useState(true);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [error, setError] = useState('');

  const range = useMemo(() => {
    if (period === 'custom') {
      return appliedCustomRange
        ? makeRange(appliedCustomRange.start, addUtcDays(appliedCustomRange.end, 1))
        : null;
    }
    return presetRange(period, israelDateKey(new Date()));
  }, [appliedCustomRange, period]);

  useEffect(() => {
    if (!user) return;
    const stopCustomers = listenCustomers(setCustomers, (cause) => setError(cause.message));
    const stopDrivers = listenDrivers(setDrivers, (cause) => setError(cause.message));
    return () => {
      stopCustomers();
      stopDrivers();
    };
  }, [user]);

  useEffect(() => {
    if (!user || !range) {
      setTrips([]);
      setDataLoading(false);
      return;
    }
    setDataLoading(true);
    return listenTrips(
      range.start,
      range.end,
      (items) => {
        setTrips(items);
        setDataLoading(false);
      },
      (cause) => {
        setError(cause.message);
        setDataLoading(false);
      },
    );
  }, [range, user]);

  useEffect(() => {
    setPayments([]);
    if (!user || !range || tab !== 'ledger') {
      setPaymentsLoading(false);
      return;
    }
    setPaymentsLoading(true);
    return listenPaymentsBetween(
      range.start,
      range.end,
      (items) => {
        setPayments(items);
        setPaymentsLoading(false);
      },
      (cause) => {
        setError(cause.message);
        setPaymentsLoading(false);
      },
    );
  }, [range, tab, user]);

  useEffect(() => {
    let active = true;
    const tripIds = [...new Set(payments.map((payment) => payment.tripId))].filter(
      (tripId) => !paymentTrips[tripId],
    );
    if (!tripIds.length) return;
    Promise.all(tripIds.map(async (tripId) => [tripId, await getTripById(tripId)] as const))
      .then((entries) => {
        if (active) setPaymentTrips((current) => ({ ...current, ...Object.fromEntries(entries) }));
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : t('financeUi.loadFailed'));
      });
    return () => {
      active = false;
    };
  }, [paymentTrips, payments]);

  useEffect(() => {
    if (!loading && !user) router.replace('/');
  }, [loading, router, user]);

  const activeTrips = trips.filter((trip) => trip.status !== 'cancelled');
  const revenue = activeTrips.reduce((sum, trip) => sum + trip.customerPriceAgorot, 0);
  const vatRevenue = activeTrips.reduce((sum, trip) => sum + tripVatAgorot(trip), 0);
  const revenueAfterVat = revenue + vatRevenue;
  const expenses = activeTrips.reduce(
    (sum, trip) => sum + (trip.driverId ? trip.driverCostAgorot : 0),
    0,
  );
  const receivableBalance = activeTrips.reduce(
    (sum, trip) => sum + openBalance(tripReceivableAgorot(trip), balancePaid(trip)),
    0,
  );
  const payableBalance = activeTrips.reduce(
    (sum, trip) => sum + (trip.driverId ? openBalance(trip.driverCostAgorot, driverPaid(trip)) : 0),
    0,
  );
  const receivables = useMemo(() => aggregateReceivables(trips), [trips]);
  const payables = useMemo(() => aggregatePayables(trips, drivers), [drivers, trips]);
  const customerNames = useMemo(
    () => new Map(customers.map((customer) => [customer.id, customer.name])),
    [customers],
  );
  const driverNames = useMemo(
    () => new Map(drivers.map((driver) => [driver.id, driver.fullName])),
    [drivers],
  );

  const filteredTrips = activeTrips.filter((trip) => {
    const name = customerFilter.trim().toLocaleLowerCase('he-IL');
    const matchesName =
      !name ||
      (
        customers.find((customer) => customer.id === trip.customerId)?.name ??
        trip.customerName ??
        ''
      )
        .toLocaleLowerCase('he-IL')
        .includes(name) ||
      (trip.driverId
        ? (driverNames.get(trip.driverId) ?? '').toLocaleLowerCase('he-IL').includes(name)
        : false);
    const customerOpen = openBalance(tripReceivableAgorot(trip), balancePaid(trip)) > 0;
    const driverOpen = trip.driverId
      ? openBalance(trip.driverCostAgorot, driverPaid(trip)) > 0
      : false;
    const matchesDirection =
      direction === 'all' ||
      (direction === 'RECEIVABLE'
        ? tripReceivableAgorot(trip) > 0
        : Boolean(trip.driverId && trip.driverCostAgorot > 0));
    const matchesBalance =
      balanceFilter === 'all' ||
      (balanceFilter === 'open'
        ? direction === 'RECEIVABLE'
          ? customerOpen
          : direction === 'PAYABLE'
            ? driverOpen
            : customerOpen || driverOpen
        : direction === 'RECEIVABLE'
          ? !customerOpen
          : direction === 'PAYABLE'
            ? !driverOpen
            : !customerOpen && !driverOpen);
    return matchesName && matchesDirection && matchesBalance;
  });
  const filteredPayments = payments.filter((payment) => {
    const trip = paymentTrips[payment.tripId];
    const party =
      payment.direction === 'RECEIVABLE'
        ? (trip?.customerName ?? '')
        : trip?.driverId
          ? (driverNames.get(trip.driverId) ?? '')
          : '';
    const queryText = customerFilter.trim().toLocaleLowerCase('he-IL');
    const matchesText =
      !queryText ||
      party.toLocaleLowerCase('he-IL').includes(queryText) ||
      (trip?.title ?? '').toLocaleLowerCase('he-IL').includes(queryText);
    const customerOpen = trip
      ? openBalance(tripReceivableAgorot(trip), balancePaid(trip)) > 0
      : false;
    const driverOpen = trip?.driverId
      ? openBalance(trip.driverCostAgorot, driverPaid(trip)) > 0
      : false;
    const matchesDirection = direction === 'all' || payment.direction === direction;
    const matchesStatus =
      balanceFilter === 'all' ||
      (balanceFilter === 'open'
        ? payment.direction === 'RECEIVABLE'
          ? customerOpen
          : driverOpen
        : payment.direction === 'RECEIVABLE'
          ? !customerOpen
          : !driverOpen);
    return (
      matchesText &&
      matchesDirection &&
      matchesStatus &&
      (paymentMethodFilter === 'all' || payment.method === paymentMethodFilter)
    );
  });

  const applyCustomRange = () => {
    const start = parseJerusalemDateTime(customStart, '00:00');
    const end = parseJerusalemDateTime(customEnd, '00:00');
    if (!start || !end || end < start) {
      setError(t('financeUi.invalidRange'));
      return;
    }
    setError('');
    setAppliedCustomRange({ start: customStart, end: customEnd });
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
      <PageHeader title="כספים" description="תמונת מצב של הכנסות, הוצאות ויתרות פתוחות" />
      <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center' }}>
        <YStack width="100%" maxWidth={1040} gap="$4">
          <Card elevate padding="$4" gap="$3">
            <H2>{t('financeUi.choosePeriod')}</H2>
            <XStack flexWrap="wrap" gap="$2">
              {(['week', 'month', 'quarter', 'year', 'custom'] as Period[]).map((value) => (
                <Button
                  key={value}
                  size="$2"
                  theme={period === value ? 'blue' : 'alt1'}
                  onPress={() => {
                    setPeriod(value);
                    setError('');
                  }}
                >
                  {periodLabels[value]}
                </Button>
              ))}
            </XStack>
            {period === 'custom' ? (
              <XStack gap="$2" alignItems="flex-end" flexWrap="wrap">
                <DateRangePicker
                  startDate={customStart}
                  endDate={customEnd}
                  onChange={(start, end) => {
                    setCustomStart(start);
                    setCustomEnd(end);
                  }}
                />
                <Button theme="blue" onPress={applyCustomRange}>
                  {t('financeUi.showPeriod')}
                </Button>
              </XStack>
            ) : null}
            <Paragraph color="$gray10">{t('financeUi.vatNote')}</Paragraph>
            {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
          </Card>

          <XStack flexWrap="wrap" gap="$2">
            {(
              [
                ['summary', t('financeUi.tabs.summary')],
                ['ledger', t('financeUi.tabs.ledger')],
                ['receivables', t('financeUi.tabs.receivables')],
                ['payables', t('financeUi.tabs.payables')],
              ] as Array<[typeof tab, string]>
            ).map(([value, label]) => (
              <Button
                key={value}
                theme={tab === value ? 'blue' : 'alt1'}
                onPress={() => setTab(value)}
              >
                {label}
              </Button>
            ))}
          </XStack>

          {tab === 'summary' ? (
            <Card elevate padding="$4" gap="$3">
              <H2>{t('financeUi.summary')}</H2>
              {dataLoading ? <Paragraph>{t('financeUi.loading')}</Paragraph> : null}
              <XStack flexWrap="wrap" gap="$3">
                <Card padding="$3" flex={1} minWidth={190}>
                  <Paragraph color="$gray10">{t('financeUi.revenueBeforeVat')}</Paragraph>
                  <H2>{ils(revenue)}</H2>
                </Card>
                <Card padding="$3" flex={1} minWidth={190}>
                  <Paragraph color="$gray10">{t('financeUi.revenueVat')}</Paragraph>
                  <H2>{ils(vatRevenue)}</H2>
                </Card>
                <Card padding="$3" flex={1} minWidth={190}>
                  <Paragraph color="$gray10">{t('financeUi.revenueWithVat')}</Paragraph>
                  <H2>{ils(revenueAfterVat)}</H2>
                </Card>
                <Card padding="$3" flex={1} minWidth={190}>
                  <Paragraph color="$gray10">{t('financeUi.driverExpenses')}</Paragraph>
                  <H2>{ils(expenses)}</H2>
                </Card>
                <Card padding="$3" flex={1} minWidth={190}>
                  <Paragraph color="$gray10">{t('financeUi.grossProfit')}</Paragraph>
                  <H2>{ils(revenue - expenses)}</H2>
                </Card>
                <Card padding="$3" flex={1} minWidth={190}>
                  <Paragraph color="$gray10">{t('financeUi.openDebts')}</Paragraph>
                  <H2>{ils(receivableBalance + payableBalance)}</H2>
                </Card>
              </XStack>
              <XStack flexWrap="wrap" gap="$3">
                <Paragraph>
                  {t('financeUi.receivableBalance', { amount: ils(receivableBalance) })}
                </Paragraph>
                <Paragraph>
                  {t('financeUi.payableBalance', { amount: ils(payableBalance) })}
                </Paragraph>
                <Paragraph>{t('financeUi.tripCount', { count: activeTrips.length })}</Paragraph>
              </XStack>
            </Card>
          ) : null}

          {tab === 'ledger' ? (
            <Card elevate padding="$4" gap="$3">
              <H2>{t('financeUi.paymentsByDate')}</H2>
              <XStack flexWrap="wrap" gap="$2">
                {(['all', 'BANK_TRANSFER', 'CHECK', 'CASH', 'OTHER'] as PaymentMethodFilter[]).map(
                  (value) => (
                    <Button
                      key={value}
                      size="$2"
                      theme={paymentMethodFilter === value ? 'blue' : 'alt1'}
                      onPress={() => setPaymentMethodFilter(value)}
                    >
                      {value === 'all' ? t('financeUi.allMethods') : paymentMethodLabels[value]}
                    </Button>
                  ),
                )}
              </XStack>
              {paymentsLoading ? <Paragraph>{t('financeUi.loadingPayments')}</Paragraph> : null}
              {filteredPayments.length === 0 ? (
                <Paragraph color="$gray10">{t('financeUi.noPayments')}</Paragraph>
              ) : (
                filteredPayments.map((payment) => {
                  const trip = paymentTrips[payment.tripId];
                  const party =
                    payment.direction === 'RECEIVABLE'
                      ? (trip?.customerName ?? t('financeUi.customer'))
                      : trip?.driverId
                        ? (driverNames.get(trip.driverId) ?? t('financeUi.driver'))
                        : t('financeUi.driver');
                  return (
                    <XStack
                      key={payment.id}
                      justifyContent="space-between"
                      alignItems="center"
                      flexWrap="wrap"
                      gap="$2"
                      padding="$3"
                      borderBottomWidth={1}
                      borderColor="$gray4"
                    >
                      <YStack flex={1} minWidth={180}>
                        <Paragraph fontWeight="700">
                          {party} · {trip?.title ?? t('financeUi.trip', { id: payment.tripId })}
                        </Paragraph>
                        <Paragraph color="$gray10">
                          {payment.paymentDate.toLocaleDateString(locale, {
                            timeZone: 'Asia/Jerusalem',
                          })}{' '}
                          ·{' '}
                          {payment.kind === 'REVERSAL'
                            ? t('financeUi.reversal')
                            : payment.direction === 'RECEIVABLE'
                              ? t('financeUi.receipt')
                              : t('financeUi.driverPayment')}{' '}
                          · {paymentMethodLabels[payment.method]}
                        </Paragraph>
                      </YStack>
                      <H2>
                        {payment.kind === 'REVERSAL' ? '−' : ''}
                        {ils(payment.amountAgorot)}
                      </H2>
                    </XStack>
                  );
                })
              )}
              <H2>{t('financeUi.ledger')}</H2>
              <XStack flexWrap="wrap" gap="$2">
                <Input
                  flex={1}
                  minWidth={200}
                  value={customerFilter}
                  onChangeText={setCustomerFilter}
                  placeholder={t('financeUi.search')}
                />
                {(['all', 'RECEIVABLE', 'PAYABLE'] as LedgerDirection[]).map((value) => (
                  <Button
                    key={value}
                    size="$2"
                    theme={direction === value ? 'blue' : 'alt1'}
                    onPress={() => setDirection(value)}
                  >
                    {value === 'all'
                      ? t('financeUi.allTransactions')
                      : value === 'RECEIVABLE'
                        ? t('financeUi.income')
                        : t('financeUi.expenses')}
                  </Button>
                ))}
                {(['all', 'open', 'settled'] as BalanceFilter[]).map((value) => (
                  <Button
                    key={value}
                    size="$2"
                    theme={balanceFilter === value ? 'blue' : 'alt1'}
                    onPress={() => setBalanceFilter(value)}
                  >
                    {value === 'all'
                      ? t('financeUi.allStates')
                      : value === 'open'
                        ? t('financeUi.openBalance')
                        : t('financeUi.settled')}
                  </Button>
                ))}
              </XStack>
              {dataLoading ? <Paragraph>{t('financeUi.loading')}</Paragraph> : null}
              {filteredTrips.length === 0 ? (
                <Paragraph color="$gray10">{t('financeUi.noTransactions')}</Paragraph>
              ) : (
                filteredTrips.map((trip) => {
                  const customerOutstanding = openBalance(
                    tripReceivableAgorot(trip),
                    balancePaid(trip),
                  );
                  const driverOutstanding = trip.driverId
                    ? openBalance(trip.driverCostAgorot, driverPaid(trip))
                    : 0;
                  return (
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
                        gap="$2"
                      >
                        <YStack flex={1} minWidth={180}>
                          <Paragraph fontWeight="700">{trip.title}</Paragraph>
                          <Paragraph color="$gray10">
                            {trip.startAt.toLocaleDateString(locale, {
                              timeZone: 'Asia/Jerusalem',
                            })}{' '}
                            ·{' '}
                            {customerNames.get(trip.customerId) ??
                              trip.customerName ??
                              t('financeUi.unknownCustomer')}
                          </Paragraph>
                        </YStack>
                        <Paragraph>
                          {t('financeUi.customerCharge', {
                            income: ils(trip.customerPriceAgorot),
                            vat: ils(tripVatAgorot(trip)),
                            total: ils(tripReceivableAgorot(trip)),
                            paid: ils(balancePaid(trip)),
                            balance: ils(customerOutstanding),
                          })}
                        </Paragraph>
                      </XStack>
                      {trip.driverId ? (
                        <Paragraph>
                          {t('financeUi.driverCharge', {
                            driver: driverNames.get(trip.driverId) ?? t('financeUi.unknown'),
                            cost: ils(trip.driverCostAgorot),
                            paid: ils(driverPaid(trip)),
                            balance: ils(driverOutstanding),
                          })}
                        </Paragraph>
                      ) : null}
                    </YStack>
                  );
                })
              )}
            </Card>
          ) : null}

          {tab === 'receivables' ? (
            <Card elevate padding="$4" gap="$3">
              <H2>{t('financeUi.openCustomerBalances')}</H2>
              {receivables.length === 0 ? (
                <Paragraph color="$gray10">{t('financeUi.noCustomerBalances')}</Paragraph>
              ) : (
                receivables.map((item) => (
                  <XStack
                    key={item.id}
                    justifyContent="space-between"
                    alignItems="center"
                    flexWrap="wrap"
                    gap="$2"
                    padding="$3"
                    borderBottomWidth={1}
                    borderColor="$gray4"
                  >
                    <YStack flex={1}>
                      <Paragraph fontWeight="700">
                        {customerNames.get(item.id) ?? item.name}
                      </Paragraph>
                      <Paragraph color="$gray10">
                        {t('financeUi.customerSummary', {
                          trips: item.openTrips,
                          charges: ils(item.charges),
                          paid: ils(item.received),
                          balance: ils(item.balance),
                        })}
                      </Paragraph>
                    </YStack>
                    <H2>{ils(item.balance)}</H2>
                  </XStack>
                ))
              )}
            </Card>
          ) : null}

          {tab === 'payables' ? (
            <Card elevate padding="$4" gap="$3">
              <H2>{t('financeUi.openDriverBalances')}</H2>
              {payables.length === 0 ? (
                <Paragraph color="$gray10">{t('financeUi.noDriverBalances')}</Paragraph>
              ) : (
                payables.map((item) => (
                  <XStack
                    key={item.id}
                    justifyContent="space-between"
                    alignItems="center"
                    flexWrap="wrap"
                    gap="$2"
                    padding="$3"
                    borderBottomWidth={1}
                    borderColor="$gray4"
                  >
                    <YStack flex={1}>
                      <Paragraph fontWeight="700">{item.name}</Paragraph>
                      <Paragraph color="$gray10">
                        {t('financeUi.driverSummary', {
                          trips: item.openTrips,
                          charges: ils(item.charges),
                          paid: ils(item.paid),
                          balance: ils(item.balance),
                        })}
                      </Paragraph>
                    </YStack>
                    <H2>{ils(item.balance)}</H2>
                  </XStack>
                ))
              )}
            </Card>
          ) : null}
        </YStack>
      </ScrollView>
    </YStack>
  );
}
