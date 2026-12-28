import type { ComponentProps } from 'react';
import { Paragraph, YStack } from 'tamagui';
import { Input as TamaguiInput } from 'tamagui';

type RtlInputProps = ComponentProps<typeof TamaguiInput> & {
  numericOnly?: boolean;
  errorMessage?: string;
};

export function RtlInput({
  numericOnly = false,
  errorMessage,
  onChangeText,
  keyboardType,
  ...props
}: RtlInputProps) {
  return (
    <YStack gap="$1" flex={props.flex}>
      <TamaguiInput
        {...props}
        flex={undefined}
        direction="rtl"
        textAlign="right"
        writingDirection="rtl"
        keyboardType={numericOnly ? 'number-pad' : keyboardType}
        inputMode={numericOnly ? 'numeric' : props.inputMode}
        borderColor={errorMessage ? '$red9' : undefined}
        borderWidth={errorMessage ? 2 : undefined}
        accessibilityHint={errorMessage ?? props.accessibilityHint}
        onChangeText={
          numericOnly ? (value) => onChangeText?.(value.replace(/\D/g, '')) : onChangeText
        }
      />
      {errorMessage ? (
        <Paragraph color="$red10" accessibilityRole="alert">
          {errorMessage}
        </Paragraph>
      ) : null}
    </YStack>
  );
}
