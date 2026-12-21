import { Button } from '../../ui/Button';
import { Card, Input, Paragraph, XStack, YStack } from 'tamagui';
import { CalendarLegend } from './CalendarLegend';
import { getCalendarMarkerBackground } from './calendarPresentation';
import type { IsraelDayMarker } from './israelCalendar';
import type { Trip, TripStatus } from './trip';
import type { CalendarView } from './calendarViews';

type StatusFilter = TripStatus | 'all';

const statusLabels: Record<TripStatus, string> = {
  planned: 'מתוכננת',
  confirmed: 'מאושרת',
  in_progress: 'בביצוע',
  completed: 'הושלמה',
  cancelled: 'בוטלה',
};

const viewLabels: Record<CalendarView, string> = {
  day: 'יום',
  week: 'שבוע',
  month: 'חודש',
};

const dateLabel = (key: string) => new Date(`${key}T12:00:00.000Z`)
  .toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

const monthLabel = (key: string) => new Date(`${key.slice(0, 7)}-01T12:00:00.000Z`)
  .toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', month: 'long', year: 'numeric' });

interface OperationsCalendarProps {
  view: CalendarView;
  selectedDateKey: string;
  visibleDates: string[];
  tripsByDay: Map<string, Trip[]>;
  markers: Record<string, IsraelDayMarker>;
  statusFilter: StatusFilter;
  customerFilter: string;
  driverFilter: string;
  vehicleFilter: string;
  loading: boolean;
  error: string;
  notice: string;
  onViewChange: (view: CalendarView) => void;
  onShift: (amount: number) => void;
  onToday: () => void;
  onSelectDate: (date: string) => void;
  onSelectTrip: (trip: Trip) => void;
  onStatusFilterChange: (status: StatusFilter) => void;
  onCustomerFilterChange: (value: string) => void;
  onDriverFilterChange: (value: string) => void;
  onVehicleFilterChange: (value: string) => void;
}

export function OperationsCalendar({
  view,
  selectedDateKey,
  visibleDates,
  tripsByDay,
  markers,
  statusFilter,
  customerFilter,
  driverFilter,
  vehicleFilter,
  loading,
  error,
  notice,
  onViewChange,
  onShift,
  onToday,
  onSelectDate,
  onSelectTrip,
  onStatusFilterChange,
  onCustomerFilterChange,
  onDriverFilterChange,
  onVehicleFilterChange,
}: OperationsCalendarProps) {
  const periodLabel = view === 'month'
    ? monthLabel(selectedDateKey)
    : view === 'day'
      ? dateLabel(selectedDateKey)
      : `${dateLabel(visibleDates[0])} – ${dateLabel(visibleDates[visibleDates.length - 1])}`;
  const monthStartWeekday = view === 'month'
    ? new Date(`${visibleDates[0]}T12:00:00.000Z`).getUTCDay()
    : 0;
  const calendarCells: Array<string | null> = view === 'month'
    ? [...Array<string | null>(monthStartWeekday).fill(null), ...visibleDates]
    : [];
  const statusOptions: StatusFilter[] = ['all', 'planned', 'confirmed', 'in_progress', 'completed', 'cancelled'];

  return (
    <Card elevate padding="$4" gap="$4" direction="rtl">
      <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$2" direction="rtl">
        <Button onPress={() => onShift(-1)}>
          {view === 'month' ? 'החודש הקודם' : view === 'week' ? 'השבוע הקודם' : 'היום הקודם'}
        </Button>
        <YStack alignItems="center" gap="$1">
          <Paragraph fontWeight="700">{periodLabel}</Paragraph>
          <Button size="$2" chromeless onPress={onToday}>היום</Button>
        </YStack>
        <Button onPress={() => onShift(1)}>
          {view === 'month' ? 'החודש הבא' : view === 'week' ? 'השבוע הבא' : 'היום הבא'}
        </Button>
      </XStack>
      <XStack flexWrap="wrap" gap="$2" direction="rtl">
        {(['day', 'week', 'month'] as CalendarView[]).map((value) => (
          <Button key={value} size="$2" theme={view === value ? 'blue' : 'alt1'} onPress={() => onViewChange(value)}>
            {viewLabels[value]}
          </Button>
        ))}
      </XStack>
      <XStack flexWrap="wrap" gap="$2" direction="rtl">
        <Input flex={1} minWidth={160} value={customerFilter} onChangeText={onCustomerFilterChange} placeholder="סינון לפי לקוח" />
        <Input flex={1} minWidth={160} value={driverFilter} onChangeText={onDriverFilterChange} placeholder="סינון לפי נהג" />
        <Input flex={1} minWidth={160} value={vehicleFilter} onChangeText={onVehicleFilterChange} placeholder="סינון לפי רכב" />
      </XStack>
      <XStack flexWrap="wrap" gap="$2" direction="rtl">
        {statusOptions.map((value) => (
          <Button key={value} size="$2" theme={statusFilter === value ? 'blue' : 'alt1'} onPress={() => onStatusFilterChange(value)}>
            {value === 'all' ? 'כל הסטטוסים' : statusLabels[value]}
          </Button>
        ))}
      </XStack>
      <CalendarLegend />
      {view === 'month' ? (
        <XStack flexWrap="wrap" direction="rtl">
          {['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'].map((day) => (
            <Paragraph key={day} textAlign="center" width="14.28%" padding="$2" fontWeight="700" fontSize="$4" color="$gray11">{day}</Paragraph>
          ))}
          {calendarCells.map((date, index) => {
            if (!date) return <YStack key={`empty-${index}`} width="14.28%" minHeight={104} />;
            const marker = markers[date];
            const markerBackground = getCalendarMarkerBackground(marker);
            const count = tripsByDay.get(date)?.filter((trip) => statusFilter === 'all' || trip.status === statusFilter).length ?? 0;
            const isSelected = date === selectedDateKey;
            const isToday = date === new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
            return (
              <YStack
                key={date}
                width="14.28%"
                minHeight={104}
                padding="$1"
                borderWidth={isSelected ? 2 : 0.5}
                borderColor={isSelected ? '$blue9' : '$gray4'}
                backgroundColor={markerBackground ?? (isSelected ? '$gray2' : '$gray3')}
                onPress={() => onSelectDate(date)}
              >
                <Paragraph textAlign="center" fontWeight={isToday || isSelected ? '700' : '400'} fontSize="$6">{Number(date.slice(8, 10))}</Paragraph>
                {marker?.isShabbat ? <Paragraph textAlign="center" fontSize="$2" color="$gray12">שבת</Paragraph> : null}
                {marker?.holidayNames.slice(0, 2).map((holiday) => (
                  <Paragraph key={holiday} textAlign="center" fontSize="$2" numberOfLines={1} color="$gray12">{holiday}</Paragraph>
                ))}
                {count ? <Paragraph textAlign="center" color="$blue9" fontSize="$3">{count} נסיעות</Paragraph> : null}
              </YStack>
            );
          })}
        </XStack>
      ) : (
        <YStack gap="$3">
          {visibleDates.map((date) => {
            const marker = markers[date];
            const dayTrips = (tripsByDay.get(date) ?? []).filter((trip) => statusFilter === 'all' || trip.status === statusFilter);
            return (
              <Card key={date} padding="$3" gap="$2" backgroundColor={getCalendarMarkerBackground(marker) ?? '$gray3'}>
                <XStack justifyContent="space-between" flexWrap="wrap" gap="$2" onPress={() => onSelectDate(date)}>
                  <Paragraph fontWeight="700">{dateLabel(date)}</Paragraph>
                  <Paragraph color={marker?.isShabbat || marker?.holidayNames.length ? '$gray12' : '$gray10'}>
                    {marker?.isShabbat ? 'שבת' : ''}
                    {marker?.holidayNames.length ? ` · ${marker.holidayNames.join(' · ')}` : ''}
                  </Paragraph>
                </XStack>
                {dayTrips.length === 0
                  ? <Paragraph color="$gray10">אין נסיעות ביום זה</Paragraph>
                  : dayTrips.map((trip) => (
                    <XStack key={trip.id} justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$2" padding="$2" borderBottomWidth={1} borderColor="$gray4" onPress={() => onSelectTrip(trip)}>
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
        </YStack>
      )}
      {notice ? <Paragraph color="$blue9">{notice}</Paragraph> : null}
      {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
      {loading ? <Paragraph>טוען נסיעות…</Paragraph> : null}
    </Card>
  );
}
