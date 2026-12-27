import type { ReactNode } from 'react';
import { H1, Paragraph, XStack, YStack } from 'tamagui';
import { appTheme } from './theme';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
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
      direction="rtl"
    >
      <YStack gap="$1">
        <H1 color={appTheme.color.heading}>{title}</H1>
        {description ? <Paragraph color={appTheme.color.muted}>{description}</Paragraph> : null}
      </YStack>
      {actions}
    </XStack>
  );
}
