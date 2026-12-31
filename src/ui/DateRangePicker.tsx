import { useState } from 'react';
import { Modal } from 'react-native';
import { Card, Paragraph, XStack, YStack } from 'tamagui';
import { Button } from './Button';
import { useTranslation } from 'react-i18next';

type DateRangePickerProps = {
  selectionMode?: 'range';
  startDate: string;
  endDate: string;
  startDateError?: string;
  endDateError?: string;
  onChange: (startDate: string, endDate: string) => void;
  onClear?: () => void;
};

type SingleDatePickerProps = {
  selectionMode: 'single';
  date: string;
  dateError?: string;
  label: string;
  onChange: (date: string) => void;
  onClear?: () => void;
};

type Props = DateRangePickerProps | SingleDatePickerProps;

const monthKeyFor = (dateKey: string) => dateKey.slice(0, 7);
const todayDateKey = () => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: 'year' | 'month' | 'day') =>
    parts.find((value) => value.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
};

const shiftMonth = (monthKey: string, amount: number) => {
  const date = new Date(`${monthKey}-01T12:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 7);
};

const monthLabel = (monthKey: string, locale: string) =>
  new Date(`${monthKey}-01T12:00:00.000Z`).toLocaleDateString(locale, {
    timeZone: 'Asia/Jerusalem',
    month: 'long',
    year: 'numeric',
  });

const dateLabel = (dateKey: string, locale: string) =>
  new Date(`${dateKey}T12:00:00.000Z`).toLocaleDateString(locale, {
    timeZone: 'Asia/Jerusalem',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

export function DateRangePicker(props: Props) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en-US' : 'he-IL';
  const isSingleDate = props.selectionMode === 'single';
  const fieldError = isSingleDate ? props.dateError : (props.startDateError ?? props.endDateError);
  const startDate = isSingleDate ? props.date : props.startDate;
  const endDate = isSingleDate ? props.date : props.endDate;
  const [isOpen, setIsOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() => monthKeyFor(startDate || todayDateKey()));
  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState(endDate);
  const [selectingEnd, setSelectingEnd] = useState(false);

  const openPicker = () => {
    setDraftStart(startDate);
    setDraftEnd(endDate);
    setSelectingEnd(false);
    setVisibleMonth(monthKeyFor(startDate || todayDateKey()));
    setIsOpen(true);
  };

  const selectDate = (dateKey: string) => {
    if (isSingleDate) {
      setDraftStart(dateKey);
      setDraftEnd(dateKey);
      return;
    }

    if (!selectingEnd) {
      setDraftStart(dateKey);
      setDraftEnd('');
      setSelectingEnd(true);
    } else if (dateKey < draftStart) {
      setDraftStart(dateKey);
      setDraftEnd('');
    } else {
      setDraftEnd(dateKey);
      setSelectingEnd(false);
    }
  };

  const monthDate = new Date(`${visibleMonth}-01T12:00:00.000Z`);
  const year = monthDate.getUTCFullYear();
  const month = monthDate.getUTCMonth();
  const firstWeekday = monthDate.getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const calendarCells: Array<string | null> = [
    ...Array<string | null>(firstWeekday).fill(null),
    ...Array.from(
      { length: daysInMonth },
      (_, index) => `${visibleMonth}-${String(index + 1).padStart(2, '0')}`,
    ),
  ];

  return (
    <>
      <YStack gap="$1" direction="rtl">
        <Paragraph textAlign="right" writingDirection="rtl">
          {isSingleDate ? props.label : t('common.dateRange')}
        </Paragraph>
        <XStack gap="$2" alignItems="center" direction="rtl">
          <Button
            theme="alt1"
            onPress={openPicker}
            borderColor={fieldError ? '$red9' : undefined}
            borderWidth={fieldError ? 2 : undefined}
            accessibilityHint={fieldError}
          >
            <Paragraph textAlign="right" writingDirection="rtl">
              {isSingleDate
                ? startDate
                  ? dateLabel(startDate, locale)
                  : t('common.chooseDate')
                : startDate && endDate
                  ? `${dateLabel(startDate, locale)} – ${dateLabel(endDate, locale)}`
                  : t('common.dateRange')}
            </Paragraph>
          </Button>
          {props.onClear && (startDate || endDate) ? (
            <Button size="$2" chromeless onPress={props.onClear}>
              {isSingleDate ? t('common.clearDate') : t('common.clearRange')}
            </Button>
          ) : null}
        </XStack>
        {!isSingleDate && props.startDateError ? (
          <Paragraph color="$red10" accessibilityRole="alert">
            {props.startDateError}
          </Paragraph>
        ) : null}
        {!isSingleDate && props.endDateError && props.endDateError !== props.startDateError ? (
          <Paragraph color="$red10" accessibilityRole="alert">
            {props.endDateError}
          </Paragraph>
        ) : null}
        {isSingleDate && props.dateError ? (
          <Paragraph color="$red10" accessibilityRole="alert">
            {props.dateError}
          </Paragraph>
        ) : null}
      </YStack>
      <Modal
        visible={isOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsOpen(false)}
      >
        <YStack
          flex={1}
          backgroundColor="rgba(15,23,42,0.48)"
          alignItems="center"
          justifyContent="center"
          padding="$3"
        >
          <Card elevate padding="$4" gap="$3" width="100%" maxWidth={420}>
            <XStack justifyContent="space-between" alignItems="center">
              <Paragraph fontWeight="700">
                {isSingleDate ? props.label : t('common.dateRange')}
              </Paragraph>
              <Button chromeless onPress={() => setIsOpen(false)}>
                {t('common.close')}
              </Button>
            </XStack>
            <Paragraph color="$gray10">
              {isSingleDate
                ? t('common.chooseDate')
                : selectingEnd
                  ? `${t('common.chooseEndDate')} · ${dateLabel(draftStart, locale)}`
                  : t('common.chooseStartDate')}
            </Paragraph>
            <XStack justifyContent="space-between" alignItems="center">
              <Button
                size="$2"
                chromeless
                onPress={() => setVisibleMonth(shiftMonth(visibleMonth, -1))}
              >
                {t('common.previousMonth')}
              </Button>
              <Paragraph fontWeight="700">{monthLabel(visibleMonth, locale)}</Paragraph>
              <Button
                size="$2"
                chromeless
                onPress={() => setVisibleMonth(shiftMonth(visibleMonth, 1))}
              >
                {t('common.nextMonth')}
              </Button>
            </XStack>
            <XStack flexWrap="wrap">
              {Array.from({ length: 7 }, (_, index) =>
                new Date(Date.UTC(2023, 0, 1 + index)).toLocaleDateString(locale, {
                  weekday: 'short',
                }),
              ).map((day) => (
                <Paragraph
                  key={day}
                  textAlign="center"
                  width="14.28%"
                  padding="$2"
                  fontWeight="700"
                >
                  {day}
                </Paragraph>
              ))}
              {calendarCells.map((dateKey, index) => {
                if (!dateKey) return <YStack key={`empty-${index}`} width="14.28%" height={42} />;
                const isEndpoint =
                  dateKey === draftStart || (!isSingleDate && dateKey === draftEnd);
                const isInRange =
                  !isSingleDate && Boolean(draftEnd && dateKey > draftStart && dateKey < draftEnd);
                return (
                  <Button
                    key={dateKey}
                    size="$2"
                    width="14.28%"
                    height={42}
                    paddingHorizontal={0}
                    theme={isEndpoint ? 'blue' : 'alt1'}
                    backgroundColor={isInRange ? '$blue3' : undefined}
                    color={isInRange ? '$blue10' : undefined}
                    accessibilityLabel={dateLabel(dateKey, locale)}
                    onPress={() => selectDate(dateKey)}
                  >
                    {Number(dateKey.slice(-2))}
                  </Button>
                );
              })}
            </XStack>
            <XStack justifyContent="flex-end" gap="$2">
              <Button onPress={() => setIsOpen(false)}>{t('common.cancel')}</Button>
              <Button
                theme="blue"
                disabled={!draftStart || (!isSingleDate && !draftEnd)}
                onPress={() => {
                  if (props.selectionMode === 'single') props.onChange(draftStart);
                  else props.onChange(draftStart, draftEnd);
                  setIsOpen(false);
                }}
              >
                {isSingleDate ? t('common.chooseDate') : t('common.chooseRange')}
              </Button>
            </XStack>
          </Card>
        </YStack>
      </Modal>
    </>
  );
}
