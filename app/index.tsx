import { RtlInput } from '../src/ui/RtlInput';
import { useEffect, useMemo, useState } from 'react';
import { Image, Modal, Platform, ScrollView } from 'react-native';
import { Card, Paragraph, XStack, YStack } from 'tamagui';
import { Button } from '../src/ui/Button';
import { H1, H2 } from '../src/ui/Headings';
import { PageHeader } from '../src/ui/PageHeader';
import { FontAwesome } from '@expo/vector-icons';
import { firebaseConfigured } from '../src/lib/firebase';
import { useSession } from '../src/features/auth/useSession';
import { signInWithGoogle } from '../src/features/auth/googleSignIn';
import {
  createTrip,
  deleteTrip,
  editTrip,
  listenTrips,
  NewTrip,
  TripConflictError,
  updateTripStatus,
} from '../src/features/calendar/repository';
import {
  findTripAssignmentConflicts,
  TripAssignmentConflict,
} from '../src/features/calendar/conflicts';
import { createCustomer, listenCustomers, Customer } from '../src/features/customers/repository';
import { Driver, listenDrivers, listenVehicles, Vehicle } from '../src/features/fleet/repository';
import { Trip } from '../src/features/calendar/trip';
import { getIsraelCalendarMarkers } from '../src/features/calendar/israelCalendar';
import { getCalendarMarkerBackground } from '../src/features/calendar/calendarPresentation';
import {
  getCalendarDateRange,
  getCalendarViewDates,
  type CalendarView,
} from '../src/features/calendar/calendarViews';
import { OperationsCalendar } from '../src/features/calendar/OperationsCalendar';
import { parseJerusalemDateTime } from '../src/lib/dateTime';
import { jerusalemDateTimeFields } from '../src/lib/dateTime';
import { DateTimeField } from '../src/ui/DateTimeField';
import { listenBusinessSettings } from '../src/features/settings/repository';
import type { BusinessSettings } from '../src/features/settings/repository';
import { FormInput } from '../src/ui/FormInput';
import { useForm, useController } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

const localDate = (year: number, month: number, day: number) => new Date(year, month, day, 12);
const dateKey = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(date);
const dateFromKey = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return localDate(year, month - 1, day);
};
const moneyToAgorot = (value: string) => Math.round(Number(value || 0) * 100);
const tripFormSchema = z
  .object({
    title: z.string().trim().min(1, 'יש להזין כותרת לנסיעה'),
    customerId: z.string().min(1, 'יש לבחור לקוח פעיל'),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'יש לבחור תאריך התחלה תקין'),
    startTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'יש להזין שעת התחלה תקינה'),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'יש לבחור תאריך סיום תקין'),
    endTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'יש להזין שעת סיום תקינה'),
    vehicleId: z.string(),
    driverId: z.string(),
    origin: z.string(),
    destination: z.string(),
    price: z
      .string()
      .refine(
        (value) => value === '' || /^(?:\d+)(?:\.\d{1,2})?$/.test(value),
        'יש להזין סכום חיובי תקין',
      ),
    cost: z
      .string()
      .refine(
        (value) => value === '' || /^(?:\d+)(?:\.\d{1,2})?$/.test(value),
        'יש להזין סכום חיובי תקין',
      ),
    notes: z.string(),
  })
  .superRefine((values, context) => {
    const startAt = parseJerusalemDateTime(values.startDate, values.startTime);
    const endAt = parseJerusalemDateTime(values.endDate, values.endTime);
    if (!startAt)
      context.addIssue({
        code: 'custom',
        path: ['startDate'],
        message: 'יש לבחור מועד התחלה תקין',
      });
    if (!endAt)
      context.addIssue({ code: 'custom', path: ['endDate'], message: 'יש לבחור מועד סיום תקין' });
    if (startAt && endAt && endAt <= startAt) {
      context.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'מועד הסיום חייב להיות מאוחר ממועד ההתחלה',
      });
    }
  });
type TripFormValues = z.infer<typeof tripFormSchema>;
const emptyTripForm: TripFormValues = {
  title: '',
  customerId: '',
  startDate: dateKey(new Date()),
  startTime: '09:00',
  endDate: dateKey(new Date()),
  endTime: '10:00',
  vehicleId: '',
  driverId: '',
  origin: '',
  destination: '',
  price: '',
  cost: '',
  notes: '',
};
const inlineCustomerSchema = z.object({
  name: z.string().trim().min(1, 'יש להזין שם לקוח'),
  phone: z.string(),
});
type InlineCustomerValues = z.infer<typeof inlineCustomerSchema>;

export default function Home() {
  const { user, loading } = useSession();
  const [error, setError] = useState('');
  const [tripFormError, setTripFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [calendarView, setCalendarView] = useState<CalendarView>('month');
  const [customerFilter, setCustomerFilter] = useState('');
  const [driverFilter, setDriverFilter] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [trips, setTrips] = useState<Trip[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [businessSettings, setBusinessSettings] = useState<BusinessSettings>({
    name: '',
    defaultCalendarView: 'month',
    calendarSyncEnabled: false,
  });
  const [statusFilter, setStatusFilter] = useState<Trip['status'] | 'all'>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [activeTrip, setActiveTrip] = useState<Trip | null>(null);
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [driverSearch, setDriverSearch] = useState('');
  const tripForm = useForm<TripFormValues>({
    resolver: zodResolver(tripFormSchema),
    defaultValues: emptyTripForm,
  });
  const {
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors: tripErrors },
  } = tripForm;
  const tripValues = watch();
  const {
    title,
    customerId,
    startDate,
    startTime,
    endDate,
    endTime,
    vehicleId,
    driverId,
    origin,
    destination,
    price,
    cost,
    notes,
  } = tripValues;
  const setTitle = (value: string) => setValue('title', value, { shouldDirty: true });
  const setCustomerId = (value: string) => setValue('customerId', value, { shouldDirty: true });
  const setStartTime = (value: string) => setValue('startTime', value, { shouldDirty: true });
  const setEndTime = (value: string) => setValue('endTime', value, { shouldDirty: true });
  const setVehicleId = (value: string) => setValue('vehicleId', value, { shouldDirty: true });
  const setDriverId = (value: string) => setValue('driverId', value, { shouldDirty: true });
  const setOrigin = (value: string) => setValue('origin', value, { shouldDirty: true });
  const setDestination = (value: string) => setValue('destination', value, { shouldDirty: true });
  const setPrice = (value: string) => setValue('price', value, { shouldDirty: true });
  const setCost = (value: string) => setValue('cost', value, { shouldDirty: true });
  const setNotes = (value: string) => setValue('notes', value, { shouldDirty: true });
  const customerField = useController({ control, name: 'customerId' }).field;
  const vehicleField = useController({ control, name: 'vehicleId' }).field;
  const driverField = useController({ control, name: 'driverId' }).field;
  const inlineCustomerForm = useForm<InlineCustomerValues>({
    resolver: zodResolver(inlineCustomerSchema),
    defaultValues: { name: '', phone: '' },
  });
  const {
    control: inlineCustomerControl,
    handleSubmit: handleInlineCustomerSubmit,
    reset: resetInlineCustomer,
    formState: { errors: inlineCustomerErrors },
  } = inlineCustomerForm;
  const inlineCustomerName = useController({ control: inlineCustomerControl, name: 'name' }).field;
  const inlineCustomerPhone = useController({
    control: inlineCustomerControl,
    name: 'phone',
  }).field;
  const newCustomer = inlineCustomerName.value;
  const phone = inlineCustomerPhone.value;
  const setNewCustomer = inlineCustomerName.onChange;
  const setPhone = inlineCustomerPhone.onChange;
  const [assignmentConflicts, setAssignmentConflicts] = useState<TripAssignmentConflict[]>([]);
  const [conflictConfirmationRequired, setConflictConfirmationRequired] = useState(false);
  const [conflictNotice, setConflictNotice] = useState('');
  const [editingVatRateBasisPoints, setEditingVatRateBasisPoints] = useState<number | undefined>();
  const [saving, setSaving] = useState(false);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const selectedKey = dateKey(selectedDate);
  const calendarRangeKeys = useMemo(
    () => getCalendarDateRange(calendarView, selectedKey),
    [calendarView, selectedKey],
  );
  const visibleDates = useMemo(
    () => getCalendarViewDates(calendarView, selectedKey),
    [calendarView, selectedKey],
  );
  const calendarRange = useMemo(() => {
    const start = parseJerusalemDateTime(calendarRangeKeys.startDate, '00:00');
    const end = parseJerusalemDateTime(calendarRangeKeys.endExclusiveDate, '00:00');
    return start && end ? { start, end } : null;
  }, [calendarRangeKeys.endExclusiveDate, calendarRangeKeys.startDate]);
  useEffect(() => {
    if (!user) return;
    return listenCustomers(setCustomers, (e) => setError(e.message));
  }, [user]);
  useEffect(() => {
    if (!user) return;
    const stopVehicles = listenVehicles(setVehicles, (e) => setError(e.message));
    const stopDrivers = listenDrivers(setDrivers, (e) => setError(e.message));
    const stopSettings = listenBusinessSettings(setBusinessSettings, (e) => setError(e.message));
    return () => {
      stopVehicles();
      stopDrivers();
      stopSettings();
    };
  }, [user]);
  useEffect(() => {
    if (!user) {
      setTrips([]);
      setLoadingTrips(false);
      return;
    }
    if (!calendarRange) {
      setTrips([]);
      setLoadingTrips(false);
      setError('טווח התאריכים ביומן אינו תקין');
      return;
    }
    setLoadingTrips(true);
    return listenTrips(
      calendarRange.start,
      calendarRange.end,
      (items) => {
        setTrips(items);
        setLoadingTrips(false);
      },
      (cause) => {
        setError(cause.message);
        setLoadingTrips(false);
      },
    );
  }, [user, calendarRange]);
  const filteredTrips = useMemo(() => {
    const includes = (value: string, query: string) =>
      !query.trim() ||
      value.toLocaleLowerCase('he-IL').includes(query.trim().toLocaleLowerCase('he-IL'));
    return trips.filter((trip) => {
      const driverName = drivers.find((driver) => driver.id === trip.driverId)?.fullName ?? '';
      const vehicle = vehicles.find((item) => item.id === trip.vehicleId);
      const vehicleName = vehicle ? `${vehicle.name} ${vehicle.registrationNumber}` : '';
      const customerName =
        customers.find((item) => item.id === trip.customerId)?.name ?? trip.customerName ?? '';
      return (
        includes(customerName, customerFilter) &&
        includes(driverName, driverFilter) &&
        includes(vehicleName, vehicleFilter)
      );
    });
  }, [customerFilter, customers, driverFilter, drivers, trips, vehicleFilter, vehicles]);
  const tripDays = useMemo(() => {
    const map = new Map<string, Trip[]>();
    for (const trip of filteredTrips) {
      const key = dateKey(trip.startAt);
      map.set(key, [...(map.get(key) ?? []), trip]);
    }
    return map;
  }, [filteredTrips]);
  const israelMarkers = useMemo(
    () => getIsraelCalendarMarkers(calendarRangeKeys.startDate, calendarRangeKeys.endExclusiveDate),
    [calendarRangeKeys.endExclusiveDate, calendarRangeKeys.startDate],
  );
  const activeCustomers = customers.filter((customer) => customer.isActive);
  const customerNames = useMemo(
    () => new Map(customers.map((customer) => [customer.id, customer.name])),
    [customers],
  );
  const monthTrips = tripDays.get(selectedKey) ?? [];
  const selectedMarker = israelMarkers[selectedKey];
  const visibleTrips =
    statusFilter === 'all' ? monthTrips : monthTrips.filter((trip) => trip.status === statusFilter);
  const changeCalendarView = (view: CalendarView) => setCalendarView(view);
  const shiftCalendar = (amount: number) => {
    if (calendarView === 'month') {
      setSelectedDate(
        new Date(selectedDate.getFullYear(), selectedDate.getMonth() + amount, 1, 12),
      );
      return;
    }
    const nextDate = new Date(selectedDate);
    nextDate.setDate(nextDate.getDate() + amount * (calendarView === 'week' ? 7 : 1));
    setSelectedDate(nextDate);
  };
  const goToToday = () => setSelectedDate(new Date());
  const changeTripStatus = async (status: Trip['status']) => {
    if (!activeTrip) return;
    setSaving(true);
    setError('');
    try {
      await updateTripStatus(activeTrip.id, status, trips);
      setActiveTrip(null);
      setNotice('סטטוס הנסיעה עודכן');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'עדכון הנסיעה נכשל');
    } finally {
      setSaving(false);
    }
  };
  const removeTrip = async () => {
    if (!activeTrip || activeTrip.status !== 'cancelled') return;
    if (typeof window !== 'undefined' && window.confirm(`להסיר את הנסיעה ${activeTrip.title}?`)) {
      setSaving(true);
      setError('');
      try {
        await deleteTrip(activeTrip.id, trips);
        setActiveTrip(null);
        setNotice('הנסיעה הוסרה');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'הסרת הנסיעה נכשלה');
      } finally {
        setSaving(false);
      }
    }
  };
  const openEditTrip = () => {
    if (!activeTrip) return;
    reset({
      title: activeTrip.title,
      customerId: activeTrip.customerId,
      startDate: jerusalemDateTimeFields(activeTrip.startAt).date,
      startTime: activeTrip.startAt.toLocaleTimeString('en-GB', {
        timeZone: 'Asia/Jerusalem',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
      endTime: activeTrip.endAt.toLocaleTimeString('en-GB', {
        timeZone: 'Asia/Jerusalem',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
      endDate: jerusalemDateTimeFields(activeTrip.endAt).date,
      origin: activeTrip.origin ?? '',
      destination: activeTrip.destination ?? '',
      price: String(activeTrip.customerPriceAgorot / 100),
      cost: String(activeTrip.driverCostAgorot / 100),
      notes: activeTrip.notes ?? '',
      vehicleId: activeTrip.vehicleId ?? '',
      driverId: activeTrip.driverId ?? '',
    });
    setEditingVatRateBasisPoints(activeTrip.vatRateBasisPoints);
    setAssignmentConflicts([]);
    setConflictConfirmationRequired(false);
    setConflictNotice('');
    setSelectedDate(activeTrip.startAt);
    setEditingTripId(activeTrip.id);
    setActiveTrip(null);
    setFormOpen(true);
  };
  const resetTripForm = () => {
    reset(emptyTripForm);
    setAssignmentConflicts([]);
    setConflictConfirmationRequired(false);
    setConflictNotice('');
    setEditingVatRateBasisPoints(undefined);
  };
  const persistTrip = async (values: TripFormValues, confirmConflicts = false) => {
    const customer = customers.find((item) => item.id === values.customerId);
    if (!customer || (!customer.isActive && !editingTripId)) {
      setTripFormError('יש לבחור לקוח פעיל');
      return;
    }
    const startAt = parseJerusalemDateTime(values.startDate, values.startTime);
    const endAt = parseJerusalemDateTime(values.endDate, values.endTime);
    if (!startAt || !endAt || endAt <= startAt) {
      setTripFormError('יש לבדוק את השעות');
      return;
    }
    const vehicle = vehicles.find((item) => item.id === values.vehicleId);
    const driver = drivers.find((item) => item.id === values.driverId);
    if (values.vehicleId && !vehicle) {
      setTripFormError('הרכב שנבחר אינו זמין');
      return;
    }
    if (values.driverId && !driver) {
      setTripFormError('הנהג שנבחר אינו זמין');
      return;
    }
    if (driver && driver.status !== 'ACTIVE') {
      setTripFormError('לא ניתן לשבץ נהג שאינו פעיל');
      return;
    }
    if (vehicle && (vehicle.status === 'MAINTENANCE' || vehicle.status === 'OUT_OF_SERVICE')) {
      setTripFormError('לא ניתן לשבץ רכב שאינו זמין');
      return;
    }
    if (
      vehicle &&
      (vehicle.status === 'IN_USE' || vehicle.currentDriverId) &&
      vehicle.currentDriverId !== values.driverId
    ) {
      setTripFormError('הרכב מוחזק כעת בידי נהג אחר');
      return;
    }
    if (driver?.currentAssignmentId && values.vehicleId && vehicle?.currentDriverId !== driver.id) {
      setTripFormError('הנהג מחזיק ברכב אחר; יש לבחור את הרכב המשויך אליו');
      return;
    }
    const tripData: NewTrip = {
      title: values.title.trim(),
      customerId: values.customerId,
      startAt,
      endAt,
      vehicleId: values.vehicleId || undefined,
      driverId: values.driverId || undefined,
      origin: values.origin.trim() || undefined,
      destination: values.destination.trim() || undefined,
      customerPriceAgorot: moneyToAgorot(values.price),
      driverCostAgorot: moneyToAgorot(values.cost),
      ...(businessSettings.defaultVatRateBasisPoints !== undefined ||
      editingVatRateBasisPoints !== undefined
        ? {
            vatRateBasisPoints:
              businessSettings.defaultVatRateBasisPoints ?? editingVatRateBasisPoints,
          }
        : {}),
      notes: values.notes.trim() || undefined,
    };
    const conflicts = findTripAssignmentConflicts(trips, tripData, editingTripId ?? undefined);
    setAssignmentConflicts(conflicts);
    if (conflicts.length > 0 && !confirmConflicts) {
      setConflictConfirmationRequired(true);
      setConflictNotice('');
      setTripFormError('');
      return;
    }
    setSaving(true);
    setTripFormError('');
    try {
      const options = { knownTrips: trips, allowConflicts: confirmConflicts };
      if (editingTripId) {
        await editTrip(editingTripId, tripData, options);
        setEditingTripId(null);
      } else await createTrip(tripData, options);
      setFormOpen(false);
      resetTripForm();
      setNotice('הנסיעה נשמרה ביומן');
    } catch (e) {
      if (e instanceof TripConflictError) {
        setAssignmentConflicts(
          findTripAssignmentConflicts(trips, tripData, editingTripId ?? undefined),
        );
        setConflictConfirmationRequired(true);
        setConflictNotice('נמצאה חפיפה שנשמרה במקביל. יש לבדוק ולאשר את השיבוץ.');
      } else {
        setTripFormError(e instanceof Error ? e.message : 'שמירת הנסיעה נכשלה');
      }
    } finally {
      setSaving(false);
    }
  };
  const runSaveTrip = (confirmConflicts: boolean) =>
    handleSubmit(
      (values) => persistTrip(values, confirmConflicts),
      () => setTripFormError(''),
    )();
  const saveTrip = (confirmConflicts = false) => runSaveTrip(confirmConflicts);
  const persistCustomer = async (values: InlineCustomerValues) => {
    setSaving(true);
    setError('');
    try {
      const ref = await createCustomer({ name: values.name, phone: values.phone.trim() });
      setValue('customerId', ref.id);
      resetInlineCustomer({ name: '', phone: '' });
      setCustomerOpen(false);
      setNotice('הלקוח נוסף');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'שמירת הלקוח נכשלה');
    } finally {
      setSaving(false);
    }
  };
  const runSaveCustomer = () =>
    handleInlineCustomerSubmit(persistCustomer, (validationErrors) =>
      setError(
        Object.values(validationErrors).find((issue) => issue?.message)?.message ??
          'יש לבדוק את פרטי הלקוח',
      ),
    )();
  const saveCustomer = runSaveCustomer;
  if (!firebaseConfigured)
    return (
      <YStack
        flex={1}
        alignItems="center"
        justifyContent="center"
        padding="$5"
        backgroundColor="$gray1"
      >
        <Card elevate padding="$5" maxWidth={520} gap="$3">
          <H1>הגדרת המערכת</H1>
          <Paragraph>יש להגדיר את פרטי Firebase בקובץ ‎.env‎.</Paragraph>
        </Card>
      </YStack>
    );
  if (loading)
    return (
      <YStack flex={1} alignItems="center" justifyContent="center">
        <Paragraph>טוען…</Paragraph>
      </YStack>
    );
  if (!user)
    return (
      <YStack
        flex={1}
        alignItems="center"
        justifyContent="center"
        padding="$4"
        backgroundColor="$gray1"
      >
        <Card elevate padding="$5" gap="$4" maxWidth={420} width="100%">
          <Image
            accessibilityLabel="Dispatch Ops"
            source={require('../assets/branding/app-icon.png')}
            resizeMode="contain"
            style={{ width: 132, height: 132, alignSelf: 'center' }}
          />
          <H1 textAlign="center">ניהול הסעות</H1>
          <Paragraph textAlign="center">יומן תפעולי לניהול הנסיעות והצי</Paragraph>
          <Button
            theme="blue"
            onPress={async () => {
              try {
                setError('');
                await signInWithGoogle();
              } catch (e) {
                setError(e instanceof Error ? e.message : 'ההתחברות נכשלה');
              }
            }}
          >
            התחברות באמצעות Google
          </Button>
          {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
        </Card>
      </YStack>
    );
  return (
    <YStack flex={1} backgroundColor="$gray1">
      <PageHeader
        title="יומן תפעולי"
        actions={
          <XStack alignItems="center" gap="$3" direction="ltr">
            {user.photoURL ? (
              <Image
                accessibilityLabel="תמונת הפרופיל"
                source={{ uri: user.photoURL }}
                style={{ width: 32, height: 32, borderRadius: 16 }}
              />
            ) : (
              <FontAwesome name="user-circle" size={32} color="#748398" />
            )}
            <Paragraph>{user.displayName ?? user.email}</Paragraph>
          </XStack>
        }
      />
      <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center' }}>
        <YStack width="100%" maxWidth={920} gap="$4">
          <OperationsCalendar
            view={calendarView}
            selectedDateKey={selectedKey}
            visibleDates={visibleDates}
            tripsByDay={tripDays}
            markers={israelMarkers}
            statusFilter={statusFilter}
            customerFilter={customerFilter}
            customerNames={customerNames}
            driverFilter={driverFilter}
            vehicleFilter={vehicleFilter}
            loading={loadingTrips}
            error={error}
            notice={notice}
            onViewChange={changeCalendarView}
            onShift={shiftCalendar}
            onToday={goToToday}
            onSelectDate={(key) => setSelectedDate(dateFromKey(key))}
            onSelectTrip={setActiveTrip}
            onStatusFilterChange={setStatusFilter}
            onCustomerFilterChange={setCustomerFilter}
            onDriverFilterChange={setDriverFilter}
            onVehicleFilterChange={setVehicleFilter}
          />
          {calendarView === 'month' ? (
            <Card
              elevate
              padding="$4"
              gap="$3"
              backgroundColor={getCalendarMarkerBackground(selectedMarker) ?? '$gray3'}
            >
              <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$2">
                <H2>
                  {selectedDate.toLocaleDateString('he-IL', {
                    timeZone: 'Asia/Jerusalem',
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  })}
                </H2>
                <Button
                  theme="blue"
                  onPress={() => {
                    setEditingTripId(null);
                    resetTripForm();
                    setTripFormError('');
                    setFormOpen(!formOpen);
                  }}
                >
                  + נסיעה חדשה
                </Button>
              </XStack>
              {selectedMarker?.holidayNames.length ? (
                <Paragraph color="$gray12">
                  {selectedMarker.holidayNames.join(' \u00b7 ')}
                </Paragraph>
              ) : selectedMarker?.isShabbat ? (
                <Paragraph color="$gray12">{'\u05e9\u05d1\u05ea'}</Paragraph>
              ) : null}
              {notice ? <Paragraph color="$blue9">{notice}</Paragraph> : null}
              {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
              {monthTrips.length === 0 ? (
                <Paragraph color="$gray10">אין נסיעות מתוכננות ליום זה</Paragraph>
              ) : visibleTrips.length === 0 ? (
                <Paragraph color="$gray10">אין נסיעות בסטטוס הזה</Paragraph>
              ) : (
                visibleTrips.map((t) => (
                  <XStack
                    key={t.id}
                    justifyContent="space-between"
                    alignItems="center"
                    padding="$3"
                    borderBottomWidth={1}
                    borderColor="$gray4"
                    onPress={() => setActiveTrip(t)}
                  >
                    <YStack>
                      <Paragraph fontWeight="700">{t.title}</Paragraph>
                      <Paragraph color="$gray10">
                        {customerNames.get(t.customerId) ?? t.customerName ?? 'לקוח לא ידוע'} ·{' '}
                        {(
                          {
                            planned: 'מתוכננת',
                            confirmed: 'מאושרת',
                            in_progress: 'בביצוע',
                            completed: 'הושלמה',
                            cancelled: 'בוטלה',
                          } as Record<string, string>
                        )[t.status] ?? 'מתוכננת'}
                        {t.origin || t.destination
                          ? ` · ${t.origin ?? ''}${t.destination ? ` ← ${t.destination}` : ''}`
                          : ''}
                      </Paragraph>
                    </YStack>
                    <Paragraph>
                      {t.startAt.toLocaleTimeString('he-IL', {
                        timeZone: 'Asia/Jerusalem',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      –
                      {t.endAt.toLocaleTimeString('he-IL', {
                        timeZone: 'Asia/Jerusalem',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Paragraph>
                  </XStack>
                ))
              )}
            </Card>
          ) : null}
          {formOpen ? (
            <Modal
              visible
              transparent
              animationType="fade"
              onRequestClose={() => setFormOpen(false)}
            >
              <YStack
                flex={1}
                backgroundColor="rgba(15,23,42,0.48)"
                alignItems="center"
                justifyContent="center"
                padding="$3"
              >
                <ScrollView
                  style={{ width: '100%', maxWidth: 600, maxHeight: '92%' }}
                  contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
                  keyboardShouldPersistTaps="handled"
                >
                  <Card elevate padding="$4" gap="$3" width="100%">
                    <XStack justifyContent="space-between" alignItems="center">
                      <H2>נסיעה חדשה</H2>
                      <Button chromeless onPress={() => setFormOpen(false)}>
                        סגירה
                      </Button>
                    </XStack>
                    <Paragraph>כותרת</Paragraph>
                    <RtlInput
                      value={title}
                      onChangeText={setTitle}
                      placeholder="למשל: הסעה לשדה התעופה"
                      errorMessage={tripErrors.title?.message}
                    />
                    {tripFormError ? <Paragraph color="$red10">{tripFormError}</Paragraph> : null}
                    <Paragraph>לקוח</Paragraph>
                    <RtlInput
                      value={customerSearch}
                      onChangeText={setCustomerSearch}
                      placeholder="חיפוש לקוח"
                      errorMessage={tripErrors.customerId?.message}
                    />
                    {customerSearch.trim().length >= 2
                      ? activeCustomers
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
                    <Button chromeless onPress={() => setCustomerOpen(!customerOpen)}>
                      {customerOpen ? 'סגירה' : '＋ הוספת לקוח'}
                    </Button>
                    {customerOpen ? (
                      <YStack gap="$2">
                        <RtlInput
                          value={newCustomer}
                          onChangeText={setNewCustomer}
                          placeholder="שם הלקוח"
                          errorMessage={inlineCustomerErrors.name?.message}
                        />
                        <RtlInput
                          value={phone}
                          onChangeText={setPhone}
                          placeholder="טלפון"
                          keyboardType="phone-pad"
                          errorMessage={inlineCustomerErrors.phone?.message}
                        />
                        <Button onPress={saveCustomer} disabled={saving}>
                          שמירת לקוח
                        </Button>
                      </YStack>
                    ) : null}
                    <Paragraph>רכב (לא חובה)</Paragraph>
                    <XStack flexWrap="wrap" gap="$2">
                      {vehicles.map((vehicle) => (
                        <Button
                          key={vehicle.id}
                          size="$2"
                          disabled={
                            vehicle.status === 'MAINTENANCE' || vehicle.status === 'OUT_OF_SERVICE'
                          }
                          theme={vehicleId === vehicle.id ? 'blue' : 'alt1'}
                          onPress={() => setVehicleId(vehicleId === vehicle.id ? '' : vehicle.id)}
                        >
                          {vehicle.name} · {vehicle.registrationNumber}
                          {vehicle.status === 'IN_USE'
                            ? ` · אצל ${drivers.find((driver) => driver.id === vehicle.currentDriverId)?.fullName ?? 'נהג אחר'}`
                            : ''}
                        </Button>
                      ))}
                    </XStack>
                    <Paragraph>נהג (לא חובה)</Paragraph>
                    <XStack flexWrap="wrap" gap="$2">
                      {drivers
                        .filter((driver) => driver.status === 'ACTIVE')
                        .map((driver) => (
                          <Button
                            key={driver.id}
                            size="$2"
                            theme={driverId === driver.id ? 'blue' : 'alt1'}
                            onPress={() => setDriverId(driverId === driver.id ? '' : driver.id)}
                          >
                            {driver.fullName}
                            {driver.currentAssignmentId ? ' · מחזיק ברכב' : ''}
                          </Button>
                        ))}
                    </XStack>
                    <DateTimeField
                      label="מועד התחלה"
                      date={startDate}
                      time={startTime}
                      onChange={(date, time) => {
                        setValue('startDate', date, { shouldDirty: true });
                        setStartTime(time);
                      }}
                      errorMessage={tripErrors.startDate?.message ?? tripErrors.startTime?.message}
                    />
                    <DateTimeField
                      label="מועד סיום"
                      date={endDate}
                      time={endTime}
                      onChange={(date, time) => {
                        setValue('endDate', date, { shouldDirty: true });
                        setEndTime(time);
                      }}
                      errorMessage={tripErrors.endDate?.message ?? tripErrors.endTime?.message}
                    />
                    <RtlInput value={origin} onChangeText={setOrigin} placeholder="מוצא" />
                    <RtlInput value={destination} onChangeText={setDestination} placeholder="יעד" />
                    <XStack gap="$2">
                      <YStack flex={1}>
                        <Paragraph>מחיר לפני מע״מ (₪)</Paragraph>
                        <RtlInput
                          value={price}
                          onChangeText={setPrice}
                          keyboardType="decimal-pad"
                          placeholder="0"
                          errorMessage={tripErrors.price?.message}
                        />
                      </YStack>
                      <YStack flex={1}>
                        <Paragraph>עלות נהג לפני מע״מ (₪)</Paragraph>
                        <RtlInput
                          value={cost}
                          onChangeText={setCost}
                          keyboardType="decimal-pad"
                          placeholder="0"
                          errorMessage={tripErrors.cost?.message}
                        />
                      </YStack>
                    </XStack>
                    <RtlInput value={notes} onChangeText={setNotes} placeholder="הערות" />
                    {conflictConfirmationRequired ? (
                      <YStack padding="$3" gap="$2" backgroundColor="#fff4d6">
                        <Paragraph fontWeight="700">נמצאה חפיפה בשיבוץ</Paragraph>
                        {conflictNotice ? <Paragraph>{conflictNotice}</Paragraph> : null}
                        {assignmentConflicts.map(({ trip, vehicleConflict, driverConflict }) => (
                          <Paragraph key={trip.id}>
                            {trip.title}: {vehicleConflict ? 'הרכב משובץ' : ''}
                            {vehicleConflict && driverConflict ? ' וגם ' : ''}
                            {driverConflict ? 'הנהג משובץ' : ''}
                          </Paragraph>
                        ))}
                        <XStack gap="$2">
                          <Button
                            onPress={() => {
                              setConflictConfirmationRequired(false);
                              setConflictNotice('');
                              setAssignmentConflicts([]);
                            }}
                          >
                            חזרה לעריכה
                          </Button>
                          <Button theme="blue" onPress={() => saveTrip(true)} disabled={saving}>
                            שמירה למרות האזהרה
                          </Button>
                        </XStack>
                      </YStack>
                    ) : null}
                    <XStack gap="$2">
                      <Button theme="blue" onPress={() => saveTrip(false)} disabled={saving}>
                        {saving ? 'שומר…' : 'שמירת נסיעה'}
                      </Button>
                      <Button onPress={() => setFormOpen(false)}>ביטול</Button>
                    </XStack>
                  </Card>
                </ScrollView>
              </YStack>
            </Modal>
          ) : null}
          {activeTrip ? (
            <Modal
              visible
              transparent
              animationType="fade"
              onRequestClose={() => setActiveTrip(null)}
            >
              <YStack
                flex={1}
                backgroundColor="rgba(15,23,42,0.48)"
                alignItems="center"
                justifyContent="center"
                padding="$3"
              >
                <Card elevate padding="$4" gap="$3" width="100%" maxWidth={520}>
                  <XStack justifyContent="space-between" alignItems="center">
                    <H2>פרטי נסיעה</H2>
                    <Button chromeless onPress={() => setActiveTrip(null)}>
                      סגירה
                    </Button>
                  </XStack>
                  <H2>{activeTrip.title}</H2>
                  <Paragraph>
                    {customerNames.get(activeTrip.customerId) ??
                      activeTrip.customerName ??
                      'לקוח לא ידוע'}
                  </Paragraph>
                  {activeTrip.vehicleId ? (
                    <Paragraph>
                      רכב:{' '}
                      {vehicles.find((vehicle) => vehicle.id === activeTrip.vehicleId)?.name ??
                        'לא ידוע'}
                    </Paragraph>
                  ) : null}
                  {activeTrip.driverId ? (
                    <Paragraph>
                      נהג:{' '}
                      {drivers.find((driver) => driver.id === activeTrip.driverId)?.fullName ??
                        'לא ידוע'}
                    </Paragraph>
                  ) : null}
                  <Paragraph>
                    {activeTrip.startAt.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' })}{' '}
                    ·{' '}
                    {activeTrip.startAt.toLocaleTimeString('he-IL', {
                      timeZone: 'Asia/Jerusalem',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    –
                    {activeTrip.endAt.toLocaleTimeString('he-IL', {
                      timeZone: 'Asia/Jerusalem',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Paragraph>
                  {activeTrip.origin || activeTrip.destination ? (
                    <Paragraph>
                      {activeTrip.origin ?? 'לא צוין מוצא'} ←{' '}
                      {activeTrip.destination ?? 'לא צוין יעד'}
                    </Paragraph>
                  ) : null}
                  <Paragraph>
                    מחיר: ₪{(activeTrip.customerPriceAgorot / 100).toFixed(2)} · עלות: ₪
                    {(activeTrip.driverCostAgorot / 100).toFixed(2)}
                  </Paragraph>
                  {activeTrip.notes ? <Paragraph>{activeTrip.notes}</Paragraph> : null}
                  <Paragraph>
                    סטטוס:{' '}
                    {(
                      {
                        planned: 'מתוכננת',
                        confirmed: 'מאושרת',
                        in_progress: 'בביצוע',
                        completed: 'הושלמה',
                        cancelled: 'בוטלה',
                      } as Record<string, string>
                    )[activeTrip.status] ?? 'מתוכננת'}
                  </Paragraph>
                  {activeTrip.status !== 'completed' && activeTrip.status !== 'cancelled' ? (
                    <Button onPress={openEditTrip}>עריכת נסיעה</Button>
                  ) : null}
                  <XStack flexWrap="wrap" gap="$2">
                    {activeTrip.status === 'planned' ? (
                      <Button onPress={() => changeTripStatus('confirmed')} disabled={saving}>
                        אישור נסיעה
                      </Button>
                    ) : null}
                    {activeTrip.status === 'confirmed' ? (
                      <Button onPress={() => changeTripStatus('in_progress')} disabled={saving}>
                        התחלת ביצוע
                      </Button>
                    ) : null}
                    {activeTrip.status === 'in_progress' ? (
                      <Button
                        theme="blue"
                        onPress={() => changeTripStatus('completed')}
                        disabled={saving}
                      >
                        סיום נסיעה
                      </Button>
                    ) : null}
                    {activeTrip.status !== 'completed' && activeTrip.status !== 'cancelled' ? (
                      <Button onPress={() => changeTripStatus('cancelled')} disabled={saving}>
                        ביטול נסיעה
                      </Button>
                    ) : null}
                    {activeTrip.status === 'cancelled' ? (
                      <Button theme="red" onPress={() => void removeTrip()} disabled={saving}>
                        הסרת נסיעה
                      </Button>
                    ) : null}
                  </XStack>
                </Card>
              </YStack>
            </Modal>
          ) : null}
        </YStack>
      </ScrollView>
    </YStack>
  );
}
