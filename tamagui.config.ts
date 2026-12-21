import { createFont, createTamagui } from 'tamagui';
import { config } from '@tamagui/config/v3';
import { appTheme } from './src/ui/theme';

const heeboFont = {
  ...config.fonts.body,
  family: 'Heebo',
  face: {
    400: { normal: 'Heebo' },
    500: { normal: 'Heebo_500Medium' },
    600: { normal: 'Heebo_600SemiBold' },
    700: { normal: 'Heebo_700Bold' },
    800: { normal: 'Heebo_800ExtraBold' },
    900: { normal: 'Heebo_900Black' },
  },
};

const grayscale = {
  gray1: appTheme.color.canvas,
  gray2: appTheme.color.surfaceMuted,
  gray3: appTheme.color.surface,
  gray4: appTheme.color.separator,
  gray5: appTheme.color.disabled,
  gray6: appTheme.color.border,
  gray7: appTheme.color.borderStrong,
  gray8: appTheme.color.gray8,
  gray9: appTheme.color.gray9,
  gray10: appTheme.color.muted,
  gray11: appTheme.color.ink,
  gray12: appTheme.color.heading,
};

const blueScale = {
  blue1: appTheme.color.blue1,
  blue2: appTheme.color.blue2,
  blue3: appTheme.color.accentSoft,
  blue4: appTheme.color.blue4,
  blue5: appTheme.color.blue5,
  blue6: appTheme.color.blue6,
  blue7: appTheme.color.blue7,
  blue8: appTheme.color.blue8,
  blue9: appTheme.color.accent,
  blue10: appTheme.color.accentHover,
  blue11: appTheme.color.accentPressed,
  blue12: appTheme.color.blue12,
};

const semanticColors = { ...grayscale, ...blueScale };

const getBaseTheme = (name: string) => {
  const theme = Object.entries(config.themes).find(([themeName]) => themeName === name)?.[1];
  if (!theme) throw new Error(`The Tamagui ${name} theme is not configured`);
  return theme;
};

const lightTheme = {
  ...config.themes.light,
  background: appTheme.color.surface,
  backgroundHover: appTheme.color.surfaceMuted,
  backgroundPress: appTheme.color.surfacePressed,
  backgroundFocus: appTheme.color.surfaceHover,
  color: appTheme.color.ink,
  colorHover: appTheme.color.muted,
  colorPress: appTheme.color.ink,
  colorFocus: appTheme.color.muted,
  borderColor: appTheme.color.border,
  borderColorHover: appTheme.color.borderStrong,
  borderColorPress: appTheme.color.borderStrong,
  borderColorFocus: appTheme.color.accent,
  placeholderColor: appTheme.color.muted,
  outlineColor: appTheme.color.accent,
  ...semanticColors,
};

const primaryActionTheme = {
  ...config.themes.light_blue,
  ...semanticColors,
  background: appTheme.components.button.primary.background,
  backgroundHover: appTheme.components.button.primary.hover,
  backgroundPress: appTheme.components.button.primary.pressed,
  backgroundFocus: appTheme.components.button.primary.hover,
  color: appTheme.components.button.primary.color,
  colorHover: appTheme.components.button.primary.color,
  colorPress: appTheme.components.button.primary.color,
  colorFocus: appTheme.components.button.primary.color,
};

const primaryButtonTheme = {
  ...getBaseTheme('light_blue_Button'),
  background: appTheme.components.button.primary.background,
  backgroundHover: appTheme.components.button.primary.hover,
  backgroundPress: appTheme.components.button.primary.pressed,
  backgroundFocus: appTheme.components.button.primary.hover,
  borderColor: appTheme.components.button.primary.background,
  borderColorHover: appTheme.components.button.primary.hover,
  borderColorPress: appTheme.components.button.primary.pressed,
  borderColorFocus: appTheme.components.button.primary.hover,
  color: appTheme.components.button.primary.color,
  colorHover: appTheme.components.button.primary.color,
  colorPress: appTheme.components.button.primary.color,
  colorFocus: appTheme.components.button.primary.color,
};

const secondaryActionTheme = {
  ...config.themes.light_blue_alt1,
  ...semanticColors,
  background: appTheme.components.button.secondary.background,
  backgroundHover: appTheme.components.button.secondary.hover,
  backgroundPress: appTheme.components.button.secondary.pressed,
  backgroundFocus: appTheme.components.button.secondary.hover,
  color: appTheme.components.button.secondary.color,
  colorHover: appTheme.components.button.secondary.color,
  colorPress: appTheme.components.button.secondary.color,
  colorFocus: appTheme.components.button.secondary.color,
};

const secondaryButtonTheme = {
  ...getBaseTheme('light_Button'),
  background: appTheme.components.button.secondary.background,
  backgroundHover: appTheme.components.button.secondary.hover,
  backgroundPress: appTheme.components.button.secondary.pressed,
  backgroundFocus: appTheme.components.button.secondary.hover,
  borderColor: appTheme.components.button.secondary.border,
  borderColorHover: appTheme.color.borderStrong,
  borderColorPress: appTheme.color.borderStrong,
  borderColorFocus: appTheme.color.accent,
  color: appTheme.components.button.secondary.color,
  colorHover: appTheme.components.button.secondary.color,
  colorPress: appTheme.components.button.secondary.color,
  colorFocus: appTheme.components.button.secondary.color,
};

const cardTheme = {
  ...getBaseTheme('light_Card'),
  background: appTheme.components.card.background,
  backgroundHover: appTheme.components.card.hover,
  backgroundPress: appTheme.components.card.hover,
  backgroundFocus: appTheme.components.card.hover,
  borderColor: appTheme.components.card.border,
  borderColorHover: appTheme.components.card.border,
  borderColorPress: appTheme.components.card.border,
  borderColorFocus: appTheme.color.accent,
};

const listTheme = {
  ...getBaseTheme('light_ListItem'),
  background: appTheme.components.list.background,
  backgroundHover: appTheme.components.list.hover,
  backgroundPress: appTheme.components.list.pressed,
  backgroundFocus: appTheme.components.list.hover,
  borderColor: appTheme.components.list.border,
  borderColorHover: appTheme.components.list.border,
  borderColorPress: appTheme.components.list.border,
  borderColorFocus: appTheme.color.accent,
};

const inputTheme = {
  ...getBaseTheme('light_Input'),
  background: appTheme.components.input.background,
  backgroundHover: appTheme.components.input.hover,
  backgroundPress: appTheme.components.input.background,
  backgroundFocus: appTheme.components.input.background,
  borderColor: appTheme.components.input.border,
  borderColorHover: appTheme.color.borderStrong,
  borderColorPress: appTheme.components.input.focus,
  borderColorFocus: appTheme.components.input.focus,
  outlineColor: appTheme.components.input.focus,
};

export const tamaguiConfig = createTamagui({
  ...config,
  fonts: {
    ...config.fonts,
    body: createFont(heeboFont),
    heading: createFont({
      ...config.fonts.heading,
      family: 'Heebo',
      face: heeboFont.face,
      color: Object.fromEntries(Array.from({ length: 16 }, (_, index) => [index + 1, '$gray12'])),
    }),
  },
  settings: {
    ...config.settings,
    defaultFont: 'body',
  },
  themes: {
    ...config.themes,
    light: lightTheme,
    light_Button: secondaryButtonTheme,
    light_Card: cardTheme,
    light_ListItem: listTheme,
    light_Input: inputTheme,
    light_blue: primaryActionTheme,
    light_blue_Button: primaryButtonTheme,
    light_blue_active: primaryActionTheme,
    light_blue_active_Button: primaryButtonTheme,
    light_alt1: secondaryActionTheme,
    light_alt1_Button: secondaryButtonTheme,
    light_blue_alt1: secondaryActionTheme,
    light_blue_alt1_Button: secondaryButtonTheme,
  },
});
export default tamaguiConfig;
