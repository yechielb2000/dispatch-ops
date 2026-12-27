import { TamaguiProvider, Theme } from 'tamagui';
import { Drawer } from 'expo-router/drawer';
import { Stack } from 'expo-router';
import { DrawerToggleButton } from '@react-navigation/drawer';
import { tamaguiConfig } from '../tamagui.config';
import { useEffect } from 'react';
import { I18nManager, Platform, useWindowDimensions } from 'react-native';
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

export default function RootLayout() {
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
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <TamaguiProvider config={tamaguiConfig}>
        <Theme name="light">
          {loading || !user ? (
            <Stack screenOptions={{ headerShown: false }} />
          ) : (
            <Drawer
              drawerContent={(props) => <AppDrawerContent {...props} />}
              screenOptions={{
                drawerPosition: 'right',
                drawerType: permanentDrawer ? 'permanent' : 'front',
                drawerStyle: {
                  width: appTheme.layout.sidebarWidth,
                  backgroundColor: appTheme.color.sidebar,
                },
                drawerActiveTintColor: appTheme.color.accent,
                drawerInactiveTintColor: appTheme.color.ink,
                drawerActiveBackgroundColor: appTheme.color.surface,
                drawerLabelStyle: { fontFamily: 'Heebo', textAlign: 'right' },
                drawerItemStyle: { borderRadius: appTheme.radius.control, marginHorizontal: 8 },
                headerShown: !permanentDrawer,
                headerTitle: 'ניהול נסיעות',
                headerTitleStyle: {
                  color: appTheme.color.heading,
                  fontFamily: 'Heebo',
                  fontWeight: '700',
                },
                headerLeft: () => null,
                headerRight: () => (
                  <DrawerToggleButton
                    tintColor={appTheme.color.heading}
                    accessibilityLabel="פתיחת תפריט"
                  />
                ),
                headerStyle: { backgroundColor: appTheme.color.surface },
                sceneStyle: { backgroundColor: appTheme.color.canvas },
              }}
            >
              <Drawer.Screen
                name="index"
                options={{
                  title: 'יומן תפעולי',
                  drawerLabel: 'יומן',
                  drawerIcon: ({ color, size }) => (
                    <Ionicons name="calendar-outline" color={color} size={size} />
                  ),
                }}
              />
              <Drawer.Screen
                name="trips"
                options={{
                  title: 'נסיעות',
                  drawerLabel: 'נסיעות',
                  drawerIcon: ({ color, size }) => (
                    <Ionicons name="car-outline" color={color} size={size} />
                  ),
                }}
              />
              <Drawer.Screen
                name="customers"
                options={{
                  title: 'לקוחות',
                  drawerLabel: 'לקוחות',
                  drawerIcon: ({ color, size }) => (
                    <Ionicons name="people-outline" color={color} size={size} />
                  ),
                }}
              />
              <Drawer.Screen
                name="fleet"
                options={{
                  title: 'צי רכב ונהגים',
                  drawerLabel: 'צי רכב ונהגים',
                  drawerIcon: ({ color, size }) => (
                    <Ionicons name="bus-outline" color={color} size={size} />
                  ),
                }}
              />
              <Drawer.Screen
                name="finance"
                options={{
                  title: 'כספים',
                  drawerLabel: 'כספים',
                  drawerIcon: ({ color, size }) => (
                    <Ionicons name="wallet-outline" color={color} size={size} />
                  ),
                }}
              />
              <Drawer.Screen
                name="reports"
                options={{
                  title: 'דוחות',
                  drawerLabel: 'דוחות',
                  drawerIcon: ({ color, size }) => (
                    <Ionicons name="bar-chart-outline" color={color} size={size} />
                  ),
                }}
              />
              <Drawer.Screen
                name="payments"
                options={{
                  title: 'תשלומים וגבייה',
                  drawerLabel: 'תשלומים וגבייה',
                  drawerIcon: ({ color, size }) => (
                    <Ionicons name="card-outline" color={color} size={size} />
                  ),
                }}
              />
              <Drawer.Screen
                name="recurrences"
                options={{
                  title: 'נסיעות חוזרות',
                  drawerLabel: 'נסיעות חוזרות',
                  drawerIcon: ({ color, size }) => (
                    <Ionicons name="repeat-outline" color={color} size={size} />
                  ),
                }}
              />
              <Drawer.Screen
                name="settings"
                options={{
                  title: 'הגדרות',
                  drawerLabel: 'הגדרות',
                  drawerIcon: ({ color, size }) => (
                    <Ionicons name="settings-outline" color={color} size={size} />
                  ),
                }}
              />
            </Drawer>
          )}
        </Theme>
      </TamaguiProvider>
    </GestureHandlerRootView>
  );
}
