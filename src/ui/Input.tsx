import type { ComponentProps } from 'react';
import { Paragraph, YStack } from 'tamagui';
import { Input as TamaguiInput } from 'tamagui';
import { useTranslation } from 'react-i18next';

type InputProps = ComponentProps<typeof TamaguiInput> & {
  numericOnly?: boolean;
  errorMessage?: string;
};

export function Input({
  numericOnly = false,
  errorMessage,
  onChangeText,
  keyboardType,
  ...props
}: InputProps) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language !== 'en';
  const localizedError = errorMessage
    ? t(errorMessage, { keySeparator: false, defaultValue: errorMessage })
    : undefined;
  return (
    <YStack gap="$1" flex={props.flex}>
      <TamaguiInput
        {...props}
        flex={undefined}
        direction={isRtl ? 'rtl' : 'ltr'}
        textAlign={isRtl ? 'right' : 'left'}
        writingDirection={isRtl ? 'rtl' : 'ltr'}
        keyboardType={numericOnly ? 'number-pad' : keyboardType}
        inputMode={numericOnly ? 'numeric' : props.inputMode}
        borderColor={localizedError ? '$red9' : undefined}
        borderWidth={localizedError ? 2 : undefined}
        accessibilityHint={localizedError ?? props.accessibilityHint}
        onChangeText={
          numericOnly ? (value) => onChangeText?.(value.replace(/\D/g, '')) : onChangeText
        }
      />
      {localizedError ? (
        <Paragraph color="$red10" accessibilityRole="alert">
          {localizedError}
        </Paragraph>
      ) : null}
    </YStack>
  );
}
