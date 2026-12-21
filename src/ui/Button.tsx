import { Button as TamaguiButton, styled } from 'tamagui';

export const Button = styled(TamaguiButton, {
  variants: {
    disabled: {
      true: {
        backgroundColor: '$gray5',
        borderColor: '$gray5',
        color: '$gray10',
        opacity: 1,
      },
    },
  } as const,
});
