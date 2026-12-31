import { Paragraph, XStack, YStack } from 'tamagui';
import { appTheme } from '../../ui/theme';
import { useTranslation } from 'react-i18next';

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <XStack alignItems="center" gap="$2">
      <YStack width={14} height={14} borderRadius={4} backgroundColor={color} />
      <Paragraph color="$gray11" fontSize="$2">
        {label}
      </Paragraph>
    </XStack>
  );
}

export function CalendarLegend() {
  const { t } = useTranslation();
  return (
    <XStack flexWrap="wrap" alignItems="center" gap="$4">
      <LegendItem color={appTheme.color.calendarHoliday} label={t('common.holidays')} />
      <LegendItem color={appTheme.color.calendarSpecial} label={t('common.shabbat')} />
    </XStack>
  );
}
