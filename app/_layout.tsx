import { TamaguiProvider, Theme } from 'tamagui';
import { Stack } from 'expo-router';
import { tamaguiConfig } from '../tamagui.config';
import { useEffect } from 'react';
import { I18nManager, Platform } from 'react-native';
import { AppShell } from '../src/ui/AppShell';
import { useFonts } from 'expo-font';
import { Heebo_400Regular } from '@expo-google-fonts/heebo/400Regular';
import { Heebo_500Medium } from '@expo-google-fonts/heebo/500Medium';
import { Heebo_600SemiBold } from '@expo-google-fonts/heebo/600SemiBold';
import { Heebo_700Bold } from '@expo-google-fonts/heebo/700Bold';
import { Heebo_800ExtraBold } from '@expo-google-fonts/heebo/800ExtraBold';
import { Heebo_900Black } from '@expo-google-fonts/heebo/900Black';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Heebo: Heebo_400Regular,
    Heebo_500Medium,
    Heebo_600SemiBold,
    Heebo_700Bold,
    Heebo_800ExtraBold,
    Heebo_900Black,
  });

  useEffect(() => {
    if (Platform.OS === 'web') {
      document.documentElement.dir = 'rtl';
      document.documentElement.lang = 'he';
      document.body.dir = 'rtl';
      document.body.style.direction = 'rtl';
      document.documentElement.style.fontFamily = 'Heebo, sans-serif';
      document.body.style.fontFamily = 'Heebo, sans-serif';
    } else {
      I18nManager.allowRTL(true);
      if (!I18nManager.isRTL) I18nManager.forceRTL(true);
    }
  }, []);
  if (fontError) throw fontError;
  if (!fontsLoaded) return null;

  return (
    <TamaguiProvider config={tamaguiConfig}>
      <Theme name="light">
        <AppShell>
          <Stack screenOptions={{ headerShown: false }} />
        </AppShell>
      </Theme>
    </TamaguiProvider>
  );
}
