import { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { RtlInput } from '../src/ui/RtlInput';
import { Card, Input, Paragraph, XStack, YStack } from 'tamagui';
import { Button } from '../src/ui/Button';
import { H1, H2 } from '../src/ui/Headings';
import { DateTimeField } from '../src/ui/DateTimeField';
import { useSession } from '../src/features/auth/useSession';
import {
  editTrip,
  getTripsBetween,
  getTripsForSeries,
  updateTripStatus,
} from '../src/features/calendar/repository';
import {
  generateOccurrenceDates,
  RecurrenceFrequency,
  SeriesEditScope,
  TripSeries,
} from '../src/features/calendar/recurrence';
import {
  findTripAssignmentConflicts,
  TripAssignmentConflict,
} from '../src/features/calendar/conflicts';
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
import { PageHeader } from '../src/ui/PageHeader';
import { parseJerusalemDateTime } from '../src/lib/dateTime';
import { listenBusinessSettings } from '../src/features/settings/repository';
import type { BusinessSettings } from '../src/features/settings/repository';
import { DateRangePicker } from '../src/ui/DateRangePicker';
import { durationBetweenTimes } from '../src/features/calendar/timeRange';
import { formatIlsAgorot as ils } from '../src/features/finance/money';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'יש להזין תאריך תקין')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'יש להזין תאריך תקין');
const recurrenceSchema = z
  .object({
    editScope: z.enum(['THIS_OCCURRENCE', 'THIS_AND_FUTURE', 'ENTIRE_SERIES']),
    scopeDate: z.string(),
    frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM']),
    interval: z.string().regex(/^[1-9]\d*$/, 'יש להזין מרווח חיובי'),
    weekdays: z.array(z.number().int().min(0).max(6)),
    startDate: dateKeySchema,
    endDate: dateKeySchema,
    startTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'יש להזין שעת התחלה תקינה'),
    endTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'יש להזין שעת סיום תקינה'),
    customerId: z.string().min(1, 'יש לבחור לקוח'),
    title: z.string().trim().min(1, 'יש להזין כותרת לנסיעה'),
    origin: z.string(),
    destination: z.string(),
    driverId: z.string(),
    vehicleId: z.string(),
    price: z
      .string()
      .refine(
        (value) => value === '' || /^\d+(?:\.\d{1,2})?$/.test(value),
        'יש להזין סכום חיובי תקין',
      ),
    cost: z
      .string()
      .refine(
        (value) => value === '' || /^\d+(?:\.\d{1,2})?$/.test(value),
        'יש להזין סכום חיובי תקין',
      ),
    notes: z.string(),
  })
  .superRefine((values, context) => {
    if (values.endDate < values.startDate) {
      context.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'תאריך הסיום חייב להיות אחרי תאריך ההתחלה',
      });
    }
    const [startHour, startMinute] = values.startTime.split(':').map(Number);
    const [endHour, endMinute] = values.endTime.split(':').map(Number);
    if (endHour * 60 + endMinute <= startHour * 60 + startMinute) {
      context.addIssue({
        code: 'custom',
        path: ['endTime'],
        message: 'שעת הסיום חייבת להיות מאוחרת משעת ההתחלה',
      });
    }
    if (
      (values.frequency === 'WEEKLY' || values.frequency === 'CUSTOM') &&
      values.weekdays.length === 0
    ) {
      context.addIssue({ code: 'custom', path: ['weekdays'], message: 'יש לבחור לפחות יום אחד' });
    }
  });
type RecurrenceFormValues = z.infer<typeof recurrenceSchema>;
const defaultRecurrenceForm = (): RecurrenceFormValues => ({
  editScope: 'THIS_OCCURRENCE',
  scopeDate: '',
  frequency: 'WEEKLY',
  interval: '1',
  weekdays: [weekdayForDate(todayInIsrael())],
  startDate: todayInIsrael(),
  endDate: addCalendarDays(todayInIsrael(), 30),
  startTime: '09:00',
  endTime: '10:00',
  customerId: '',
  title: '',
  origin: '',
  destination: '',
  driverId: '',
  vehicleId: '',
  price: '',
  cost: '',
  notes: '',
});
const cancellationSchema = z.object({ reason: z.string().trim().min(1, 'יש להזין סיבת ביטול') });
type CancellationValues = z.infer<typeof cancellationSchema>;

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
const todayInIsrael = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
const addCalendarDays = (date: string, days: number) => {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const weekdayForDate = (date: string) => new Date(`${date}T00:00:00.000Z`).getUTCDay();
const israelDateKey = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(date);
const israelTime = (date: Date) =>
  date.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Jerusalem',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
const moneyToAgorot = (value: string) => Math.round(Number(value || 0) * 100);

export default function RecurrencesScreen() {
  const router = useRouter();
  const { user, loading } = useSession();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [businessSettings, setBusinessSettings] = useState<BusinessSettings>({
    name: '',
    defaultCalendarView: 'month',
    calendarSyncEnabled: false,
  });
  const [seriesList, setSeriesList] = useState<TripSeries[]>([]);
  const [expandedSeriesId, setExpandedSeriesId] = useState<string | null>(null);
  const [seriesOccurrences, setSeriesOccurrences] = useState<Trip[]>([]);
  const [loadingOccurrences, setLoadingOccurrences] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [seriesId, setSeriesId] = useState('');
  const [editingSeries, setEditingSeries] = useState<TripSeries | null>(null);
  const [editingOccurrence, setEditingOccurrence] = useState<Trip | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const recurrenceForm = useForm<RecurrenceFormValues>({
    resolver: zodResolver(recurrenceSchema),
    defaultValues: defaultRecurrenceForm(),
  });
  const {
    handleSubmit,
    reset,
    setValue,
    getValues,
    watch,
    formState: { errors: recurrenceErrors },
  } = recurrenceForm;
  const recurrenceValues = watch();
  const {
    editScope,
    scopeDate,
    frequency,
    interval,
    weekdays: selectedWeekdays,
    startDate,
    endDate,
    startTime,
    endTime,
    customerId,
    title,
    origin,
    destination,
    driverId,
    vehicleId,
    price,
    cost,
    notes,
  } = recurrenceValues;
  const setEditScope = (value: SeriesEditScope) =>
    setValue('editScope', value, { shouldDirty: true });
  const setScopeDate = (value: string) => setValue('scopeDate', value, { shouldDirty: true });
  const setFrequency = (value: RecurrenceFrequency) =>
    setValue('frequency', value, { shouldDirty: true });
  const setInterval = (value: string) => setValue('interval', value, { shouldDirty: true });
  const setSelectedWeekdays = (value: number[] | ((current: number[]) => number[])) =>
    setValue('weekdays', typeof value === 'function' ? value(getValues('weekdays')) : value, {
      shouldDirty: true,
    });
  const setStartDate = (value: string) => setValue('startDate', value, { shouldDirty: true });
  const setEndDate = (value: string) => setValue('endDate', value, { shouldDirty: true });
  const setStartTime = (value: string) => setValue('startTime', value, { shouldDirty: true });
  const setEndTime = (value: string) => setValue('endTime', value, { shouldDirty: true });
  const setCustomerId = (value: string) => setValue('customerId', value, { shouldDirty: true });
  const setTitle = (value: string) => setValue('title', value, { shouldDirty: true });
  const setOrigin = (value: string) => setValue('origin', value, { shouldDirty: true });
  const setDestination = (value: string) => setValue('destination', value, { shouldDirty: true });
  const setDriverId = (value: string) => setValue('driverId', value, { shouldDirty: true });
  const setVehicleId = (value: string) => setValue('vehicleId', value, { shouldDirty: true });
  const setPrice = (value: string) => setValue('price', value, { shouldDirty: true });
  const setCost = (value: string) => setValue('cost', value, { shouldDirty: true });
  const setNotes = (value: string) => setValue('notes', value, { shouldDirty: true });
  const [conflicts, setConflicts] = useState<TripAssignmentConflict[]>([]);
  const [conflictConfirmationRequired, setConflictConfirmationRequired] = useState(false);
  const [pendingConflictSeriesId, setPendingConflictSeriesId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<{ series: TripSeries; trip?: Trip } | null>(
    null,
  );
  const cancellationForm = useForm<CancellationValues>({
    resolver: zodResolver(cancellationSchema),
    defaultValues: { reason: '' },
  });
  const {
    control: cancellationControl,
    handleSubmit: handleCancellationSubmit,
    reset: resetCancellationForm,
    setValue: setCancellationValue,
    watch: watchCancellation,
    formState: { errors: cancellationErrors },
  } = cancellationForm;
  const cancelReason = watchCancellation('reason');
  const setCancelReason = (value: string) =>
    setCancellationValue('reason', value, { shouldDirty: true });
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
    const stopSettings = listenBusinessSettings(setBusinessSettings, (cause) =>
      setError(cause.message),
    );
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

  const recurrenceRule = useMemo(
    () => ({
      frequency,
      interval: Number(interval),
      weekdays: selectedWeekdays,
      startDate,
      endDate,
    }),
    [endDate, frequency, interval, selectedWeekdays, startDate],
  );
  const previewResult = useMemo(() => {
    try {
      return { dates: generateOccurrenceDates(recurrenceRule), error: '' };
    } catch (cause) {
      return { dates: [], error: cause instanceof Error ? cause.message : 'כלל החזרה אינו תקין' };
    }
  }, [recurrenceRule]);
  const activeCustomers = customers.filter((customer) => customer.isActive);
  const selectableCustomers = customers.filter(
    (customer) => customer.isActive || customer.id === customerId,
  );
  const selectedCustomer = customers.find((customer) => customer.id === customerId);

  const resetForm = () => {
    setSeriesId('');
    setEditingSeries(null);
    setEditingOccurrence(null);
    reset(defaultRecurrenceForm());
    setConflicts([]);
    setConflictConfirmationRequired(false);
    setPreviewOpen(false);
    setCustomerSearch('');
  };

  const openNewSeries = () => {
    resetForm();
    setSeriesId(createTripSeriesId());
    setError('');
    setNotice('');
    setFormOpen(true);
  };

  const makeTemplate = () => {
    if (!selectedCustomer || (!selectedCustomer.isActive && !editingSeries))
      throw new Error('יש לבחור לקוח פעיל');
    if (!title.trim()) throw new Error('יש להזין כותרת לנסיעה');
    if (
      Number(price) < 0 ||
      !Number.isFinite(Number(price)) ||
      Number(cost) < 0 ||
      !Number.isFinite(Number(cost))
    ) {
      throw new Error('יש לבדוק את הסכומים');
    }
    if (!Number.isSafeInteger(moneyToAgorot(price)) || !Number.isSafeInteger(moneyToAgorot(cost))) {
      throw new Error('הסכומים חורגים מהמגבלה המותרת');
    }
    const driver = drivers.find((item) => item.id === driverId);
    const vehicle = vehicles.find((item) => item.id === vehicleId);
    const assignmentUnchanged =
      editingOccurrence?.driverId === driverId && editingOccurrence?.vehicleId === vehicleId;
    if (!assignmentUnchanged) {
      if (driverId && (!driver || driver.status !== 'ACTIVE'))
        throw new Error('לא ניתן לשבץ נהג שאינו פעיל');
      if (
        vehicleId &&
        (!vehicle || vehicle.status === 'MAINTENANCE' || vehicle.status === 'OUT_OF_SERVICE')
      ) {
        throw new Error('לא ניתן לשבץ רכב שאינו זמין');
      }
      if (
        vehicle &&
        (vehicle.status === 'IN_USE' || vehicle.currentDriverId) &&
        vehicle.currentDriverId !== driverId
      ) {
        throw new Error('הרכב מוחזק כעת בידי נהג אחר');
      }
      if (driver?.currentAssignmentId && vehicleId && vehicle?.currentDriverId !== driver.id) {
        throw new Error('הנהג מחזיק ברכב אחר; יש לבחור את הרכב המשויך אליו');
      }
    }

    return {
      title: title.trim(),
      customerId: selectedCustomer.id,
      ...(origin.trim() ? { origin: origin.trim() } : {}),
      ...(destination.trim() ? { destination: destination.trim() } : {}),
      ...(driverId ? { driverId } : {}),
      ...(vehicleId ? { vehicleId } : {}),
      customerPriceAgorot: moneyToAgorot(price),
      driverCostAgorot: moneyToAgorot(cost),
      ...((businessSettings.defaultVatRateBasisPoints ??
        editingOccurrence?.vatRateBasisPoints ??
        editingSeries?.template.vatRateBasisPoints) === undefined
        ? {}
        : {
            vatRateBasisPoints:
              businessSettings.defaultVatRateBasisPoints ??
              editingOccurrence?.vatRateBasisPoints ??
              editingSeries?.template.vatRateBasisPoints,
          }),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
  };

  const makeSeriesInput = (): CreateTripSeriesInput => {
    const template = makeTemplate();
    if (!previewResult.dates.length || previewResult.error)
      throw new Error(previewResult.error || 'לא נוצרו מופעים לתאריכים שנבחרו');
    if (!parseJerusalemDateTime(startDate, startTime))
      throw new Error('יש להזין תאריך ושעת התחלה תקינים');
    return {
      ...recurrenceRule,
      weekdays: frequency === 'WEEKLY' || frequency === 'CUSTOM' ? selectedWeekdays : [],
      localStartTime: startTime,
      durationMinutes: durationBetweenTimes(startTime, endTime),
      template,
    };
  };

  const openEditOccurrence = (series: TripSeries, trip: Trip) => {
    setEditingSeries(series);
    setEditingOccurrence(trip);
    setSeriesId(series.id);
    reset({
      ...defaultRecurrenceForm(),
      editScope: 'THIS_OCCURRENCE',
      scopeDate: israelDateKey(trip.startAt),
      customerId: trip.customerId,
      title: trip.title,
      origin: trip.origin ?? '',
      destination: trip.destination ?? '',
      driverId: trip.driverId ?? '',
      vehicleId: trip.vehicleId ?? '',
      price: String(trip.customerPriceAgorot / 100),
      cost: String(trip.driverCostAgorot / 100),
      notes: trip.notes ?? '',
      startTime: israelTime(trip.startAt),
      endTime: israelTime(trip.endAt),
    });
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
        found.set(
          `${date}:${conflict.trip.id}:${conflict.vehicleConflict}:${conflict.driverConflict}`,
          conflict,
        );
      }
      known.push(candidate);
    }
    return { existingTrips, conflicts: [...found.values()] };
  };

  const persistSeries = async (allowConflicts = false) => {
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
          setError(
            `נשמרו או נמצאו ${cause.processedCount} מופעים לפני חפיפה בתאריך ${cause.failedDate}. אפשר לאשר ולהמשיך.`,
          );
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
  const saveSeries = (allowConflicts = false) =>
    handleSubmit(
      () => persistSeries(allowConflicts),
      () => setError(''),
    )();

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
          setError(
            `נשמרו או נבדקו ${cause.processedCount} מופעים; נמצאה חפיפה בתאריך ${cause.failedDate}.`,
          );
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

  const persistOccurrenceEdit = async (allowConflicts = false) => {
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
        {
          template: makeTemplate(),
          localStartTime: startTime,
          durationMinutes: durationBetweenTimes(startTime, endTime),
        },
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
  const saveOccurrenceEdit = (allowConflicts = false) =>
    handleSubmit(
      () => persistOccurrenceEdit(allowConflicts),
      () => setError(''),
    )();

  const openCancellation = (series: TripSeries, trip?: Trip) => {
    setCancelTarget({ series, trip });
    setCancelReason('');
    setError('');
  };

  const persistCancellation = async (values: CancellationValues) => {
    if (!cancelTarget) return;
    setCancelling(true);
    setError('');
    try {
      if (cancelTarget.trip) {
        await updateTripStatus(cancelTarget.trip.id, 'cancelled', seriesOccurrences, values.reason);
        setSeriesOccurrences(await getTripsForSeries(cancelTarget.series.id));
        setNotice('המופע בוטל ונשמרה סיבת הביטול');
      } else {
        const count = await cancelFutureTripSeriesOccurrences(
          cancelTarget.series.id,
          values.reason,
          seriesOccurrences,
        );
        setSeriesOccurrences(await getTripsForSeries(cancelTarget.series.id));
        setNotice(`הסדרה נעצרה; בוטלו ${count} נסיעות עתידיות`);
      }
      setCancelTarget(null);
      resetCancellationForm({ reason: '' });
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
  const confirmCancellation = () =>
    handleCancellationSubmit(persistCancellation, () => setError(''))();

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
      <PageHeader title="נסיעות חוזרות" description="ניהול סדרות נסיעה ותזמון מופעים" />
      <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center' }}>
        <YStack width="100%" maxWidth={920} gap="$4">
          <Card elevate padding="$4" gap="$3">
            <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$2">
              <H2>סדרות נסיעה</H2>
              <Button theme="blue" disabled={saving} onPress={openNewSeries}>
                ＋ סדרה חדשה
              </Button>
            </XStack>
            {notice ? <Paragraph color="$blue9">{notice}</Paragraph> : null}
            {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
            {seriesList.length === 0 ? (
              <Paragraph color="$gray10">אין סדרות נסיעה</Paragraph>
            ) : (
              seriesList.map((series) => (
                <YStack
                  key={series.id}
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
                    <YStack flex={1}>
                      <Paragraph fontWeight="700">
                        {series.template.title} ·{' '}
                        {customers.find((item) => item.id === series.template.customerId)?.name ??
                          series.template.customerName ??
                          'לקוח לא ידוע'}
                      </Paragraph>
                      <Paragraph color="$gray10">
                        {frequencyLabels[series.frequency]} · {series.startDate}–{series.endDate} ·{' '}
                        {series.isActive ? 'פעילה' : 'מושבתת'}
                      </Paragraph>
                    </YStack>
                    {series.isActive ? (
                      <Button
                        size="$2"
                        disabled={savingSeriesId === series.id}
                        onPress={() => resumeMaterialization(series)}
                      >
                        השלמת מופעים חסרים
                      </Button>
                    ) : null}
                    <Button
                      size="$2"
                      disabled={savingSeriesId === series.id}
                      onPress={() => toggleSeriesActive(series)}
                    >
                      {series.isActive ? 'השבתת סדרה' : 'הפעלת סדרה'}
                    </Button>
                    <Button size="$2" onPress={() => toggleOccurrences(series)}>
                      {expandedSeriesId === series.id ? 'הסתרת מופעים' : 'הצגת מופעים'}
                    </Button>
                    <Button size="$2" theme="red" onPress={() => openCancellation(series)}>
                      {series.isActive ? 'ביטול הסדרה והעתידיים' : 'המשך ביטול נסיעות עתידיות'}
                    </Button>
                  </XStack>
                  {pendingConflictSeriesId === series.id ? (
                    <Button
                      theme="blue"
                      disabled={savingSeriesId === series.id}
                      onPress={() => resumeMaterialization(series, true)}
                    >
                      אישור חפיפות והמשך
                    </Button>
                  ) : null}
                  {expandedSeriesId === series.id ? (
                    loadingOccurrences ? (
                      <Paragraph>טוען מופעים…</Paragraph>
                    ) : seriesOccurrences.length === 0 ? (
                      <Paragraph color="$gray10">עדיין לא נוצרו מופעים</Paragraph>
                    ) : (
                      seriesOccurrences.map((trip) => (
                        <XStack
                          key={trip.id}
                          justifyContent="space-between"
                          alignItems="center"
                          flexWrap="wrap"
                          gap="$2"
                          padding="$2"
                          backgroundColor="$gray1"
                        >
                          <YStack flex={1} minWidth={180}>
                            <Paragraph fontWeight="700">
                              {israelDateKey(trip.startAt)} · {israelTime(trip.startAt)} ·{' '}
                              {tripStatusLabels[trip.status]}
                            </Paragraph>
                            {trip.cancellationReason ? (
                              <Paragraph color="$gray10">
                                סיבת ביטול: {trip.cancellationReason}
                              </Paragraph>
                            ) : null}
                          </YStack>
                          <Button
                            size="$2"
                            disabled={trip.status === 'completed' || trip.status === 'cancelled'}
                            onPress={() => openEditOccurrence(series, trip)}
                          >
                            עריכה
                          </Button>
                          {trip.status !== 'completed' && trip.status !== 'cancelled' ? (
                            <Button
                              size="$2"
                              theme="red"
                              onPress={() => openCancellation(series, trip)}
                            >
                              ביטול מופע
                            </Button>
                          ) : null}
                        </XStack>
                      ))
                    )
                  ) : null}
                </YStack>
              ))
            )}
          </Card>

          {formOpen ? (
            <Card elevate padding="$4" gap="$3">
              <XStack justifyContent="space-between" alignItems="center">
                <H2>{editingOccurrence ? 'עריכת מופע בסדרה' : 'סדרה חדשה'}</H2>
                <Button
                  chromeless
                  disabled={saving}
                  onPress={() => {
                    setFormOpen(false);
                    resetForm();
                  }}
                >
                  סגירה
                </Button>
              </XStack>
              <Paragraph>לקוח</Paragraph>
              <RtlInput
                value={customerSearch}
                onChangeText={setCustomerSearch}
                placeholder="חיפוש לקוח"
                errorMessage={recurrenceErrors.customerId?.message}
              />
              {selectedCustomer ? (
                <Paragraph color="$gray10">נבחר: {selectedCustomer.name}</Paragraph>
              ) : null}
              {customerSearch.trim().length >= 2
                ? selectableCustomers
                    .filter((c) =>
                      c.name
                        .toLocaleLowerCase()
                        .includes(customerSearch.trim().toLocaleLowerCase()),
                    )
                    .map((c) => (
                      <Button
                        key={c.id}
                        size="$3"
                        theme={customerId === c.id ? 'blue' : 'alt1'}
                        onPress={() => setCustomerId(c.id)}
                      >
                        {customerId === c.id ? '✓ ' : ''}
                        {c.name}
                      </Button>
                    ))
                : null}
              <RtlInput
                value={title}
                onChangeText={setTitle}
                placeholder="כותרת הנסיעה"
                errorMessage={recurrenceErrors.title?.message}
              />
              {editingOccurrence ? (
                <YStack gap="$2" padding="$3" backgroundColor="$gray2">
                  <Paragraph fontWeight="700">היקף העדכון</Paragraph>
                  <XStack flexWrap="wrap" gap="$2">
                    {editScopeOptions.map((option) => (
                      <Button
                        key={option.value}
                        size="$2"
                        theme={editScope === option.value ? 'blue' : 'alt1'}
                        onPress={() => {
                          setEditScope(option.value);
                          setConflicts([]);
                          setConflictConfirmationRequired(false);
                        }}
                      >
                        {option.label}
                      </Button>
                    ))}
                  </XStack>
                  {editScope !== 'ENTIRE_SERIES' ? (
                    <YStack>
                      <Paragraph>תחילת ההחלה</Paragraph>
                      <RtlInput value={scopeDate} disabled placeholder="YYYY-MM-DD" />
                    </YStack>
                  ) : null}
                  <Paragraph>מופעים שהושלמו או בוטלו לא ישתנו.</Paragraph>
                </YStack>
              ) : (
                <>
                  <Paragraph>תדירות</Paragraph>
                  <XStack flexWrap="wrap" gap="$2">
                    {frequencies.map((value) => (
                      <Button
                        key={value}
                        size="$2"
                        theme={frequency === value ? 'blue' : 'alt1'}
                        onPress={() => setFrequency(value)}
                      >
                        {frequencyLabels[value]}
                      </Button>
                    ))}
                  </XStack>
                  <RtlInput
                    value={interval}
                    onChangeText={setInterval}
                    placeholder="כל כמה ימים או שבועות"
                    keyboardType="number-pad"
                    errorMessage={recurrenceErrors.interval?.message}
                  />
                  {frequency === 'WEEKLY' || frequency === 'CUSTOM' ? (
                    <YStack gap="$2">
                      <Paragraph>ימי פעילות (ראשון עד שבת)</Paragraph>
                      <XStack flexWrap="wrap" gap="$2">
                        {weekdays.map((label, index) => (
                          <Button
                            key={label}
                            size="$2"
                            theme={selectedWeekdays.includes(index) ? 'blue' : 'alt1'}
                            onPress={() =>
                              setSelectedWeekdays((current) =>
                                current.includes(index)
                                  ? current.filter((day) => day !== index)
                                  : [...current, index].sort(),
                              )
                            }
                          >
                            {label}
                          </Button>
                        ))}
                      </XStack>
                      {recurrenceErrors.weekdays?.message ? (
                        <Paragraph color="$red10" accessibilityRole="alert">
                          {recurrenceErrors.weekdays.message}
                        </Paragraph>
                      ) : null}
                    </YStack>
                  ) : null}
                  <DateRangePicker
                    startDate={startDate}
                    endDate={endDate}
                    startDateError={recurrenceErrors.startDate?.message}
                    endDateError={recurrenceErrors.endDate?.message}
                    onChange={(start, end) => {
                      setStartDate(start);
                      setEndDate(end);
                    }}
                  />
                </>
              )}
              <XStack gap="$2">
                <YStack flex={1}>
                  <DateTimeField
                    label="משעה"
                    date={startDate}
                    time={startTime}
                    mode="time"
                    onChange={(_, time) => setStartTime(time)}
                    errorMessage={recurrenceErrors.startTime?.message}
                  />
                </YStack>
                <YStack flex={1}>
                  <DateTimeField
                    label="עד שעה"
                    date={startDate}
                    time={endTime}
                    mode="time"
                    onChange={(_, time) => setEndTime(time)}
                    errorMessage={recurrenceErrors.endTime?.message}
                  />
                </YStack>
              </XStack>
              <XStack flexWrap="wrap" gap="$2">
                <YStack flex={1} minWidth={220}>
                  <Paragraph>רכב</Paragraph>
                  <XStack flexWrap="wrap" gap="$2">
                    {vehicles.map((vehicle) => (
                      <Button
                        key={vehicle.id}
                        size="$2"
                        disabled={
                          vehicle.status === 'MAINTENANCE' || vehicle.status === 'OUT_OF_SERVICE'
                        }
                        theme={vehicleId === vehicle.id ? 'blue' : 'alt1'}
                        onPress={() => setVehicleId(vehicle.id)}
                      >
                        {vehicle.name}
                      </Button>
                    ))}
                  </XStack>
                </YStack>
                <YStack flex={1} minWidth={220}>
                  <Paragraph>נהג</Paragraph>
                  <XStack flexWrap="wrap" gap="$2">
                    {drivers
                      .filter((driver) => driver.status === 'ACTIVE')
                      .map((driver) => (
                        <Button
                          key={driver.id}
                          size="$2"
                          theme={driverId === driver.id ? 'blue' : 'alt1'}
                          onPress={() => setDriverId(driver.id)}
                        >
                          {driver.fullName}
                        </Button>
                      ))}
                  </XStack>
                </YStack>
              </XStack>
              <XStack gap="$2">
                <YStack flex={1}>
                  <Paragraph>מחיר לפני מע״מ (₪)</Paragraph>
                  <RtlInput
                    value={price}
                    onChangeText={setPrice}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    errorMessage={recurrenceErrors.price?.message}
                  />
                </YStack>
                <YStack flex={1}>
                  <Paragraph>עלות נהג לפני מע״מ (₪)</Paragraph>
                  <RtlInput
                    value={cost}
                    onChangeText={setCost}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    errorMessage={recurrenceErrors.cost?.message}
                  />
                </YStack>
              </XStack>
              <RtlInput value={origin} onChangeText={setOrigin} placeholder="מוצא (לא חובה)" />
              <RtlInput
                value={destination}
                onChangeText={setDestination}
                placeholder="יעד (לא חובה)"
              />
              <RtlInput value={notes} onChangeText={setNotes} placeholder="הערות (לא חובה)" />
              {!editingOccurrence ? (
                <YStack padding="$3" gap="$2" backgroundColor="$gray2">
                  <Button
                    size="$3"
                    theme="alt1"
                    onPress={() => setPreviewOpen((open) => !open)}
                    accessibilityLabel="תצוגה מקדימה"
                  >
                    {previewOpen
                      ? 'הסתרת תצוגה מקדימה'
                      : `תצוגה מקדימה · ${previewResult.dates.length} נסיעות`}
                  </Button>
                  {previewOpen ? (
                    <YStack gap="$2">
                      {previewResult.error ? (
                        <Paragraph color="$red10">{previewResult.error}</Paragraph>
                      ) : null}
                      {previewResult.dates.slice(0, 8).map((date) => (
                        <Paragraph key={date}>
                          {date} · {startTime}–{endTime}
                        </Paragraph>
                      ))}
                      {previewResult.dates.length > 8 ? (
                        <Paragraph color="$gray10">
                          ועוד {previewResult.dates.length - 8} תאריכים
                        </Paragraph>
                      ) : null}
                      {!previewResult.error && previewResult.dates.length === 0 ? (
                        <Paragraph color="$gray10">אין מופעים להצגה</Paragraph>
                      ) : null}
                    </YStack>
                  ) : null}
                </YStack>
              ) : null}
              {conflictConfirmationRequired ? (
                <YStack padding="$3" gap="$2" backgroundColor="#fff4d6">
                  <Paragraph fontWeight="700">נמצאו חפיפות בשיבוץ</Paragraph>
                  {conflicts.map(({ trip, vehicleConflict, driverConflict }) => (
                    <Paragraph key={trip.id}>
                      {trip.title}: {vehicleConflict ? 'הרכב משובץ' : ''}
                      {vehicleConflict && driverConflict ? ' וגם ' : ''}
                      {driverConflict ? 'הנהג משובץ' : ''}
                    </Paragraph>
                  ))}
                  <Paragraph>
                    חלק מהמופעים עשויים כבר להישמר. אישור ימשיך את יצירת המופעים החסרים.
                  </Paragraph>
                  <Button
                    theme="blue"
                    onPress={() =>
                      editingOccurrence ? saveOccurrenceEdit(true) : saveSeries(true)
                    }
                    disabled={saving}
                  >
                    אישור חפיפות והמשך
                  </Button>
                </YStack>
              ) : null}
              {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
              <XStack gap="$2">
                <Button
                  theme="blue"
                  onPress={() =>
                    editingOccurrence ? saveOccurrenceEdit(false) : saveSeries(false)
                  }
                  disabled={saving || (!editingOccurrence && !previewResult.dates.length)}
                >
                  {saving ? 'שומר…' : editingOccurrence ? 'שמירת העדכון' : 'אישור ויצירת מופעים'}
                </Button>
                <Button
                  disabled={saving}
                  onPress={() => {
                    setFormOpen(false);
                    resetForm();
                  }}
                >
                  ביטול
                </Button>
              </XStack>
            </Card>
          ) : null}
        </YStack>
      </ScrollView>
      <Modal
        visible={Boolean(cancelTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!cancelling) setCancelTarget(null);
        }}
      >
        <YStack
          flex={1}
          backgroundColor="rgba(15,23,42,0.48)"
          alignItems="center"
          justifyContent="center"
          padding="$3"
        >
          <Card elevate padding="$4" gap="$3" width="100%" maxWidth={520}>
            <H2>{cancelTarget?.trip ? 'ביטול מופע' : 'ביטול סדרה ונסיעות עתידיות'}</H2>
            <Paragraph>
              {cancelTarget?.trip?.title ?? cancelTarget?.series.template.title}
            </Paragraph>
            <Paragraph>
              הנסיעות שכבר בוטלו או הושלמו יישארו בהיסטוריה. תשלומים קיימים לא יימחקו.
            </Paragraph>
            <RtlInput
              value={cancelReason}
              onChangeText={setCancelReason}
              placeholder="סיבת הביטול (חובה)"
              errorMessage={cancellationErrors.reason?.message}
            />
            <XStack gap="$2">
              <Button theme="red" disabled={cancelling} onPress={confirmCancellation}>
                {cancelling ? 'מבטל…' : 'אישור ביטול'}
              </Button>
              <Button
                disabled={cancelling}
                onPress={() => {
                  setCancelTarget(null);
                  setCancelReason('');
                }}
              >
                חזרה
              </Button>
            </XStack>
          </Card>
        </YStack>
      </Modal>
    </YStack>
  );
}
