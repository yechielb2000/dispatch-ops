import { Button } from '../../ui/Button';
import { Card, Paragraph, XStack, YStack } from 'tamagui';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { Calendar, type ICalendarEventBase } from 'react-native-big-calendar';
import { CalendarLegend } from './CalendarLegend';
import { getVisibleCalendarTrips } from './calendarEventEntries';
import { getCalendarMarkerBackground } from './calendarPresentation';
import type { IsraelDayMarker } from './israelCalendar';
import type { Trip, TripStatus } from './trip';
import type { CalendarView } from './calendarViews';
import { appTheme } from '../../ui/theme';
import { Input } from '../../ui/Input';
import { useTranslation } from 'react-i18next';

type StatusFilter = TripStatus | 'all';

const dateLabel = (key: string, locale: string) =>
  new Date(`${key}T12:00:00.000Z`).toLocaleDateString(locale, {
    timeZone: 'Asia/Jerusalem',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

const monthLabel = (key: string, locale: string) =>
  new Date(`${key.slice(0, 7)}-01T12:00:00.000Z`).toLocaleDateString(locale, {
    timeZone: 'Asia/Jerusalem',
    month: 'long',
    year: 'numeric',
  });

interface CalendarTripEvent extends ICalendarEventBase {
  trip: Trip;
}

const dateKeyFromDate = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

const dateFromKey = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
};

const timeLabel = new Intl.DateTimeFormat('he-IL', {
  timeZone: 'Asia/Jerusalem',
  hour: '2-digit',
  minute: '2-digit',
});

const statusColors: Record<TripStatus, string> = {
  planned: appTheme.color.accent,
  confirmed: appTheme.color.success,
  in_progress: appTheme.color.warning,
  completed: appTheme.color.gray8,
  cancelled: appTheme.color.danger,
};

interface OperationsCalendarProps {
  view: CalendarView;
  selectedDateKey: string;
  visibleDates: string[];
  tripsByDay: Map<string, Trip[]>;
  markers: Record<string, IsraelDayMarker>;
  statusFilter: StatusFilter;
  customerFilter: string;
  customerNames: Map<string, string>;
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
  customerNames,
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
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en-US' : 'he-IL';
  const statusLabels: Record<TripStatus, string> = {
    planned: t('common.statusPlanned'),
    confirmed: t('common.statusConfirmed'),
    in_progress: t('common.statusInProgress'),
    completed: t('common.statusCompleted'),
    cancelled: t('common.statusCancelled'),
  };
  const viewLabels: Record<CalendarView, string> = {
    day: t('common.day'),
    week: t('common.week'),
    month: t('common.month'),
  };
  const { width } = useWindowDimensions();
  const periodLabel =
    view === 'month'
      ? monthLabel(selectedDateKey, locale)
      : view === 'day'
        ? dateLabel(selectedDateKey, locale)
        : `${dateLabel(visibleDates[0], locale)} – ${dateLabel(visibleDates[visibleDates.length - 1], locale)}`;
  const statusOptions: StatusFilter[] = [
    'all',
    'planned',
    'confirmed',
    'in_progress',
    'completed',
    'cancelled',
  ];
  const visibleTrips = getVisibleCalendarTrips(visibleDates, tripsByDay, statusFilter);
  const events: CalendarTripEvent[] = Array.from(tripsByDay.values()).flatMap((trips) =>
    trips
      .filter((trip) => statusFilter === 'all' || trip.status === statusFilter)
      .map((trip) => ({
        start: trip.startAt,
        end: trip.endAt,
        title: trip.title,
        trip,
      })),
  );
  const calendarMode = view === 'month' ? 'month' : view === 'week' ? 'week' : 'day';
  const calendarHeight =
    width < 700 ? (view === 'month' ? 620 : 560) : view === 'month' ? 720 : 680;

  return (
    <Card elevate padding="$4" gap="$4" direction="rtl">
      <XStack
        justifyContent="space-between"
        alignItems="center"
        flexWrap="wrap"
        gap="$2"
        direction="rtl"
      >
        <Button onPress={() => onShift(-1)}>
          {view === 'month'
            ? t('common.previousMonthLabel')
            : view === 'week'
              ? t('common.previousWeek')
              : t('common.previousDay')}
        </Button>
        <YStack alignItems="center" gap="$1">
          <Paragraph fontWeight="700">{periodLabel}</Paragraph>
          <Button size="$2" chromeless onPress={onToday}>
            {t('common.today')}
          </Button>
        </YStack>
        <Button onPress={() => onShift(1)}>
          {view === 'month'
            ? t('common.nextMonthLabel')
            : view === 'week'
              ? t('common.nextWeek')
              : t('common.nextDay')}
        </Button>
      </XStack>
      <XStack flexWrap="wrap" gap="$2" direction="rtl">
        {(['day', 'week', 'month'] as CalendarView[]).map((value) => (
          <Button
            key={value}
            size="$2"
            theme={view === value ? 'blue' : 'alt1'}
            onPress={() => onViewChange(value)}
          >
            {viewLabels[value]}
          </Button>
        ))}
      </XStack>
      <XStack flexWrap="wrap" gap="$2" direction="rtl">
        <Input
          flex={1}
          minWidth={160}
          value={customerFilter}
          onChangeText={onCustomerFilterChange}
          placeholder={t('common.filterCustomer')}
        />
        <Input
          flex={1}
          minWidth={160}
          value={driverFilter}
          onChangeText={onDriverFilterChange}
          placeholder={t('common.filterDriver')}
        />
        <Input
          flex={1}
          minWidth={160}
          value={vehicleFilter}
          onChangeText={onVehicleFilterChange}
          placeholder={t('common.filterVehicle')}
        />
      </XStack>
      <XStack flexWrap="wrap" gap="$2" direction="rtl">
        {statusOptions.map((value) => (
          <Button
            key={value}
            size="$2"
            theme={statusFilter === value ? 'blue' : 'alt1'}
            onPress={() => onStatusFilterChange(value)}
          >
            {value === 'all' ? t('common.allStatuses') : statusLabels[value]}
          </Button>
        ))}
      </XStack>
      <CalendarLegend />
      {view !== 'month' ? (
        <YStack gap="$2">
          <Paragraph fontWeight="700">
            {view === 'day' ? t('common.tripsToday') : t('common.tripsThisWeek')}
          </Paragraph>
          {loading ? (
            <Paragraph>{t('common.loadingTrips')}</Paragraph>
          ) : visibleTrips.length ? (
            visibleTrips.map(({ dateKey, trip }, index) => {
              const timeRange = `${timeLabel.format(trip.startAt)}–${timeLabel.format(trip.endAt)}`;
              const label =
                view === 'week' ? `${dateLabel(dateKey, locale)} · ${timeRange}` : timeRange;
              return (
                <Pressable
                  key={`${dateKey}-${index}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${trip.title}, ${label}`}
                  onPress={() => onSelectTrip(trip)}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: appTheme.color.border,
                  }}
                >
                  <XStack alignItems="center" gap="$2" direction="rtl">
                    <View
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 4,
                        backgroundColor: statusColors[trip.status],
                      }}
                    />
                    <YStack flex={1} gap="$1">
                      <Text
                        style={{
                          color: appTheme.color.heading,
                          fontWeight: '700',
                          textAlign: 'right',
                        }}
                      >
                        {trip.title}
                      </Text>
                      <Text style={{ color: appTheme.color.muted, textAlign: 'right' }}>
                        {label}
                      </Text>
                      <Text style={{ color: appTheme.color.muted, textAlign: 'right' }}>
                        {customerNames.get(trip.customerId) ??
                          trip.customerName ??
                          t('common.unknownCustomer')}{' '}
                        · {statusLabels[trip.status]}
                      </Text>
                    </YStack>
                  </XStack>
                </Pressable>
              );
            })
          ) : (
            <Paragraph>{error || t('common.noTripsInPeriod')}</Paragraph>
          )}
        </YStack>
      ) : null}
      <View
        style={{
          width: '100%',
          overflow: 'hidden',
          borderRadius: 12,
          borderWidth: 1,
          borderColor: appTheme.color.border,
        }}
      >
        <Calendar<CalendarTripEvent>
          events={events}
          height={calendarHeight}
          date={dateFromKey(selectedDateKey)}
          activeDate={dateFromKey(selectedDateKey)}
          mode={calendarMode}
          locale="he-IL"
          isRTL
          ampm={false}
          weekStartsOn={0}
          weekEndsOn={6}
          swipeEnabled={false}
          showAdjacentMonths
          showTime
          hideNowIndicator={false}
          minHour={0}
          maxHour={23}
          hourRowHeight={64}
          moreLabel={`+ ${t('common.more')} {moreCount}`}
          calendarContainerStyle={{ backgroundColor: appTheme.color.surface }}
          headerContainerStyle={{
            backgroundColor: appTheme.color.surface,
            borderBottomColor: appTheme.color.border,
          }}
          headerContentStyle={{ backgroundColor: appTheme.color.surface }}
          hourStyle={{ color: appTheme.color.muted, fontSize: 12 }}
          calendarCellStyle={(date) => {
            if (!date) return {};
            const key = dateKeyFromDate(date);
            const markerBackground = getCalendarMarkerBackground(markers[key]);
            return markerBackground ? { backgroundColor: markerBackground } : {};
          }}
          eventCellStyle={(event) => ({
            backgroundColor: statusColors[event.trip.status],
            borderRadius: 6,
            borderWidth: 0,
          })}
          eventCellTextColor={appTheme.color.onAccent}
          theme={{
            palette: {
              primary: { main: appTheme.color.accent, contrastText: appTheme.color.onAccent },
              nowIndicator: appTheme.color.danger,
              gray: {
                100: appTheme.color.surface,
                200: appTheme.color.separator,
                300: appTheme.color.surfaceMuted,
                500: appTheme.color.muted,
                800: appTheme.color.heading,
              },
              moreLabel: appTheme.color.accent,
            },
            isRTL: true,
          }}
          onPressCell={(date) => onSelectDate(dateKeyFromDate(date))}
          onPressDateHeader={(date) => onSelectDate(dateKeyFromDate(date))}
          onPressEvent={(event) => onSelectTrip(event.trip)}
          renderCustomDateForMonth={(date) => {
            const key = dateKeyFromDate(date);
            const marker = markers[key];
            const count =
              tripsByDay
                .get(key)
                ?.filter((trip) => statusFilter === 'all' || trip.status === statusFilter).length ??
              0;
            const isSelected = key === selectedDateKey;
            const isToday = key === dateKeyFromDate(new Date());
            return (
              <Pressable
                onPress={() => onSelectDate(key)}
                accessibilityRole="button"
                style={{
                  width: '100%',
                  alignItems: 'center',
                  paddingHorizontal: 2,
                  paddingVertical: 4,
                  gap: 2,
                }}
              >
                <Text
                  style={{
                    color: isSelected || isToday ? appTheme.color.accent : appTheme.color.heading,
                    fontWeight: isSelected || isToday ? '700' : '400',
                    fontSize: 15,
                  }}
                >
                  {Number(key.slice(8, 10))}
                </Text>
                {marker?.isShabbat ? (
                  <Text numberOfLines={1} style={{ color: appTheme.color.gray9, fontSize: 10 }}>
                    {t('common.shabbat')}
                  </Text>
                ) : null}
                {marker?.holidayNames.slice(0, 1).map((holiday) => (
                  <Text
                    key={holiday}
                    numberOfLines={1}
                    style={{ color: appTheme.color.gray9, fontSize: 10 }}
                  >
                    {holiday}
                  </Text>
                ))}
                {count > 0 ? (
                  <Text style={{ color: appTheme.color.accent, fontSize: 11 }}>
                    {t('common.tripsCount', { count })}
                  </Text>
                ) : null}
              </Pressable>
            );
          }}
        />
      </View>
      {notice ? <Paragraph color="$blue9">{notice}</Paragraph> : null}
      {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
      {loading ? <Paragraph>{t('common.loadingTrips')}</Paragraph> : null}
    </Card>
  );
}
