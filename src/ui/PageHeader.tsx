import type { ReactNode } from 'react';
import { H1, Paragraph, XStack, YStack } from 'tamagui';
import { appTheme } from './theme';
import { useTranslation } from 'react-i18next';

const pageTextKeys: Record<string, string> = {
  'יומן תפעולי': 'pages.calendar',
  נסיעות: 'pages.trips',
  לקוחות: 'pages.customers',
  'צי רכב ונהגים': 'pages.fleet',
  כספים: 'pages.finance',
  דוחות: 'pages.reports',
  'תשלומים וגבייה': 'pages.payments',
  'נסיעות חוזרות': 'pages.recurrences',
  הגדרות: 'pages.settings',
  'ניהול פרטי לקוחות והיסטוריית הנסיעות שלהם': 'pages.customersDescription',
  'חיפוש, סינון והיסטוריית נסיעות': 'pages.tripsPageDescription',
  'ניהול כלי רכב, נהגים ומסירות': 'pages.fleetPageDescription',
  'רישום תנועות ויתרות מול לקוחות ונהגים': 'pages.paymentsPageDescription',
  'ניהול סדרות נסיעה ותזמון מופעים': 'pages.recurrencesPageDescription',
  'תמונת מצב של הכנסות, הוצאות ויתרות פתוחות': 'pages.financeDescription',
  'דוחות תפעוליים וכספיים לייצוא': 'pages.reportsDescription',
};

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language !== 'en';
  const localizedTitle = pageTextKeys[title] ? t(pageTextKeys[title]) : title;
  const localizedDescription =
    description && pageTextKeys[description] ? t(pageTextKeys[description]) : description;
  return (
    <XStack
      alignItems="center"
      justifyContent="space-between"
      flexWrap="wrap"
      gap="$3"
      paddingHorizontal="$5"
      paddingVertical="$4"
      backgroundColor={appTheme.color.surface}
      borderBottomWidth={1}
      borderColor={appTheme.color.border}
      direction={isRtl ? 'rtl' : 'ltr'}
    >
      <YStack gap="$1">
        <H1 color={appTheme.color.heading}>{localizedTitle}</H1>
        {localizedDescription ? (
          <Paragraph color={appTheme.color.muted}>{localizedDescription}</Paragraph>
        ) : null}
      </YStack>
      {actions}
    </XStack>
  );
}
