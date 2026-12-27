import type { ComponentProps } from 'react';
import { Input as TamaguiInput } from 'tamagui';

type RtlInputProps = ComponentProps<typeof TamaguiInput> & {
  numericOnly?: boolean;
};

export function RtlInput({
  numericOnly = false,
  onChangeText,
  keyboardType,
  ...props
}: RtlInputProps) {
  return (
    <TamaguiInput
      {...props}
      direction="rtl"
      textAlign="right"
      writingDirection="rtl"
      keyboardType={numericOnly ? 'number-pad' : keyboardType}
      inputMode={numericOnly ? 'numeric' : props.inputMode}
      onChangeText={
        numericOnly ? (value) => onChangeText?.(value.replace(/\D/g, '')) : onChangeText
      }
    />
  );
}
