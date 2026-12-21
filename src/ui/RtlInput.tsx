import type { ComponentProps } from 'react';
import { Input as TamaguiInput } from 'tamagui';

export function RtlInput(props: ComponentProps<typeof TamaguiInput>) {
  return (
    <TamaguiInput
      {...props}
      direction="rtl"
      textAlign="right"
      writingDirection="rtl"
    />
  );
}
