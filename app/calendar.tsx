import { useEffect, useMemo, useState } from 'react';
import { ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Card, H1, H2, Input, Paragraph, XStack, YStack } from 'tamagui';
import { useSession } from '../src/features/auth/useSession';
import { listenTrips } from '../src/features/calendar/repository';
import type { Trip, TripStatus } from '../src/features/calendar/trip';
import { getIsraelCalendarMarkers } from '../src/features/calendar/israelCalendar';
import { listenDrivers, listenVehicles } from '../src/features/fleet/repository';
import type { Driver, Vehicle } from '../src/features/fleet/repository';
import { firebaseConfigured } from '../src/lib/firebase';
import { parseJerusalemDateTime } from '../src/lib/dateTime';

type CalendarView = 'day' | 'week' | 'month';
type StatusFilter = TripStatus | 'all';
const weekdayNames = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const shortWeekdayNames = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const statusLabels: Record<TripStatus, string> = {
  planned: 'מתוכננת',
  confirmed: 'מאושרת',
  in_progress: 'בביצוע',
  completed: 'הושלמה',
  cancelled: 'בוטלה',
};
const todayKey = () => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const part = (type: 'year' | 'month' | 'day') => parts.find((value) => value.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
};
const addDays = (date: string, days: number) => {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const dateKeyFromDate = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(date);
const makeVisibleDates = (view: CalendarView, focusDate: string) => {
  if (view === 'day') return [focusDate];
  if (view === 'week') {
    const weekday = new Date(`${focusDate}T00:00:00.000Z`).getUTCDay();
    const start = addDays(focusDate, -weekday);
    return Array.from({ length: 7 }, (_, index) => addDays(start, index));
  }
  const [year, month] = focusDate.split('-').map(Number);
  const firstOfMonth = `${year}-${String(month).padStart(2, '0')}-01`;
  const leadingDays = new Date(`${firstOfMonth}T00:00:00.000Z`).getUTCDay();
  const dayCount = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cellCount = Math.ceil((leadingDays + dayCount) / 7) * 7;
  const firstCell = addDays(firstOfMonth, -leadingDays);
  return Array.from({ length: cellCount }, (_, index) => addDays(firstCell, index));
};
const dateLabel = (key: string) => {
  const date = new Date(`${key}T12:00:00.000Z`);
  return date.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};
const monthLabel = (key: string) => new Date(`${key.slice(0, 7)}-01T12:00:00.000Z`)
  .toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', month: 'long', year: 'numeric' });

export default function CalendarScreen() {
  const router = useRouter();
  const { user, loading } = useSession();
  const [view, setView] = useState<CalendarView>('month');
  const [focusDate, setFocusDate] = useState(todayKey);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [driverFilter, setDriverFilter] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [error, setError] = useState('');

  const visibleDates = useMemo(() => makeVisibleDates(view, focusDate), [focusDate, view]);
  const range = useMemo(() => {
    const start = parseJerusalemDateTime(visibleDates[0], '00:00');
    const end = parseJerusalemDateTime(addDays(visibleDates[visibleDates.length - 1], 1), '00:00');
    return start && end ? { start, end } : null;
  }, [visibleDates]);
  const markers = useMemo(() => getIsraelCalendarMarkers(visibleDates[0], addDays(visibleDates[visibleDates.length - 1], 1)), [visibleDates]);

  useEffect(() => {
    if (!user || !range) {
      setTrips([]);
      setLoadingTrips(false);
      return;
    }
    setLoadingTrips(true);
    return listenTrips(range.start, range.end, (items) => {
      setTrips(items);
      setLoadingTrips(false);
    }, (cause) => {
      setError(cause.message);
      setLoadingTrips(false);
    });
  }, [range, user]);

  useEffect(() => {
    if (!user) return;
    const stopDrivers = listenDrivers(setDrivers, (cause) => setError(cause.message));
    const stopVehicles = listenVehicles(setVehicles, (cause) => setError(cause.message));
    return () => { stopDrivers(); stopVehicles(); };
  }, [user]);

  useEffect(() => {
    if (!loading && !user) router.replace('/');
  }, [loading, router, user]);

  const filteredTrips = trips.filter((trip) => {
    const driverName = drivers.find((item) => item.id === trip.driverId)?.fullName ?? '';
    const vehicle = vehicles.find((item) => item.id === trip.vehicleId);
    const vehicleName = vehicle ? `${vehicle.name} ${vehicle.registrationNumber}` : '';
    const includes = (text: string, query: string) => !query.trim() || text.toLocaleLowerCase('he-IL').includes(query.trim().toLocaleLowerCase('he-IL'));
    return (statusFilter === 'all' || trip.status === statusFilter) &&
      includes(driverName, driverFilter) &&
      includes(vehicleName, vehicleFilter);
  });
  const tripsByDay = useMemo(() => {
    const grouped = new Map<string, Trip[]>();
    for (const trip of filteredTrips) {
      const key = dateKeyFromDate(trip.startAt);
      grouped.set(key, [...(grouped.get(key) ?? []), trip]);
    }
    return grouped;
  }, [filteredTrips]);

  const shift = (amount: number) => {
    if (view === 'month') {
      const [year, month] = focusDate.split('-').map(Number);
      const date = new Date(Date.UTC(year, month - 1 + amount, 1));
      setFocusDate(`${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`);
    } else {
      setFocusDate(addDays(focusDate, amount * (view === 'week' ? 7 : 1)));
    }
  };

  if (!firebaseConfigured || loading || !user) {
    return <YStack flex={1} alignItems="center" justifyContent="center"><Paragraph>{!firebaseConfigured ? 'יש להגדיר את פרטי Firebase בקובץ ‎.env‎.' : 'טוען…'}</Paragraph></YStack>;
  }

  return (
    <YStack flex={1} backgroundColor="#f5f7fa">
      <XStack alignItems="center" justifyContent="space-between" padding="$4" backgroundColor="white" flexWrap="wrap" gap="$3">
        <H1>יומן</H1>
        <XStack gap="$2" flexWrap="wrap">
          <Button onPress={() => router.push('/trips')}>נסיעות</Button>
          <Button onPress={() => router.push('/customers')}>לקוחות</Button>
          <Button onPress={() => router.push('/fleet')}>צי ונהגים</Button>
        </XStack>
      </XStack>
      <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center' }}>
        <YStack width="100%" maxWidth={1040} gap="$4">
          <Card elevate padding="$4" gap="$3">
            <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$2">
              <Button onPress={() => shift(-1)}>{view === 'month' ? 'חודש קודם' : view === 'week' ? 'שבוע קודם' : 'יום קודם'}</Button>
              <YStack alignItems="center">
                <H2>{view === 'month' ? monthLabel(focusDate) : dateLabel(view === 'week' ? visibleDates[0] : focusDate)}</H2>
                <Button size="$2" chromeless onPress={() => setFocusDate(todayKey())}>היום</Button>
              </YStack>
              <Button onPress={() => shift(1)}>{view === 'month' ? 'חודש הבא' : view === 'week' ? 'שבוע הבא' : 'יום הבא'}</Button>
            </XStack>
            <XStack flexWrap="wrap" gap="$2">
              {(['day', 'week', 'month'] as CalendarView[]).map((value) =>
                <Button key={value} size="$2" theme={view === value ? 'blue' : 'alt1'} onPress={() => setView(value)}>
                  {value === 'day' ? 'יום' : value === 'week' ? 'שבוע' : 'חודש'}
                </Button>,
              )}
            </XStack>
            {view === 'month'
              ? <XStack flexWrap="wrap">
                {shortWeekdayNames.map((day) => <Paragraph key={day} textAlign="center" width="14.28%" padding="$2" fontWeight="700">{day}</Paragraph>)}
                {visibleDates.map((date) => {
                  const sameMonth = date.slice(0, 7) === focusDate.slice(0, 7);
                  const marker = markers[date];
                  const count = tripsByDay.get(date)?.length ?? 0;
                  return (
                    <YStack key={date} width="14.28%" minHeight={78} padding="$1" borderWidth={0.5} borderColor="#e2e7ef"
                      backgroundColor={date === focusDate ? '#dceaff' : marker?.isShabbat ? '#fff4e5' : 'white'}
                      opacity={sameMonth ? 1 : 0.55}
                      onPress={() => setFocusDate(date)}>
                      <Paragraph textAlign="center" fontWeight={date === todayKey() ? '700' : '400'}>{Number(date.slice(8, 10))}</Paragraph>
                      {marker?.isShabbat ? <Paragraph textAlign="center" fontSize={10} color="#8a4b08">שבת</Paragraph> : null}
                      {marker?.holidayNames.slice(0, 1).map((holiday) => <Paragraph key={holiday} textAlign="center" fontSize={10} numberOfLines={1}>{holiday}</Paragraph>)}
                      {count ? <Paragraph textAlign="center" color="#1769aa" fontSize={11}>{count} נסיעות</Paragraph> : null}
                    </YStack>
                  );
                })}
              </XStack>
              : visibleDates.map((date) => {
                const marker = markers[date];
                const dayTrips = tripsByDay.get(date) ?? [];
                return (
                  <Card key={date} padding="$3" gap="$2">
                    <XStack justifyContent="space-between" flexWrap="wrap" gap="$2">
                      <Paragraph fontWeight="700">{dateLabel(date)}</Paragraph>
                      <Paragraph color={marker?.isShabbat ? '#8a4b08' : '$gray10'}>
                        {marker?.isShabbat ? 'שבת' : ''}
                        {marker?.holidayNames.length ? ` · ${marker.holidayNames.join(' · ')}` : ''}
                      </Paragraph>
                    </XStack>
                    {dayTrips.length === 0
                      ? <Paragraph color="$gray10">אין נסיעות ביום זה</Paragraph>
                      : dayTrips.map((trip) => (
                        <XStack key={trip.id} justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$2" padding="$2" borderBottomWidth={1} borderColor="#e6eaf0" onPress={() => router.push({ pathname: '/trips', params: { tripId: trip.id } })}>
                          <YStack flex={1}>
                            <Paragraph fontWeight="700">{trip.title}</Paragraph>
                            <Paragraph color="$gray10">{trip.customerName} · {statusLabels[trip.status]}</Paragraph>
                          </YStack>
                          <Paragraph>{trip.startAt.toLocaleTimeString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' })}</Paragraph>
                        </XStack>
                      ))}
                  </Card>
                );
              })}
          </Card>
          <Card elevate padding="$4" gap="$3">
            <H2>סינון נסיעות</H2>
            <XStack flexWrap="wrap" gap="$2">
              <Input flex={1} minWidth={180} value={driverFilter} onChangeText={setDriverFilter} placeholder="סינון לפי נהג" />
              <Input flex={1} minWidth={180} value={vehicleFilter} onChangeText={setVehicleFilter} placeholder="סינון לפי רכב" />
            </XStack>
            <XStack flexWrap="wrap" gap="$2">
              {(['all', 'planned', 'confirmed', 'in_progress', 'completed', 'cancelled'] as StatusFilter[]).map((value) =>
                <Button key={value} size="$2" theme={statusFilter === value ? 'blue' : 'alt1'} onPress={() => setStatusFilter(value)}>
                  {value === 'all' ? 'כל הסטטוסים' : statusLabels[value]}
                </Button>,
              )}
            </XStack>
            {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
            {loadingTrips ? <Paragraph>טוען נסיעות…</Paragraph> : null}
            <Paragraph color="$gray10">החגים לפי לוח ישראל; סימון שבת הוא לוחי ואינו חישוב זמני כניסת שבת.</Paragraph>
          </Card>
        </YStack>
      </ScrollView>
    </YStack>
  );
}
