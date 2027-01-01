import { TamaguiProvider, Theme } from 'tamagui';
import { Drawer } from 'expo-router/drawer';
import { Stack } from 'expo-router';
import { DrawerToggleButton } from '@react-navigation/drawer';
import { tamaguiConfig } from '../tamagui.config';
import { useEffect, useState } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFonts } from 'expo-font';
import { Heebo_400Regular } from '@expo-google-fonts/heebo/400Regular';
import { Heebo_500Medium } from '@expo-google-fonts/heebo/500Medium';
import { Heebo_600SemiBold } from '@expo-google-fonts/heebo/600SemiBold';
import { Heebo_700Bold } from '@expo-google-fonts/heebo/700Bold';
import { Heebo_800ExtraBold } from '@expo-google-fonts/heebo/800ExtraBold';
import { Heebo_900Black } from '@expo-google-fonts/heebo/900Black';
import { AppDrawerContent } from '../src/ui/AppDrawerContent';
import { useSession } from '../src/features/auth/useSession';
import { appTheme } from '../src/ui/theme';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { initializeI18n } from '../src/i18n';
import { AssistantDrawer } from '../src/features/ai/AssistantDrawer';

export default function RootLayout() {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language !== 'en';
  const [i18nReady, setI18nReady] = useState(false);
  const { user, loading } = useSession();
  const { width } = useWindowDimensions();
  const permanentDrawer = Platform.OS === 'web' && width >= 960;
  const [fontsLoaded, fontError] = useFonts({
    Heebo: Heebo_400Regular,
    Heebo_500Medium,
    Heebo_600SemiBold,
    Heebo_700Bold,
    Heebo_800ExtraBold,
    Heebo_900Black,
  });

  useEffect(() => {
    void initializeI18n().finally(() => setI18nReady(true));
    if (Platform.OS === 'web') {
      document.documentElement.style.fontFamily = 'Heebo, sans-serif';
      document.body.style.fontFamily = 'Heebo, sans-serif';
    }
  }, []);
  if (fontError) throw fontError;
  if (!i18nReady || !fontsLoaded) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <TamaguiProvider config={tamaguiConfig}>
        <Theme name="light">
          {loading || !user ? (
            <Stack screenOptions={{ headerShown: false }} />
          ) : (
            <View
              style={{
                flex: 1,
                width: '100%',
                minWidth: 0,
                flexDirection: isRtl ? 'row-reverse' : 'row',
                direction: isRtl ? 'rtl' : 'ltr',
              }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Drawer
                  drawerContent={(props) => <AppDrawerContent {...props} />}
                  screenOptions={{
                    drawerPosition: isRtl ? 'right' : 'left',
                    drawerType: permanentDrawer ? 'permanent' : 'front',
                    drawerStyle: {
                      width: appTheme.layout.sidebarWidth,
                      backgroundColor: appTheme.color.sidebar,
                    },
                    drawerActiveTintColor: appTheme.color.accent,
                    drawerInactiveTintColor: appTheme.color.ink,
                    drawerActiveBackgroundColor: appTheme.color.surface,
                    drawerLabelStyle: { fontFamily: 'Heebo', textAlign: isRtl ? 'right' : 'left' },
                    drawerItemStyle: { borderRadius: appTheme.radius.control, marginHorizontal: 8 },
                    headerShown: !permanentDrawer,
                    headerTitle: t('appName'),
                    headerTitleStyle: {
                      color: appTheme.color.heading,
                      fontFamily: 'Heebo',
                      fontWeight: '700',
                    },
                    headerLeft: () => null,
                    headerRight: () => (
                      <DrawerToggleButton
                        tintColor={appTheme.color.heading}
                        accessibilityLabel={t('navigation.openMenu')}
                      />
                    ),
                    headerStyle: { backgroundColor: appTheme.color.surface },
                    sceneStyle: {
                      backgroundColor: appTheme.color.canvas,
                      direction: isRtl ? 'rtl' : 'ltr',
                    },
                  }}
                >
                  <Drawer.Screen
                    name="index"
                    options={{
                      title: t('navigation.calendarTitle'),
                      drawerLabel: t('navigation.calendar'),
                      drawerIcon: ({ color, size }) => (
                        <Ionicons name="calendar-outline" color={color} size={size} />
                      ),
                    }}
                  />
                  <Drawer.Screen
                    name="trips"
                    options={{
                      title: t('navigation.trips'),
                      drawerLabel: t('navigation.trips'),
                      drawerIcon: ({ color, size }) => (
                        <Ionicons name="car-outline" color={color} size={size} />
                      ),
                    }}
                  />
                  <Drawer.Screen
                    name="customers"
                    options={{
                      title: t('navigation.customers'),
                      drawerLabel: t('navigation.customers'),
                      drawerIcon: ({ color, size }) => (
                        <Ionicons name="people-outline" color={color} size={size} />
                      ),
                    }}
                  />
                  <Drawer.Screen
                    name="fleet"
                    options={{
                      title: t('navigation.fleet'),
                      drawerLabel: t('navigation.fleet'),
                      drawerIcon: ({ color, size }) => (
                        <Ionicons name="bus-outline" color={color} size={size} />
                      ),
                    }}
                  />
                  <Drawer.Screen
                    name="finance"
                    options={{
                      title: t('navigation.finance'),
                      drawerLabel: t('navigation.finance'),
                      drawerIcon: ({ color, size }) => (
                        <Ionicons name="wallet-outline" color={color} size={size} />
                      ),
                    }}
                  />
                  <Drawer.Screen
                    name="reports"
                    options={{
                      title: t('navigation.reports'),
                      drawerLabel: t('navigation.reports'),
                      drawerIcon: ({ color, size }) => (
                        <Ionicons name="bar-chart-outline" color={color} size={size} />
                      ),
                    }}
                  />
                  <Drawer.Screen
                    name="payments"
                    options={{
                      title: t('navigation.payments'),
                      drawerLabel: t('navigation.payments'),
                      drawerIcon: ({ color, size }) => (
                        <Ionicons name="card-outline" color={color} size={size} />
                      ),
                    }}
                  />
                  <Drawer.Screen
                    name="recurrences"
                    options={{
                      title: t('navigation.recurrences'),
                      drawerLabel: t('navigation.recurrences'),
                      drawerIcon: ({ color, size }) => (
                        <Ionicons name="repeat-outline" color={color} size={size} />
                      ),
                    }}
                  />
                  <Drawer.Screen
                    name="settings"
                    options={{
                      title: t('navigation.settings'),
                      drawerLabel: t('navigation.settings'),
                      drawerIcon: ({ color, size }) => (
                        <Ionicons name="settings-outline" color={color} size={size} />
                      ),
                    }}
                  />
                </Drawer>
              </View>
              <AssistantDrawer userId={user.uid} isRtl={isRtl} />
            </View>
          )}
        </Theme>
      </TamaguiProvider>
    </GestureHandlerRootView>
  );
}
