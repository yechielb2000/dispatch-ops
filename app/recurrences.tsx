import { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Card, H1, H2, Input, Paragraph, XStack, YStack } from 'tamagui';
import { useSession } from '../src/features/auth/useSession';
import { editTrip, getTripsBetween, getTripsForSeries, updateTripStatus } from '../src/features/calendar/repository';
import { generateOccurrenceDates, RecurrenceFrequency, SeriesEditScope, TripSeries } from '../src/features/calendar/recurrence';
import { findTripAssignmentConflicts, TripAssignmentConflict } from '../src/features/calendar/conflicts';
import {
  createTripSeries,
  createTripSeriesId,
  cancelFutureTripSeriesOccurrences,
  listenTripSeries,
  materializeTripSeries,
  setTripSeriesActive,
  TripSeriesCancellationError,
  TripSeriesMaterializationError,
  TripSeriesUpdateError,
  updateTripSeriesOccurrences,
} from '../src/features/calendar/seriesRepository';
import type { CreateTripSeriesInput } from '../src/features/calendar/recurrence';
import type { NewTrip } from '../src/features/calendar/repository';
import { Customer, listenCustomers } from '../src/features/customers/repository';
import { Driver, listenDrivers, listenVehicles, Vehicle } from '../src/features/fleet/repository';
import { Trip } from '../src/features/calendar/trip';
import { firebaseConfigured } from '../src/lib/firebase';
import { parseJerusalemDateTime } from '../src/lib/dateTime';
import { listenBusinessSettings } from '../src/features/settings/repository';
import type { BusinessSettings } from '../src/features/settings/repository';

const weekdays = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const frequencies: RecurrenceFrequency[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM'];
const frequencyLabels: Record<RecurrenceFrequency, string> = {
  DAILY: 'יומית',
  WEEKLY: 'שבועית',
  MONTHLY: 'חודשית',
  CUSTOM: 'ימים מותאמים',
};
const tripStatusLabels: Record<Trip['status'], string> = {
  planned: 'מתוכננת',
  confirmed: 'מאושרת',
  in_progress: 'בביצוע',
  completed: 'הושלמה',
  cancelled: 'בוטלה',
};
const editScopeOptions: Array<{ value: SeriesEditScope; label: string }> = [
  { value: 'THIS_OCCURRENCE', label: 'המופע הזה' },
  { value: 'THIS_AND_FUTURE', label: 'המופע הזה והבאים' },
  { value: 'ENTIRE_SERIES', label: 'כל הסדרה' },
];
const todayInIsrael = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
const addCalendarDays = (date: string, days: number) => {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const weekdayForDate = (date: string) => new Date(`${date}T00:00:00.000Z`).getUTCDay();
const israelDateKey = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(date);
const israelTime = (date: Date) => date.toLocaleTimeString('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hour12: false });
const moneyToAgorot = (value: string) => Math.round(Number(value || 0) * 100);
const ils = (agorot: number) => `₪${(agorot / 100).toLocaleString('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function RecurrencesScreen() {
  const router = useRouter();
  const { user, loading } = useSession();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [businessSettings, setBusinessSettings] = useState<BusinessSettings>({ name: '', defaultCalendarView: 'month' });
  const [seriesList, setSeriesList] = useState<TripSeries[]>([]);
  const [expandedSeriesId, setExpandedSeriesId] = useState<string | null>(null);
  const [seriesOccurrences, setSeriesOccurrences] = useState<Trip[]>([]);
  const [loadingOccurrences, setLoadingOccurrences] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [seriesId, setSeriesId] = useState('');
  const [editingSeries, setEditingSeries] = useState<TripSeries | null>(null);
  const [editingOccurrence, setEditingOccurrence] = useState<Trip | null>(null);
  const [editScope, setEditScope] = useState<SeriesEditScope>('THIS_OCCURRENCE');
  const [scopeDate, setScopeDate] = useState('');
  const [frequency, setFrequency] = useState<RecurrenceFrequency>('WEEKLY');
  const [interval, setInterval] = useState('1');
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([weekdayForDate(todayInIsrael())]);
  const [startDate, setStartDate] = useState(todayInIsrael);
  const [endDate, setEndDate] = useState(() => addCalendarDays(todayInIsrael(), 30));
  const [startTime, setStartTime] = useState('09:00');
  const [durationMinutes, setDurationMinutes] = useState('60');
  const [customerId, setCustomerId] = useState('');
  const [title, setTitle] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [driverId, setDriverId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [price, setPrice] = useState('');
  const [cost, setCost] = useState('');
  const [notes, setNotes] = useState('');
  const [conflicts, setConflicts] = useState<TripAssignmentConflict[]>([]);
  const [conflictConfirmationRequired, setConflictConfirmationRequired] = useState(false);
  const [pendingConflictSeriesId, setPendingConflictSeriesId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<{ series: TripSeries; trip?: Trip } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingSeriesId, setSavingSeriesId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!user) return;
    const stopCustomers = listenCustomers(setCustomers, (cause) => setError(cause.message));
    const stopVehicles = listenVehicles(setVehicles, (cause) => setError(cause.message));
    const stopDrivers = listenDrivers(setDrivers, (cause) => setError(cause.message));
    const stopSeries = listenTripSeries(setSeriesList, (cause) => setError(cause.message));
    const stopSettings = listenBusinessSettings(setBusinessSettings, (cause) => setError(cause.message));
    return () => {
      stopCustomers();
      stopVehicles();
      stopDrivers();
      stopSeries();
      stopSettings();
    };
  }, [user]);

  useEffect(() => {
    if (!loading && !user) router.replace('/');
  }, [loading, router, user]);

  const recurrenceRule = useMemo(() => ({
    frequency,
    interval: Number(interval),
    weekdays: selectedWeekdays,
    startDate,
    endDate,
  }), [endDate, frequency, interval, selectedWeekdays, startDate]);
  const previewResult = useMemo(() => {
    try {
      return { dates: generateOccurrenceDates(recurrenceRule), error: '' };
    } catch (cause) {
      return { dates: [], error: cause instanceof Error ? cause.message : 'כלל החזרה אינו תקין' };
    }
  }, [recurrenceRule]);
  const activeCustomers = customers.filter((customer) => customer.isActive);
  const selectableCustomers = customers.filter((customer) => customer.isActive || customer.id === customerId);
  const selectedCustomer = customers.find((customer) => customer.id === customerId);

  const resetForm = () => {
    setSeriesId('');
    setEditingSeries(null);
    setEditingOccurrence(null);
    setEditScope('THIS_OCCURRENCE');
    setScopeDate('');
    setFrequency('WEEKLY');
    setInterval('1');
    setSelectedWeekdays([weekdayForDate(todayInIsrael())]);
    setStartDate(todayInIsrael());
    setEndDate(addCalendarDays(todayInIsrael(), 30));
    setStartTime('09:00');
    setDurationMinutes('60');
    setCustomerId('');
    setTitle('');
    setOrigin('');
    setDestination('');
    setDriverId('');
    setVehicleId('');
    setPrice('');
    setCost('');
    setNotes('');
    setConflicts([]);
    setConflictConfirmationRequired(false);
  };

  const openNewSeries = () => {
    resetForm();
    setSeriesId(createTripSeriesId());
    setError('');
    setNotice('');
    setFormOpen(true);
  };

  const makeTemplate = () => {
    if (!selectedCustomer || (!selectedCustomer.isActive && !editingSeries)) throw new Error('יש לבחור לקוח פעיל');
    if (!title.trim()) throw new Error('יש להזין כותרת לנסיעה');
    if (Number(price) < 0 || !Number.isFinite(Number(price)) || Number(cost) < 0 || !Number.isFinite(Number(cost))) {
      throw new Error('יש לבדוק את הסכומים');
    }
    if (!Number.isSafeInteger(moneyToAgorot(price)) || !Number.isSafeInteger(moneyToAgorot(cost))) {
      throw new Error('הסכומים חורגים מהמגבלה המותרת');
    }
    const driver = drivers.find((item) => item.id === driverId);
    const vehicle = vehicles.find((item) => item.id === vehicleId);
    const assignmentUnchanged = editingOccurrence?.driverId === driverId && editingOccurrence?.vehicleId === vehicleId;
    if (!assignmentUnchanged) {
      if (driverId && (!driver || driver.status !== 'ACTIVE')) throw new Error('לא ניתן לשבץ נהג שאינו פעיל');
      if (vehicleId && (!vehicle || vehicle.status === 'MAINTENANCE' || vehicle.status === 'OUT_OF_SERVICE')) {
        throw new Error('לא ניתן לשבץ רכב שאינו זמין');
      }
      if (vehicle && (vehicle.status === 'IN_USE' || vehicle.currentDriverId) && vehicle.currentDriverId !== driverId) {
        throw new Error('הרכב מוחזק כעת בידי נהג אחר');
      }
      if (driver?.currentAssignmentId && vehicleId && vehicle?.currentDriverId !== driver.id) {
        throw new Error('הנהג מחזיק ברכב אחר; יש לבחור את הרכב המשויך אליו');
      }
    }

    return {
      title: title.trim(),
      customerId: selectedCustomer.id,
      customerName: selectedCustomer.name,
      ...(origin.trim() ? { origin: origin.trim() } : {}),
      ...(destination.trim() ? { destination: destination.trim() } : {}),
      ...(driverId ? { driverId } : {}),
      ...(vehicleId ? { vehicleId } : {}),
      customerPriceAgorot: moneyToAgorot(price),
      driverCostAgorot: moneyToAgorot(cost),
      ...((businessSettings.defaultVatRateBasisPoints ?? editingOccurrence?.vatRateBasisPoints ?? editingSeries?.template.vatRateBasisPoints) === undefined
        ? {}
        : { vatRateBasisPoints: businessSettings.defaultVatRateBasisPoints ?? editingOccurrence?.vatRateBasisPoints ?? editingSeries?.template.vatRateBasisPoints }),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
  };

  const makeSeriesInput = (): CreateTripSeriesInput => {
    const template = makeTemplate();
    if (!previewResult.dates.length || previewResult.error) throw new Error(previewResult.error || 'לא נוצרו מופעים לתאריכים שנבחרו');
    if (!parseJerusalemDateTime(startDate, startTime)) throw new Error('יש להזין תאריך ושעת התחלה תקינים');
    return {
      ...recurrenceRule,
      weekdays: frequency === 'WEEKLY' || frequency === 'CUSTOM' ? selectedWeekdays : [],
      localStartTime: startTime,
      durationMinutes: Number(durationMinutes),
      template,
    };
  };

  const openEditOccurrence = (series: TripSeries, trip: Trip) => {
    setEditingSeries(series);
    setEditingOccurrence(trip);
    setSeriesId(series.id);
    setEditScope('THIS_OCCURRENCE');
    setScopeDate(israelDateKey(trip.startAt));
    setCustomerId(trip.customerId);
    setTitle(trip.title);
    setOrigin(trip.origin ?? '');
    setDestination(trip.destination ?? '');
    setDriverId(trip.driverId ?? '');
    setVehicleId(trip.vehicleId ?? '');
    setPrice(String(trip.customerPriceAgorot / 100));
    setCost(String(trip.driverCostAgorot / 100));
    setNotes(trip.notes ?? '');
    setStartTime(israelTime(trip.startAt));
    setDurationMinutes(String(Math.max(1, Math.round((trip.endAt.getTime() - trip.startAt.getTime()) / 60_000))));
    setConflicts([]);
    setConflictConfirmationRequired(false);
    setError('');
    setFormOpen(true);
  };

  const previewConflicts = async (input: CreateTripSeriesInput, id: string) => {
    const from = parseJerusalemDateTime(input.startDate, '00:00');
    const lastMinute = parseJerusalemDateTime(input.endDate, '23:59');
    if (!from || !lastMinute) throw new Error('תאריכי הסדרה אינם תקינים');
    const existingTrips = await getTripsBetween(from, new Date(lastMinute.getTime() + 60_000));
    const known: Trip[] = [...existingTrips];
    const found = new Map<string, TripAssignmentConflict>();
    for (const date of previewResult.dates) {
      const occurrenceStart = parseJerusalemDateTime(date, input.localStartTime);
      if (!occurrenceStart) throw new Error(`שעת הנסיעה אינה תקינה בתאריך ${date}`);
      const occurrenceKey = `${id}__${date}`;
      const candidate: Trip = {
        id: occurrenceKey,
        seriesId: id,
        occurrenceKey,
        ...input.template,
        startAt: occurrenceStart,
        endAt: new Date(occurrenceStart.getTime() + input.durationMinutes * 60_000),
        status: 'planned',
        paymentStatus: 'unpaid',
        customerPaidAgorot: 0,
        driverPaidAgorot: 0,
        createdAt: new Date(),
      };
      for (const conflict of findTripAssignmentConflicts(known, candidate, occurrenceKey)) {
        found.set(`${date}:${conflict.trip.id}:${conflict.vehicleConflict}:${conflict.driverConflict}`, conflict);
      }
      known.push(candidate);
    }
    return { existingTrips, conflicts: [...found.values()] };
  };

  const saveSeries = async (allowConflicts = false) => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const input = makeSeriesInput();
      const id = seriesId || createTripSeriesId();
      setSeriesId(id);
      const { existingTrips, conflicts: foundConflicts } = await previewConflicts(input, id);
      setConflicts(foundConflicts);
      if (foundConflicts.length && !allowConflicts) {
        setConflictConfirmationRequired(true);
        return;
      }
      await createTripSeries(id, input);
      const now = new Date();
      const series: TripSeries = {
        id,
        ...input,
        excludedDates: input.excludedDates ?? [],
        timeZone: 'Asia/Jerusalem',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      await materializeTripSeries(series, allowConflicts, existingTrips);
      setFormOpen(false);
      resetForm();
      setNotice(`נוצרו ${previewResult.dates.length} מופעי נסיעה`);
      setPendingConflictSeriesId(null);
    } catch (cause) {
      if (cause instanceof TripSeriesMaterializationError) {
        if (cause.conflict) {
          setConflictConfirmationRequired(true);
          setPendingConflictSeriesId(cause.seriesId);
          setError(`נשמרו או נמצאו ${cause.processedCount} מופעים לפני חפיפה בתאריך ${cause.failedDate}. אפשר לאשר ולהמשיך.`);
        } else {
          setError(cause.originalError?.message ?? cause.message);
        }
      } else {
        setError(cause instanceof Error ? cause.message : 'יצירת הסדרה נכשלה');
      }
    } finally {
      setSaving(false);
    }
  };

  const resumeMaterialization = async (series: TripSeries, allowConflicts = false) => {
    setSavingSeriesId(series.id);
    setError('');
    try {
      const processed = await materializeTripSeries(series, allowConflicts);
      setNotice(`הושלמה בדיקת ${processed} מופעים בסדרה`);
      setPendingConflictSeriesId(null);
    } catch (cause) {
      if (cause instanceof TripSeriesMaterializationError) {
        if (cause.conflict) {
          setPendingConflictSeriesId(series.id);
          setError(`נשמרו או נבדקו ${cause.processedCount} מופעים; נמצאה חפיפה בתאריך ${cause.failedDate}.`);
        } else {
          setError(cause.originalError?.message ?? cause.message);
        }
      } else {
        setError(cause instanceof Error ? cause.message : 'השלמת המופעים נכשלה');
      }
    } finally {
      setSavingSeriesId(null);
    }
  };

  const toggleSeriesActive = async (series: TripSeries) => {
    setSavingSeriesId(series.id);
    setError('');
    try {
      await setTripSeriesActive(series.id, !series.isActive);
      setNotice(series.isActive ? 'הסדרה הושבתה; הנסיעות שכבר נוצרו נשארו ביומן' : 'הסדרה הופעלה');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'עדכון הסדרה נכשל');
    } finally {
      setSavingSeriesId(null);
    }
  };

  const toggleOccurrences = async (series: TripSeries) => {
    if (expandedSeriesId === series.id) {
      setExpandedSeriesId(null);
      setSeriesOccurrences([]);
      return;
    }
    setExpandedSeriesId(series.id);
    setLoadingOccurrences(true);
    setError('');
    try {
      setSeriesOccurrences(await getTripsForSeries(series.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'טעינת מופעי הסדרה נכשלה');
    } finally {
      setLoadingOccurrences(false);
    }
  };

  const saveOccurrenceEdit = async (allowConflicts = false) => {
    if (!editingSeries || !editingOccurrence) return;
    setSaving(true);
    setError('');
    try {
      if (editScope !== 'ENTIRE_SERIES' && !parseJerusalemDateTime(scopeDate, '00:00')) {
        throw new Error('יש לבחור תאריך תחולה תקין');
      }
      const updatedCount = await updateTripSeriesOccurrences(
        editingSeries,
        editScope,
        editingOccurrence.id,
        scopeDate,
        { template: makeTemplate(), localStartTime: startTime, durationMinutes: Number(durationMinutes) },
        allowConflicts,
      );
      setSeriesOccurrences(await getTripsForSeries(editingSeries.id));
      setFormOpen(false);
      resetForm();
      setConflictConfirmationRequired(false);
      setNotice(`עודכנו ${updatedCount} מופעים בהתאם להיקף שנבחר`);
    } catch (cause) {
      if (cause instanceof TripSeriesUpdateError) {
        if (cause.conflicts.length) {
          setConflicts(cause.conflicts);
          setConflictConfirmationRequired(true);
          setError(`נמצאה חפיפה לאחר עדכון ${cause.updatedCount} מופעים. יש לאשר כדי להמשיך.`);
        } else {
          setError(cause.originalError?.message ?? cause.message);
        }
      } else {
        setError(cause instanceof Error ? cause.message : 'עדכון המופעים נכשל');
      }
    } finally {
      setSaving(false);
    }
  };

  const openCancellation = (series: TripSeries, trip?: Trip) => {
    setCancelTarget({ series, trip });
    setCancelReason('');
    setError('');
  };

  const confirmCancellation = async () => {
    if (!cancelTarget) return;
    if (!cancelReason.trim()) {
      setError('יש להזין סיבת ביטול');
      return;
    }
    setCancelling(true);
    setError('');
    try {
      if (cancelTarget.trip) {
        await updateTripStatus(cancelTarget.trip.id, 'cancelled', seriesOccurrences, cancelReason);
        setSeriesOccurrences(await getTripsForSeries(cancelTarget.series.id));
        setNotice('המופע בוטל ונשמרה סיבת הביטול');
      } else {
        const count = await cancelFutureTripSeriesOccurrences(cancelTarget.series.id, cancelReason, seriesOccurrences);
        setSeriesOccurrences(await getTripsForSeries(cancelTarget.series.id));
        setNotice(`הסדרה נעצרה; בוטלו ${count} נסיעות עתידיות`);
      }
      setCancelTarget(null);
      setCancelReason('');
    } catch (cause) {
      if (cause instanceof TripSeriesCancellationError) {
        setError(`בוטלו ${cause.cancelledCount} נסיעות לפני שגיאה: ${cause.originalError.message}`);
      } else {
        setError(cause instanceof Error ? cause.message : 'ביטול הסדרה נכשל');
      }
    } finally {
      setCancelling(false);
    }
  };

  if (!firebaseConfigured || loading || !user) {
    return <YStack flex={1} alignItems="center" justifyContent="center"><Paragraph>{!firebaseConfigured ? 'יש להגדיר את פרטי Firebase בקובץ ‎.env‎.' : 'טוען…'}</Paragraph></YStack>;
  }

  return (
    <YStack flex={1} backgroundColor="#f5f7fa">
      <XStack alignItems="center" justifyContent="space-between" padding="$4" backgroundColor="white" flexWrap="wrap" gap="$3">
        <H1>נסיעות חוזרות</H1>
        <Button onPress={() => router.back()}>חזרה</Button>
      </XStack>
      <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center' }}>
        <YStack width="100%" maxWidth={920} gap="$4">
          <Card elevate padding="$4" gap="$3">
            <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$2">
              <H2>סדרות נסיעה</H2>
              <Button theme="blue" disabled={saving} onPress={openNewSeries}>＋ סדרה חדשה</Button>
            </XStack>
            {notice ? <Paragraph color="#1769aa">{notice}</Paragraph> : null}
            {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
            {seriesList.length === 0
              ? <Paragraph color="$gray10">אין סדרות נסיעה</Paragraph>
              : seriesList.map((series) => (
                <YStack key={series.id} gap="$2" padding="$3" borderBottomWidth={1} borderColor="#e6eaf0">
                  <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$2">
                    <YStack flex={1}>
                      <Paragraph fontWeight="700">{series.template.title} · {series.template.customerName}</Paragraph>
                      <Paragraph color="$gray10">{frequencyLabels[series.frequency]} · {series.startDate}–{series.endDate} · {series.isActive ? 'פעילה' : 'מושבתת'}</Paragraph>
                    </YStack>
                    {series.isActive
                      ? <Button size="$2" disabled={savingSeriesId === series.id} onPress={() => resumeMaterialization(series)}>השלמת מופעים חסרים</Button>
                      : null}
                    <Button size="$2" disabled={savingSeriesId === series.id} onPress={() => toggleSeriesActive(series)}>
                      {series.isActive ? 'השבתת סדרה' : 'הפעלת סדרה'}
                    </Button>
                    <Button size="$2" onPress={() => toggleOccurrences(series)}>
                      {expandedSeriesId === series.id ? 'הסתרת מופעים' : 'הצגת מופעים'}
                    </Button>
                    <Button size="$2" theme="red" onPress={() => openCancellation(series)}>
                      {series.isActive ? 'ביטול הסדרה והעתידיים' : 'המשך ביטול נסיעות עתידיות'}
                    </Button>
                  </XStack>
                  {pendingConflictSeriesId === series.id
                    ? <Button theme="blue" disabled={savingSeriesId === series.id} onPress={() => resumeMaterialization(series, true)}>אישור חפיפות והמשך</Button>
                    : null}
                  {expandedSeriesId === series.id
                    ? loadingOccurrences
                      ? <Paragraph>טוען מופעים…</Paragraph>
                      : seriesOccurrences.length === 0
                        ? <Paragraph color="$gray10">עדיין לא נוצרו מופעים</Paragraph>
                        : seriesOccurrences.map((trip) => (
                          <XStack key={trip.id} justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$2" padding="$2" backgroundColor="#f8fafc">
                            <YStack flex={1} minWidth={180}>
                              <Paragraph fontWeight="700">{israelDateKey(trip.startAt)} · {israelTime(trip.startAt)} · {tripStatusLabels[trip.status]}</Paragraph>
                              {trip.cancellationReason ? <Paragraph color="$gray10">סיבת ביטול: {trip.cancellationReason}</Paragraph> : null}
                            </YStack>
                            <Button size="$2" disabled={trip.status === 'completed' || trip.status === 'cancelled'} onPress={() => openEditOccurrence(series, trip)}>עריכה</Button>
                            {trip.status !== 'completed' && trip.status !== 'cancelled'
                              ? <Button size="$2" theme="red" onPress={() => openCancellation(series, trip)}>ביטול מופע</Button>
                              : null}
                          </XStack>
                        ))
                    : null}
                </YStack>
              ))}
          </Card>

          {formOpen ? <Card elevate padding="$4" gap="$3">
            <XStack justifyContent="space-between" alignItems="center">
              <H2>{editingOccurrence ? 'עריכת מופע בסדרה' : 'סדרה חדשה'}</H2>
              <Button chromeless disabled={saving} onPress={() => { setFormOpen(false); resetForm(); }}>סגירה</Button>
            </XStack>
            <Paragraph>לקוח</Paragraph>
            <XStack flexWrap="wrap" gap="$2">{selectableCustomers.map((customer) =>
              <Button key={customer.id} size="$2" theme={customerId === customer.id ? 'blue' : 'alt1'} onPress={() => setCustomerId(customer.id)}>{customer.name}</Button>,
            )}</XStack>
            <Input value={title} onChangeText={setTitle} placeholder="כותרת הנסיעה" />
            {editingOccurrence
              ? <YStack gap="$2" padding="$3" backgroundColor="#eef5ff">
                <Paragraph fontWeight="700">היקף העדכון</Paragraph>
                <XStack flexWrap="wrap" gap="$2">{editScopeOptions.map((option) =>
                  <Button key={option.value} size="$2" theme={editScope === option.value ? 'blue' : 'alt1'} onPress={() => { setEditScope(option.value); setConflicts([]); setConflictConfirmationRequired(false); }}>{option.label}</Button>,
                )}</XStack>
                {editScope !== 'ENTIRE_SERIES'
                  ? <YStack><Paragraph>תחילת ההחלה</Paragraph><Input value={scopeDate} disabled placeholder="YYYY-MM-DD" /></YStack>
                  : null}
                <Paragraph>מופעים שהושלמו או בוטלו לא ישתנו.</Paragraph>
              </YStack>
              : <>
                <Paragraph>תדירות</Paragraph>
                <XStack flexWrap="wrap" gap="$2">{frequencies.map((value) =>
                  <Button key={value} size="$2" theme={frequency === value ? 'blue' : 'alt1'} onPress={() => setFrequency(value)}>{frequencyLabels[value]}</Button>,
                )}</XStack>
                <Input value={interval} onChangeText={setInterval} placeholder="כל כמה ימים או שבועות" keyboardType="number-pad" />
                {frequency === 'WEEKLY' || frequency === 'CUSTOM'
                  ? <YStack gap="$2"><Paragraph>ימי פעילות (ראשון עד שבת)</Paragraph><XStack flexWrap="wrap" gap="$2">{weekdays.map((label, index) =>
                    <Button key={label} size="$2" theme={selectedWeekdays.includes(index) ? 'blue' : 'alt1'} onPress={() => setSelectedWeekdays((current) => current.includes(index) ? current.filter((day) => day !== index) : [...current, index].sort())}>{label}</Button>,
                  )}</XStack></YStack>
                  : null}
                <XStack gap="$2">
                  <YStack flex={1}><Paragraph>מתאריך</Paragraph><Input value={startDate} onChangeText={setStartDate} placeholder="YYYY-MM-DD" /></YStack>
                  <YStack flex={1}><Paragraph>עד תאריך</Paragraph><Input value={endDate} onChangeText={setEndDate} placeholder="YYYY-MM-DD" /></YStack>
                </XStack>
              </>}
            <XStack gap="$2">
              <YStack flex={1}><Paragraph>שעת התחלה</Paragraph><Input value={startTime} onChangeText={setStartTime} placeholder="09:00" /></YStack>
              <YStack flex={1}><Paragraph>משך בדקות</Paragraph><Input value={durationMinutes} onChangeText={setDurationMinutes} keyboardType="number-pad" placeholder="60" /></YStack>
            </XStack>
            <XStack flexWrap="wrap" gap="$2">
              <YStack flex={1} minWidth={220}>
                <Paragraph>רכב</Paragraph>
                <XStack flexWrap="wrap" gap="$2">{vehicles.map((vehicle) =>
                  <Button key={vehicle.id} size="$2" disabled={vehicle.status === 'MAINTENANCE' || vehicle.status === 'OUT_OF_SERVICE'} theme={vehicleId === vehicle.id ? 'blue' : 'alt1'} onPress={() => setVehicleId(vehicle.id)}>{vehicle.name}</Button>,
                )}</XStack>
                <Button chromeless onPress={() => setVehicleId('')}>ללא רכב</Button>
              </YStack>
              <YStack flex={1} minWidth={220}>
                <Paragraph>נהג</Paragraph>
                <XStack flexWrap="wrap" gap="$2">{drivers.filter((driver) => driver.status === 'ACTIVE').map((driver) =>
                  <Button key={driver.id} size="$2" theme={driverId === driver.id ? 'blue' : 'alt1'} onPress={() => setDriverId(driver.id)}>{driver.fullName}</Button>,
                )}</XStack>
                <Button chromeless onPress={() => setDriverId('')}>ללא נהג</Button>
              </YStack>
            </XStack>
            <XStack gap="$2">
              <YStack flex={1}><Paragraph>מחיר לפני מע״מ (₪)</Paragraph><Input value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0.00" /></YStack>
              <YStack flex={1}><Paragraph>עלות נהג לפני מע״מ (₪)</Paragraph><Input value={cost} onChangeText={setCost} keyboardType="decimal-pad" placeholder="0.00" /></YStack>
            </XStack>
            <Input value={origin} onChangeText={setOrigin} placeholder="מוצא (לא חובה)" />
            <Input value={destination} onChangeText={setDestination} placeholder="יעד (לא חובה)" />
            <Input value={notes} onChangeText={setNotes} placeholder="הערות (לא חובה)" />
            {!editingOccurrence ? <YStack padding="$3" gap="$2" backgroundColor="#eef5ff">
              <Paragraph fontWeight="700">תצוגה מקדימה · {previewResult.dates.length} נסיעות</Paragraph>
              {previewResult.error ? <Paragraph color="$red10">{previewResult.error}</Paragraph> : null}
              {previewResult.dates.slice(0, 8).map((date) => <Paragraph key={date}>{date} · {startTime}</Paragraph>)}
              {previewResult.dates.length > 8 ? <Paragraph color="$gray10">ועוד {previewResult.dates.length - 8} תאריכים</Paragraph> : null}
            </YStack> : null}
            {conflictConfirmationRequired ? <YStack padding="$3" gap="$2" backgroundColor="#fff4d6">
              <Paragraph fontWeight="700">נמצאו חפיפות בשיבוץ</Paragraph>
              {conflicts.map(({ trip, vehicleConflict, driverConflict }) =>
                <Paragraph key={trip.id}>{trip.title}: {vehicleConflict ? 'הרכב משובץ' : ''}{vehicleConflict && driverConflict ? ' וגם ' : ''}{driverConflict ? 'הנהג משובץ' : ''}</Paragraph>,
              )}
              <Paragraph>חלק מהמופעים עשויים כבר להישמר. אישור ימשיך את יצירת המופעים החסרים.</Paragraph>
              <Button theme="blue" onPress={() => editingOccurrence ? saveOccurrenceEdit(true) : saveSeries(true)} disabled={saving}>אישור חפיפות והמשך</Button>
            </YStack> : null}
            {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
            <XStack gap="$2">
              <Button theme="blue" onPress={() => editingOccurrence ? saveOccurrenceEdit(false) : saveSeries(false)} disabled={saving || (!editingOccurrence && !previewResult.dates.length)}>
                {saving ? 'שומר…' : editingOccurrence ? 'שמירת העדכון' : 'אישור ויצירת מופעים'}
              </Button>
              <Button disabled={saving} onPress={() => { setFormOpen(false); resetForm(); }}>ביטול</Button>
            </XStack>
          </Card> : null}
        </YStack>
      </ScrollView>
      <Modal visible={Boolean(cancelTarget)} transparent animationType="fade" onRequestClose={() => { if (!cancelling) setCancelTarget(null); }}>
        <YStack flex={1} backgroundColor="rgba(15,23,42,0.48)" alignItems="center" justifyContent="center" padding="$3">
          <Card elevate padding="$4" gap="$3" width="100%" maxWidth={520}>
            <H2>{cancelTarget?.trip ? 'ביטול מופע' : 'ביטול סדרה ונסיעות עתידיות'}</H2>
            <Paragraph>{cancelTarget?.trip?.title ?? cancelTarget?.series.template.title}</Paragraph>
            <Paragraph>הנסיעות שכבר בוטלו או הושלמו יישארו בהיסטוריה. תשלומים קיימים לא יימחקו.</Paragraph>
            <Input value={cancelReason} onChangeText={setCancelReason} placeholder="סיבת הביטול (חובה)" />
            {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
            <XStack gap="$2">
              <Button theme="red" disabled={cancelling} onPress={confirmCancellation}>{cancelling ? 'מבטל…' : 'אישור ביטול'}</Button>
              <Button disabled={cancelling} onPress={() => { setCancelTarget(null); setCancelReason(''); }}>חזרה</Button>
            </XStack>
          </Card>
        </YStack>
      </Modal>
    </YStack>
  );
}
