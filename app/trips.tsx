import { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Input } from '../src/ui/Input';
import { Card, Paragraph, XStack, YStack } from 'tamagui';
import { Button } from '../src/ui/Button';
import { H1, H2 } from '../src/ui/Headings';
import { useSession } from '../src/features/auth/useSession';
import {
  createTrip,
  deleteTrip,
  getAllTrips,
  listenAllTrips,
  listenTripActivity,
  NewTrip,
  TripConflictError,
} from '../src/features/calendar/repository';
import type { Trip, TripStatus } from '../src/features/calendar/trip';
import type { TripActivity } from '../src/features/calendar/repository';
import {
  findTripAssignmentConflicts,
  TripAssignmentConflict,
} from '../src/features/calendar/conflicts';
import { listenCustomers } from '../src/features/customers/repository';
import type { Customer } from '../src/features/customers/repository';
import { listenDrivers, listenVehicles } from '../src/features/fleet/repository';
import type { Driver, Vehicle } from '../src/features/fleet/repository';
import { firebaseConfigured } from '../src/lib/firebase';
import { parseJerusalemDateTime } from '../src/lib/dateTime';
import { PageHeader } from '../src/ui/PageHeader';
import { DateRangePicker } from '../src/ui/DateRangePicker';
import { formatIlsAgorot as ils } from '../src/features/finance/money';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';

type StatusFilter = TripStatus | 'all';
const israelDateKey = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(date);
const dateLabel = (key: string, locale: string) =>
  new Date(`${key}T12:00:00.000Z`).toLocaleDateString(locale, {
    timeZone: 'Asia/Jerusalem',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
const addDays = (date: string, days: number) => {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const duplicateSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'tripUi.invalidDate')
    .refine((value) => {
      const parsed = new Date(`${value}T00:00:00.000Z`);
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    }, 'tripUi.invalidDate'),
});
type DuplicateValues = z.infer<typeof duplicateSchema>;

export default function TripsScreen() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en-US' : 'he-IL';
  const statusLabels: Record<TripStatus, string> = {
    planned: t('tripUi.statuses.planned'),
    confirmed: t('tripUi.statuses.confirmed'),
    in_progress: t('tripUi.statuses.in_progress'),
    completed: t('tripUi.statuses.completed'),
    cancelled: t('tripUi.statuses.cancelled'),
  };
  const actionLabels: Record<TripActivity['action'], string> = {
    created: t('tripUi.actions.created'),
    updated: t('tripUi.actions.updated'),
    status_changed: t('tripUi.actions.status_changed'),
  };
  const fieldLabels: Record<string, string> = {
    title: t('tripUi.fields.title'),
    customerId: t('tripUi.fields.customerId'),
    customerName: t('tripUi.fields.customerName'),
    description: t('tripUi.fields.description'),
    origin: t('tripUi.fields.origin'),
    destination: t('tripUi.fields.destination'),
    startAt: t('tripUi.fields.startAt'),
    endAt: t('tripUi.fields.endAt'),
    driverId: t('tripUi.fields.driverId'),
    vehicleId: t('tripUi.fields.vehicleId'),
    customerPriceAgorot: t('tripUi.fields.customerPriceAgorot'),
    driverCostAgorot: t('tripUi.fields.driverCostAgorot'),
    vatRateBasisPoints: t('tripUi.fields.vatRateBasisPoints'),
    notes: t('tripUi.fields.notes'),
    status: t('tripUi.fields.status'),
  };
  const router = useRouter();
  const params = useLocalSearchParams<{ tripId?: string }>();
  const { user, loading } = useSession();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [query, setQuery] = useState('');
  const [customerFilter, setCustomerFilter] = useState('');
  const [driverFilter, setDriverFilter] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [startDateFilter, setStartDateFilter] = useState('');
  const [endDateFilter, setEndDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [seriesFilter, setSeriesFilter] = useState<'all' | 'manual' | 'recurring'>('all');
  const [selectedTrip, setSelectedTrip] = useState<Trip | null>(null);
  const [activity, setActivity] = useState<TripActivity[]>([]);
  const [duplicateTarget, setDuplicateTarget] = useState<Trip | null>(null);
  const duplicateForm = useForm<DuplicateValues>({
    resolver: zodResolver(duplicateSchema),
    defaultValues: { date: '' },
  });
  const {
    handleSubmit: handleDuplicateSubmit,
    reset: resetDuplicateForm,
    setValue: setDuplicateValue,
    watch: watchDuplicate,
    formState: { errors: duplicateErrors },
  } = duplicateForm;
  const duplicateDate = watchDuplicate('date');
  const setDuplicateDate = (value: string) =>
    setDuplicateValue('date', value, { shouldDirty: true });
  const [conflicts, setConflicts] = useState<TripAssignmentConflict[]>([]);
  const [conflictNotice, setConflictNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!user) return;
    const stopTrips = listenAllTrips(
      (items) => {
        setTrips(items);
        setLoadingTrips(false);
      },
      (cause) => {
        setError(cause.message);
        setLoadingTrips(false);
      },
    );
    const stopCustomers = listenCustomers(setCustomers, (cause) => setError(cause.message));
    const stopDrivers = listenDrivers(setDrivers, (cause) => setError(cause.message));
    const stopVehicles = listenVehicles(setVehicles, (cause) => setError(cause.message));
    return () => {
      stopTrips();
      stopCustomers();
      stopDrivers();
      stopVehicles();
    };
  }, [user]);

  useEffect(() => {
    if (!selectedTrip) {
      setActivity([]);
      return;
    }
    return listenTripActivity(selectedTrip.id, setActivity, (cause) => setError(cause.message));
  }, [selectedTrip?.id]);

  useEffect(() => {
    if (!params.tripId) return;
    const match = trips.find((trip) => trip.id === params.tripId);
    if (match) setSelectedTrip(match);
  }, [params.tripId, trips]);

  useEffect(() => {
    if (!loading && !user) router.replace('/');
  }, [loading, router, user]);

  const visibleTrips = useMemo(() => {
    const search = query.trim().toLocaleLowerCase('he-IL');
    const customerSearch = customerFilter.trim().toLocaleLowerCase('he-IL');
    const driverSearch = driverFilter.trim().toLocaleLowerCase('he-IL');
    const vehicleSearch = vehicleFilter.trim().toLocaleLowerCase('he-IL');
    return trips.filter((trip) => {
      const customer = customers.find((item) => item.id === trip.customerId);
      const driver = drivers.find((item) => item.id === trip.driverId);
      const vehicle = vehicles.find((item) => item.id === trip.vehicleId);
      const customerName = customer?.name ?? trip.customerName ?? '';
      const driverName = driver?.fullName ?? '';
      const vehicleName = vehicle ? `${vehicle.name} ${vehicle.registrationNumber}` : '';
      const searchable =
        `${trip.title} ${customerName} ${trip.origin ?? ''} ${trip.destination ?? ''}`.toLocaleLowerCase(
          'he-IL',
        );
      const date = israelDateKey(trip.startAt);
      return (
        (!search || searchable.includes(search)) &&
        (!customerSearch || customerName.toLocaleLowerCase('he-IL').includes(customerSearch)) &&
        (!driverSearch || driverName.toLocaleLowerCase('he-IL').includes(driverSearch)) &&
        (!vehicleSearch || vehicleName.toLocaleLowerCase('he-IL').includes(vehicleSearch)) &&
        (!startDateFilter || date >= startDateFilter) &&
        (!endDateFilter || date <= endDateFilter) &&
        (statusFilter === 'all' || trip.status === statusFilter) &&
        (seriesFilter === 'all' ||
          (seriesFilter === 'recurring' ? Boolean(trip.seriesId) : !trip.seriesId))
      );
    });
  }, [
    customers,
    driverFilter,
    drivers,
    endDateFilter,
    query,
    seriesFilter,
    startDateFilter,
    statusFilter,
    trips,
    vehicleFilter,
    vehicles,
    customerFilter,
  ]);

  const beginDuplicate = (trip: Trip) => {
    setDuplicateTarget(trip);
    resetDuplicateForm({ date: addDays(israelDateKey(trip.startAt), 1) });
    setConflicts([]);
    setConflictNotice('');
    setError('');
  };

  const persistDuplicate = async (values: DuplicateValues, allowConflicts = false) => {
    if (!duplicateTarget) return;
    const startTime = duplicateTarget.startAt.toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Jerusalem',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const startAt = parseJerusalemDateTime(values.date, startTime);
    if (!startAt) {
      setError(t('tripUi.invalidDate'));
      return;
    }
    const tripData: NewTrip = {
      title: duplicateTarget.title,
      customerId: duplicateTarget.customerId,
      ...(duplicateTarget.description ? { description: duplicateTarget.description } : {}),
      ...(duplicateTarget.origin ? { origin: duplicateTarget.origin } : {}),
      ...(duplicateTarget.destination ? { destination: duplicateTarget.destination } : {}),
      startAt,
      endAt: new Date(
        startAt.getTime() + duplicateTarget.endAt.getTime() - duplicateTarget.startAt.getTime(),
      ),
      ...(duplicateTarget.driverId ? { driverId: duplicateTarget.driverId } : {}),
      ...(duplicateTarget.vehicleId ? { vehicleId: duplicateTarget.vehicleId } : {}),
      customerPriceAgorot: duplicateTarget.customerPriceAgorot,
      driverCostAgorot: duplicateTarget.driverCostAgorot,
      ...(duplicateTarget.vatRateBasisPoints === undefined
        ? {}
        : { vatRateBasisPoints: duplicateTarget.vatRateBasisPoints }),
      ...(duplicateTarget.notes ? { notes: duplicateTarget.notes } : {}),
    };
    setSaving(true);
    setError('');
    try {
      const knownTrips = await getAllTrips();
      const found = findTripAssignmentConflicts(knownTrips, tripData);
      setConflicts(found);
      if (found.length > 0 && !allowConflicts) {
        setConflictNotice(t('tripUi.conflictWarning'));
        return;
      }
      await createTrip(tripData, { knownTrips, allowConflicts });
      setDuplicateTarget(null);
      setConflicts([]);
      setNotice(t('tripUi.duplicated'));
    } catch (cause) {
      if (cause instanceof TripConflictError) {
        setConflicts(findTripAssignmentConflicts(trips, tripData));
        setConflictNotice(t('tripUi.concurrentConflict'));
      } else {
        setError(cause instanceof Error ? cause.message : t('tripUi.duplicateFailed'));
      }
    } finally {
      setSaving(false);
    }
  };
  const saveDuplicate = (allowConflicts = false) =>
    handleDuplicateSubmit(
      (values) => persistDuplicate(values, allowConflicts),
      () => setError(''),
    )();

  const removeTrip = async (trip: Trip) => {
    setSaving(true);
    setError('');
    try {
      await deleteTrip(trip.id, trips);
      setSelectedTrip(null);
      setNotice(t('tripUi.deleted'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('tripUi.deleteFailed'));
    } finally {
      setSaving(false);
    }
  };

  const activityText = (item: TripActivity) => {
    if (item.action === 'status_changed' && item.fromStatus && item.toStatus) {
      return `${statusLabels[item.fromStatus]} ← ${statusLabels[item.toStatus]}`;
    }
    if (item.changedFields.includes('trip')) return actionLabels[item.action];
    return `${actionLabels[item.action]}: ${item.changedFields.map((field) => fieldLabels[field] ?? field).join(', ')}`;
  };

  if (!firebaseConfigured || loading || !user) {
    return (
      <YStack flex={1} alignItems="center" justifyContent="center">
        <Paragraph>
          {!firebaseConfigured ? t('tripUi.firebaseMissing') : t('tripUi.loading')}
        </Paragraph>
      </YStack>
    );
  }

  return (
    <YStack flex={1} backgroundColor="$gray1">
      <PageHeader title={t('tripUi.pageTitle')} description={t('tripUi.pageDescription')} />
      <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center' }}>
        <YStack width="100%" maxWidth={1040} gap="$4">
          {notice ? <Paragraph color="$blue9">{notice}</Paragraph> : null}
          {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
          <Card elevate padding="$4" gap="$3">
            <H2>{t('tripUi.searchAndFilter')}</H2>
            <Input
              value={query}
              onChangeText={setQuery}
              placeholder={t('tripUi.searchPlaceholder')}
            />
            <XStack flexWrap="wrap" gap="$2">
              <Input
                flex={1}
                minWidth={160}
                value={customerFilter}
                onChangeText={setCustomerFilter}
                placeholder={t('tripUi.customerPlaceholder')}
              />
              <Input
                flex={1}
                minWidth={160}
                value={driverFilter}
                onChangeText={setDriverFilter}
                placeholder={t('tripUi.driverPlaceholder')}
              />
              <Input
                flex={1}
                minWidth={160}
                value={vehicleFilter}
                onChangeText={setVehicleFilter}
                placeholder={t('tripUi.vehiclePlaceholder')}
              />
            </XStack>
            <XStack flexWrap="wrap" gap="$2">
              <DateRangePicker
                startDate={startDateFilter}
                endDate={endDateFilter}
                onChange={(start, end) => {
                  setStartDateFilter(start);
                  setEndDateFilter(end);
                }}
                onClear={() => {
                  setStartDateFilter('');
                  setEndDateFilter('');
                }}
              />
            </XStack>
            <XStack flexWrap="wrap" gap="$2">
              {(
                [
                  'all',
                  'planned',
                  'confirmed',
                  'in_progress',
                  'completed',
                  'cancelled',
                ] as StatusFilter[]
              ).map((value) => (
                <Button
                  key={value}
                  size="$2"
                  theme={statusFilter === value ? 'blue' : 'alt1'}
                  onPress={() => setStatusFilter(value)}
                >
                  {value === 'all' ? t('tripUi.allStatuses') : statusLabels[value]}
                </Button>
              ))}
            </XStack>
            <XStack flexWrap="wrap" gap="$2">
              {(['all', 'manual', 'recurring'] as Array<'all' | 'manual' | 'recurring'>).map(
                (value) => (
                  <Button
                    key={value}
                    size="$2"
                    theme={seriesFilter === value ? 'blue' : 'alt1'}
                    onPress={() => setSeriesFilter(value)}
                  >
                    {value === 'all'
                      ? t('tripUi.allTypes')
                      : value === 'manual'
                        ? t('tripUi.manualTypes')
                        : t('tripUi.recurringTypes')}
                  </Button>
                ),
              )}
            </XStack>
          </Card>
          <Card elevate padding="$4" gap="$3">
            <XStack justifyContent="space-between" alignItems="center">
              <H2>{t('tripUi.resultsCount', { count: visibleTrips.length })}</H2>
              {loadingTrips ? <Paragraph>{t('tripUi.loading')}</Paragraph> : null}
            </XStack>
            {visibleTrips.length === 0 && !loadingTrips ? (
              <Paragraph color="$gray10">{t('tripUi.noResults')}</Paragraph>
            ) : (
              visibleTrips.map((trip) => (
                <XStack
                  key={trip.id}
                  justifyContent="space-between"
                  alignItems="center"
                  flexWrap="wrap"
                  gap="$2"
                  padding="$3"
                  borderBottomWidth={1}
                  borderColor="$gray4"
                  onPress={() => setSelectedTrip(trip)}
                >
                  <YStack flex={1} minWidth={200}>
                    <Paragraph fontWeight="700">{trip.title}</Paragraph>
                    <Paragraph color="$gray10">
                      {customers.find((item) => item.id === trip.customerId)?.name ??
                        trip.customerName ??
                        t('tripUi.unknownCustomer')}{' '}
                      · {israelDateKey(trip.startAt)} · {statusLabels[trip.status]}
                    </Paragraph>
                  </YStack>
                  <Paragraph>
                    {trip.startAt.toLocaleTimeString(locale, {
                      timeZone: 'Asia/Jerusalem',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Paragraph>
                </XStack>
              ))
            )}
          </Card>
        </YStack>
      </ScrollView>

      <Modal
        visible={Boolean(selectedTrip)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedTrip(null)}
      >
        {selectedTrip ? (
          <YStack
            flex={1}
            backgroundColor="rgba(15,23,42,0.48)"
            alignItems="center"
            justifyContent="center"
            padding="$3"
          >
            <ScrollView
              style={{ width: '100%', maxWidth: 620, maxHeight: '92%' }}
              contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
            >
              <Card elevate padding="$4" gap="$3" width="100%">
                <XStack justifyContent="space-between" alignItems="center">
                  <H2>{t('tripUi.detailsTitle')}</H2>
                  <Button chromeless onPress={() => setSelectedTrip(null)}>
                    {t('tripUi.close')}
                  </Button>
                </XStack>
                <H2>{selectedTrip.title}</H2>
                <Paragraph>
                  {customers.find((item) => item.id === selectedTrip.customerId)?.name ??
                    selectedTrip.customerName ??
                    t('tripUi.unknownCustomer')}{' '}
                  · {statusLabels[selectedTrip.status]}
                </Paragraph>
                <Paragraph>
                  {dateLabel(israelDateKey(selectedTrip.startAt), locale)} ·{' '}
                  {selectedTrip.startAt.toLocaleTimeString(locale, {
                    timeZone: 'Asia/Jerusalem',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </Paragraph>
                {selectedTrip.driverId ? (
                  <Paragraph>
                    {t('tripUi.driverLabel')}
                    {drivers.find((driver) => driver.id === selectedTrip.driverId)?.fullName ??
                      t('tripUi.unknown')}
                  </Paragraph>
                ) : null}
                {selectedTrip.vehicleId ? (
                  <Paragraph>
                    {t('tripUi.vehicleLabel')}
                    {vehicles.find((vehicle) => vehicle.id === selectedTrip.vehicleId)?.name ??
                      t('tripUi.unknown')}
                  </Paragraph>
                ) : null}
                <Paragraph>
                  {t('tripUi.priceAndCost', {
                    price: ils(selectedTrip.customerPriceAgorot),
                    cost: ils(selectedTrip.driverCostAgorot),
                  })}
                </Paragraph>
                <XStack flexWrap="wrap" gap="$2">
                  <Button
                    onPress={() => {
                      beginDuplicate(selectedTrip);
                      setSelectedTrip(null);
                    }}
                  >
                    {t('tripUi.duplicateToDate')}
                  </Button>
                  <Button
                    onPress={() => {
                      setSelectedTrip(null);
                      router.push('/');
                    }}
                  >
                    {t('tripUi.calendar')}
                  </Button>
                  {selectedTrip.status === 'cancelled' ? (
                    <Button
                      theme="red"
                      disabled={saving}
                      onPress={() => {
                        if (
                          typeof window !== 'undefined' &&
                          window.confirm(t('tripUi.confirmDelete', { title: selectedTrip.title }))
                        ) {
                          void removeTrip(selectedTrip);
                        }
                      }}
                    >
                      {t('tripUi.deleteTrip')}
                    </Button>
                  ) : null}
                </XStack>
                <H2>{t('tripUi.historyTitle')}</H2>
                {activity.length === 0 ? (
                  <Paragraph color="$gray10">{t('tripUi.noHistory')}</Paragraph>
                ) : (
                  activity.map((item) => (
                    <YStack
                      key={item.id}
                      gap="$1"
                      padding="$2"
                      borderBottomWidth={1}
                      borderColor="$gray4"
                    >
                      <Paragraph fontWeight="700">{activityText(item)}</Paragraph>
                      <Paragraph color="$gray10">
                        {item.occurredAt.toLocaleString(locale, { timeZone: 'Asia/Jerusalem' })}
                      </Paragraph>
                      {item.cancellationReason ? (
                        <Paragraph>
                          {t('tripUi.cancellationReason', { reason: item.cancellationReason })}
                        </Paragraph>
                      ) : null}
                    </YStack>
                  ))
                )}
              </Card>
            </ScrollView>
          </YStack>
        ) : null}
      </Modal>

      <Modal
        visible={Boolean(duplicateTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setDuplicateTarget(null)}
      >
        {duplicateTarget ? (
          <YStack
            flex={1}
            backgroundColor="rgba(15,23,42,0.48)"
            alignItems="center"
            justifyContent="center"
            padding="$3"
          >
            <Card elevate padding="$4" gap="$3" width="100%" maxWidth={520}>
              <H2>{t('tripUi.duplicateTitle')}</H2>
              <Paragraph>
                {duplicateTarget.title} ·{' '}
                {customers.find((item) => item.id === duplicateTarget.customerId)?.name ??
                  duplicateTarget.customerName ??
                  t('tripUi.unknownCustomer')}
              </Paragraph>
              <Paragraph>{t('tripUi.newDateHint')}</Paragraph>
              <Input
                value={duplicateDate}
                onChangeText={(value) => {
                  setDuplicateDate(value);
                  setConflicts([]);
                  setConflictNotice('');
                }}
                placeholder="YYYY-MM-DD"
                errorMessage={
                  duplicateErrors.date?.message ? t(duplicateErrors.date.message) : undefined
                }
              />
              {conflictNotice ? <Paragraph color="$orange10">{conflictNotice}</Paragraph> : null}
              {conflicts.map((item) => (
                <Paragraph key={`${item.trip.id}-${item.vehicleConflict}-${item.driverConflict}`}>
                  {item.trip.title}: {item.vehicleConflict ? t('tripUi.vehicleBusy') : ''}
                  {item.vehicleConflict && item.driverConflict ? ' · ' : ''}
                  {item.driverConflict ? t('tripUi.driverBusy') : ''}
                </Paragraph>
              ))}
              {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
              <XStack flexWrap="wrap" gap="$2">
                {conflicts.length > 0 ? (
                  <Button theme="blue" onPress={() => saveDuplicate(true)} disabled={saving}>
                    {saving ? t('tripUi.saving') : t('tripUi.confirmDuplicateWithConflict')}
                  </Button>
                ) : (
                  <Button theme="blue" onPress={() => saveDuplicate(false)} disabled={saving}>
                    {saving ? t('tripUi.checkingAndSaving') : t('tripUi.saveCopy')}
                  </Button>
                )}
                <Button
                  onPress={() => {
                    setDuplicateTarget(null);
                    setConflicts([]);
                    setConflictNotice('');
                  }}
                >
                  {t('tripUi.cancel')}
                </Button>
              </XStack>
            </Card>
          </YStack>
        ) : null}
      </Modal>
    </YStack>
  );
}
