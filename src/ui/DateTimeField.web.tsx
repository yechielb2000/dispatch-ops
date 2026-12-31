import { useState } from 'react';
import { Modal } from 'react-native';
import { Card, Paragraph, XStack, YStack } from 'tamagui';
import { Button } from './Button';
import { useTranslation } from 'react-i18next';

type DateTimeFieldProps = {
  label: string;
  date: string;
  time: string;
  onChange: (date: string, time: string) => void;
  errorMessage?: string;
  mode?: 'datetime' | 'time';
};

const pad = (value: number) => String(value).padStart(2, '0');
const todayKey = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
const validDateKey = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T12:00:00Z`).getTime());
const shiftMonth = (monthKey: string, amount: number) => {
  const value = new Date(`${monthKey}-01T12:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() + amount);
  return value.toISOString().slice(0, 7);
};
const dateLabel = (value: string, locale: string) =>
  new Date(`${value}T12:00:00Z`).toLocaleDateString(locale, {
    timeZone: 'Asia/Jerusalem',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
const monthLabel = (value: string, locale: string) =>
  new Date(`${value}-01T12:00:00Z`).toLocaleDateString(locale, {
    timeZone: 'Asia/Jerusalem',
    month: 'long',
    year: 'numeric',
  });

export function DateTimeField({
  label,
  date,
  time,
  onChange,
  errorMessage,
  mode = 'datetime',
}: DateTimeFieldProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en-US' : 'he-IL';
  const [open, setOpen] = useState(false);
  const [draftDate, setDraftDate] = useState(date);
  const [draftTime, setDraftTime] = useState(time);
  const [visibleMonth, setVisibleMonth] = useState((date || todayKey()).slice(0, 7));
  const timeOnly = mode === 'time';
  const shownDate = validDateKey(date) ? dateLabel(date, locale) : t('common.chooseDateTime');

  const openPicker = () => {
    const initialDate = validDateKey(date) ? date : todayKey();
    setDraftDate(initialDate);
    setDraftTime(/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : '09:00');
    setVisibleMonth(initialDate.slice(0, 7));
    setOpen(true);
  };

  const monthDate = new Date(`${visibleMonth}-01T12:00:00Z`);
  const firstWeekday = monthDate.getUTCDay();
  const daysInMonth = new Date(
    Date.UTC(monthDate.getUTCFullYear(), monthDate.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const cells: Array<string | null> = [
    ...Array<string | null>(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, index) => `${visibleMonth}-${pad(index + 1)}`),
  ];
  const [hour = '09', minute = '00'] = draftTime.split(':');

  return (
    <>
      <YStack gap="$2">
        <Paragraph textAlign="right" writingDirection="rtl">
          {label}
        </Paragraph>
        <Button
          theme="alt1"
          accessibilityLabel={`${label}: ${timeOnly ? time : `${shownDate} · ${time}`}`}
          direction="rtl"
          justifyContent="flex-start"
          onPress={openPicker}
          width="100%"
          borderColor={errorMessage ? '$red9' : undefined}
          borderWidth={errorMessage ? 2 : undefined}
          accessibilityHint={errorMessage}
        >
          {timeOnly
            ? time || t('common.chooseTime')
            : date && time
              ? `${shownDate} · ${time}`
              : t('common.chooseDateTime')}
        </Button>
        {errorMessage ? (
          <Paragraph color="$red10" accessibilityRole="alert">
            {errorMessage}
          </Paragraph>
        ) : null}
      </YStack>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <YStack
          flex={1}
          backgroundColor="rgba(15,23,42,0.48)"
          alignItems="center"
          justifyContent="center"
          padding="$3"
        >
          <Card elevate padding="$4" gap="$3" width="100%" maxWidth={420}>
            <XStack justifyContent="space-between" alignItems="center" direction="rtl">
              <Paragraph fontWeight="700">{label}</Paragraph>
              <Button chromeless onPress={() => setOpen(false)}>
                {t('common.close')}
              </Button>
            </XStack>
            <Paragraph color="$gray10" textAlign="right">
              {timeOnly ? t('common.chooseTime') : t('common.chooseDateAndTime')}
            </Paragraph>
            {!timeOnly ? (
              <>
                <XStack justifyContent="space-between" alignItems="center" direction="rtl">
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
                <XStack flexWrap="wrap" direction="rtl">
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
                  {cells.map((dateKey, index) =>
                    dateKey ? (
                      <Button
                        key={dateKey}
                        size="$2"
                        width="14.28%"
                        height={42}
                        paddingHorizontal={0}
                        theme={dateKey === draftDate ? 'blue' : 'alt1'}
                        accessibilityLabel={dateLabel(dateKey, locale)}
                        onPress={() => setDraftDate(dateKey)}
                      >
                        {Number(dateKey.slice(-2))}
                      </Button>
                    ) : (
                      <YStack key={`empty-${index}`} width="14.28%" height={42} />
                    ),
                  )}
                </XStack>
              </>
            ) : null}
            <YStack gap="$2" alignItems="center">
              <Paragraph fontWeight="700">{t('common.timeOfEvent')}</Paragraph>
              <Paragraph fontSize="$8" fontWeight="700" color="$blue10">
                {hour}:{minute}
              </Paragraph>
              <XStack width="100%" justifyContent="center" gap="$4" direction="ltr">
                <YStack alignItems="center" gap="$1">
                  <Paragraph color="$gray10">{t('common.hours')}</Paragraph>
                  <XStack alignItems="center" gap="$2">
                    <Button
                      size="$3"
                      onPress={() => setDraftTime(`${pad((Number(hour) + 1) % 24)}:${minute}`)}
                      accessibilityLabel={t('common.addHour')}
                    >
                      +
                    </Button>
                    <Button
                      size="$3"
                      onPress={() => setDraftTime(`${pad((Number(hour) + 23) % 24)}:${minute}`)}
                      accessibilityLabel={t('common.subtractHour')}
                    >
                      −
                    </Button>
                  </XStack>
                </YStack>
                <YStack alignItems="center" gap="$1">
                  <Paragraph color="$gray10">{t('common.minutes')}</Paragraph>
                  <XStack alignItems="center" gap="$2">
                    <Button
                      size="$3"
                      onPress={() => setDraftTime(`${hour}:${pad((Number(minute) + 5) % 60)}`)}
                      accessibilityLabel={t('common.addFiveMinutes')}
                    >
                      +
                    </Button>
                    <Button
                      size="$3"
                      onPress={() => setDraftTime(`${hour}:${pad((Number(minute) + 55) % 60)}`)}
                      accessibilityLabel={t('common.subtractFiveMinutes')}
                    >
                      −
                    </Button>
                  </XStack>
                </YStack>
              </XStack>
            </YStack>
            <XStack justifyContent="flex-end" gap="$2" direction="rtl">
              <Button onPress={() => setOpen(false)}>{t('common.cancel')}</Button>
              <Button
                theme="blue"
                onPress={() => {
                  onChange(draftDate, draftTime);
                  setOpen(false);
                }}
              >
                {timeOnly ? t('common.chooseTime') : t('common.chooseDateTime')}
              </Button>
            </XStack>
          </Card>
        </YStack>
      </Modal>
    </>
  );
}
