import { TamaguiProvider, Theme } from 'tamagui';
import { Stack } from 'expo-router';
import { tamaguiConfig } from '../tamagui.config';
import { useEffect } from 'react';
import { I18nManager, Platform } from 'react-native';

export default function RootLayout() {
  useEffect(() => { if (Platform.OS !== 'web' && !I18nManager.isRTL) I18nManager.allowRTL(true); }, []);
  return <TamaguiProvider config={tamaguiConfig}><Theme name="light"><Stack screenOptions={{ headerShown: false }} /></Theme></TamaguiProvider>;
}
