import type { ComponentProps } from 'react';
import {
  useController,
  type Control,
  type FieldPathByValue,
  type FieldValues,
} from 'react-hook-form';
import { Paragraph, YStack } from 'tamagui';
import { RtlInput } from './RtlInput';

type Props<T extends FieldValues> = Omit<
  ComponentProps<typeof RtlInput>,
  'value' | 'onChangeText' | 'onBlur'
> & {
  control: Control<T>;
  name: FieldPathByValue<T, string>;
  onValueChange?: (value: string) => void;
};

export function FormInput<T extends FieldValues>({
  control,
  name,
  onValueChange,
  ...inputProps
}: Props<T>) {
  const { field, fieldState } = useController({ control, name });

  return (
    <YStack gap="$1">
      <RtlInput
        {...inputProps}
        errorMessage={fieldState.error?.message}
        value={field.value}
        onChangeText={(value) => {
          field.onChange(value);
          onValueChange?.(value);
        }}
        onBlur={field.onBlur}
      />
      {fieldState.error?.message ? (
        <Paragraph color="$red10" accessibilityRole="alert">
          {fieldState.error.message}
        </Paragraph>
      ) : null}
    </YStack>
  );
}
