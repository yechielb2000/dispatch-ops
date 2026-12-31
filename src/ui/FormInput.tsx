import type { ComponentProps } from 'react';
import {
  useController,
  type Control,
  type FieldPathByValue,
  type FieldValues,
} from 'react-hook-form';
import { YStack } from 'tamagui';
import { Input } from './Input';

type Props<T extends FieldValues> = Omit<
  ComponentProps<typeof Input>,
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
      <Input
        {...inputProps}
        errorMessage={fieldState.error?.message}
        value={field.value}
        onChangeText={(value) => {
          field.onChange(value);
          onValueChange?.(value);
        }}
        onBlur={field.onBlur}
      />
    </YStack>
  );
}
