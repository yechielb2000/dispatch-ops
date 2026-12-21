import { useState } from 'react';
import { Platform, Pressable, ScrollView, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter, type Href } from 'expo-router';
import { Paragraph, XStack, YStack } from 'tamagui';
import { signOut } from 'firebase/auth';
import { useSession } from '../features/auth/useSession';
import { auth } from '../lib/firebase';
import { appTheme } from './theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
interface NavigationItem {
  label: string;
  href: Href;
  icon: IconName;
}

const primaryItems: NavigationItem[] = [
  { label: 'יומן', href: '/', icon: 'calendar-outline' },
  { label: 'נסיעות', href: '/trips', icon: 'car-outline' },
  { label: 'לקוחות', href: '/customers', icon: 'people-outline' },
  { label: 'צי רכב ונהגים', href: '/fleet', icon: 'bus-outline' },
  { label: 'כספים', href: '/finance', icon: 'wallet-outline' },
  { label: 'דוחות', href: '/reports', icon: 'bar-chart-outline' },
];

const secondaryItems: NavigationItem[] = [
  { label: 'תשלומים וגבייה', href: '/payments', icon: 'card-outline' },
  { label: 'נסיעות חוזרות', href: '/recurrences', icon: 'repeat-outline' },
];

const settingsItem: NavigationItem = { label: 'הגדרות', href: '/settings', icon: 'settings-outline' };

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading } = useSession();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const pathname = usePathname();
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);

  if (loading || !user) return <>{children}</>;

  const navigate = (href: Href) => router.push(href);
  const active = (href: Href) => pathname === href;
  const compactSidebar = width < 720;
  const logout = async () => {
    setLoggingOut(true);
    setLogoutError('');
    try {
      await signOut(auth);
    } catch (cause) {
      setLogoutError(cause instanceof Error ? cause.message : 'היציאה מהחשבון נכשלה');
    } finally {
      setLoggingOut(false);
    }
  };

  if (Platform.OS === 'web') {
    return (
      <XStack flex={1} minHeight="100vh" backgroundColor={appTheme.color.canvas} direction="ltr">
        <YStack flex={1} minWidth={0} direction="rtl">
          {children}
        </YStack>
        <YStack
          width={compactSidebar ? appTheme.layout.compactSidebarWidth : appTheme.layout.sidebarWidth}
          flexShrink={0}
          height="100vh"
          backgroundColor={appTheme.color.sidebar}
          borderLeftWidth={1}
          borderColor={appTheme.color.separator}
          direction="rtl"
        >
          <XStack
            height={58}
            paddingHorizontal="$4"
            alignItems="center"
            justifyContent="flex-start"
            backgroundColor={appTheme.color.sidebarHeader}
          >
            <Paragraph color="white" fontSize="$5" fontWeight="800">
              {compactSidebar ? 'נ' : 'ניהול נסיעות'}
            </Paragraph>
          </XStack>
          <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
            <YStack paddingHorizontal="$3" paddingTop="$3" gap="$1">
              {!compactSidebar ? (
                <Paragraph paddingHorizontal="$2" paddingVertical="$2" color={appTheme.color.ink} fontSize="$2" fontWeight="700">
                  תפריט ראשי
                </Paragraph>
              ) : null}
              {primaryItems.map((item) => {
                const isActive = active(item.href);
                return (
                  <Pressable
                    key={String(item.href)}
                    accessibilityRole="link"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected: isActive }}
                    onPress={() => navigate(item.href)}
                    style={{
                      minHeight: 42,
                      paddingHorizontal: compactSidebar ? 0 : 10,
                      borderRadius: appTheme.radius.control,
                      backgroundColor: isActive ? appTheme.color.surface : 'transparent',
                      borderRightWidth: isActive ? 3 : 3,
                      borderRightColor: isActive ? appTheme.color.accent : 'transparent',
                      justifyContent: 'center',
                    }}
                  >
                    <XStack alignItems="center" justifyContent={compactSidebar ? 'center' : 'space-between'} gap="$3">
                      {!compactSidebar ? (
                        <Paragraph
                          color={isActive ? appTheme.color.accent : appTheme.color.ink}
                          fontWeight={isActive ? '700' : '500'}
                          fontSize="$3"
                        >
                          {item.label}
                        </Paragraph>
                      ) : null}
                      <Ionicons name={item.icon} size={19} color={isActive ? appTheme.color.accent : appTheme.color.muted} />
                    </XStack>
                  </Pressable>
                );
              })}
            </YStack>
            <YStack marginHorizontal="$3" marginTop="$3" paddingTop="$3" gap="$1" borderTopWidth={1} borderColor={appTheme.color.separator}>
              {!compactSidebar ? (
                <Paragraph paddingHorizontal="$2" paddingVertical="$2" color={appTheme.color.muted} fontSize="$2" fontWeight="700">
                  כלים נוספים
                </Paragraph>
              ) : null}
              {secondaryItems.map((item) => {
                const isActive = active(item.href);
                return (
                  <Pressable
                    key={String(item.href)}
                    accessibilityRole="link"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected: isActive }}
                    onPress={() => navigate(item.href)}
                    style={{
                      minHeight: 42,
                      paddingHorizontal: compactSidebar ? 0 : 10,
                      borderRadius: appTheme.radius.control,
                      backgroundColor: isActive ? appTheme.color.surface : 'transparent',
                      justifyContent: 'center',
                    }}
                  >
                    <XStack alignItems="center" justifyContent={compactSidebar ? 'center' : 'space-between'} gap="$3">
                      {!compactSidebar ? <Paragraph color={isActive ? appTheme.color.accent : appTheme.color.ink}>{item.label}</Paragraph> : null}
                      <Ionicons name={item.icon} size={19} color={isActive ? appTheme.color.accent : appTheme.color.muted} />
                    </XStack>
                  </Pressable>
                );
              })}
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={settingsItem.label}
                accessibilityState={{ selected: active(settingsItem.href) }}
                onPress={() => navigate(settingsItem.href)}
                style={{
                  minHeight: 42,
                  paddingHorizontal: compactSidebar ? 0 : 10,
                  borderRadius: appTheme.radius.control,
                  backgroundColor: active(settingsItem.href) ? appTheme.color.surface : 'transparent',
                  justifyContent: 'center',
                }}
              >
                <XStack alignItems="center" justifyContent={compactSidebar ? 'center' : 'space-between'} gap="$3">
                  {!compactSidebar ? (
                    <Paragraph color={active(settingsItem.href) ? appTheme.color.accent : appTheme.color.ink} fontWeight={active(settingsItem.href) ? '700' : '500'}>
                      {settingsItem.label}
                    </Paragraph>
                  ) : null}
                  <Ionicons name={settingsItem.icon} size={19} color={active(settingsItem.href) ? appTheme.color.accent : appTheme.color.muted} />
                </XStack>
              </Pressable>
            </YStack>
            <YStack marginTop="auto" padding="$3" gap="$2">
              {!compactSidebar ? (
                <Paragraph color={appTheme.color.muted} fontSize="$2" numberOfLines={1} textAlign="right">
                  {user.displayName || user.email || ''}
                </Paragraph>
              ) : null}
              {logoutError ? <Paragraph color={appTheme.color.danger} fontSize="$2">{logoutError}</Paragraph> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="יציאה מהמערכת"
                disabled={loggingOut}
                onPress={logout}
                style={{
                  minHeight: 40,
                  justifyContent: 'center',
                  paddingHorizontal: 10,
                  borderRadius: appTheme.radius.control,
                  backgroundColor: loggingOut ? appTheme.color.disabled : 'transparent',
                }}
              >
                <XStack alignItems="center" justifyContent={compactSidebar ? 'center' : 'space-between'}>
                  {!compactSidebar ? <Paragraph color={loggingOut ? appTheme.color.surface : appTheme.color.ink}>{loggingOut ? 'יוצא…' : 'יציאה'}</Paragraph> : null}
                  <Ionicons name="log-out-outline" size={19} color={loggingOut ? appTheme.color.surface : appTheme.color.muted} />
                </XStack>
              </Pressable>
            </YStack>
          </ScrollView>
        </YStack>
      </XStack>
    );
  }

  return (
    <YStack flex={1} backgroundColor={appTheme.color.canvas} direction="rtl">
      <YStack backgroundColor={appTheme.color.sidebarHeader} paddingHorizontal="$3" paddingVertical="$2" direction="rtl">
        <XStack alignItems="center" justifyContent="space-between" paddingBottom="$2" direction="rtl">
          <Paragraph color="white" fontWeight="800">ניהול נסיעות</Paragraph>
          <Pressable accessibilityRole="button" accessibilityLabel="יציאה מהמערכת" onPress={logout} disabled={loggingOut}>
            <Ionicons name="log-out-outline" size={20} color={loggingOut ? appTheme.color.disabled : 'white'} />
          </Pressable>
        </XStack>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row-reverse', gap: 6 }}>
          {primaryItems.map((item) => (
            <Pressable key={String(item.href)} accessibilityRole="link" accessibilityLabel={item.label} onPress={() => navigate(item.href)}>
              <XStack
                alignItems="center"
                gap="$1"
                paddingHorizontal="$2"
                paddingVertical="$2"
                borderRadius={appTheme.radius.control}
                backgroundColor={active(item.href) ? appTheme.color.heading : 'transparent'}
                direction="rtl"
              >
                <Ionicons name={item.icon} size={16} color="white" />
                <Paragraph color="white" fontSize="$2">{item.label}</Paragraph>
              </XStack>
            </Pressable>
          ))}
          {secondaryItems.map((item) => (
            <Pressable key={String(item.href)} accessibilityRole="link" accessibilityLabel={item.label} onPress={() => navigate(item.href)}>
              <XStack
                alignItems="center"
                gap="$1"
                paddingHorizontal="$2"
                paddingVertical="$2"
                borderRadius={appTheme.radius.control}
                backgroundColor={active(item.href) ? appTheme.color.heading : 'transparent'}
                direction="rtl"
              >
                <Ionicons name={item.icon} size={16} color="white" />
                <Paragraph color="white" fontSize="$2">{item.label}</Paragraph>
              </XStack>
            </Pressable>
          ))}
          <Pressable accessibilityRole="link" accessibilityLabel={settingsItem.label} onPress={() => navigate(settingsItem.href)}>
            <XStack
              alignItems="center"
              gap="$1"
              paddingHorizontal="$2"
              paddingVertical="$2"
              borderRadius={appTheme.radius.control}
              backgroundColor={active(settingsItem.href) ? appTheme.color.heading : 'transparent'}
              direction="rtl"
            >
              <Ionicons name={settingsItem.icon} size={16} color="white" />
              <Paragraph color="white" fontSize="$2">{settingsItem.label}</Paragraph>
            </XStack>
          </Pressable>
        </ScrollView>
        {logoutError ? <Paragraph color={appTheme.color.danger}>{logoutError}</Paragraph> : null}
      </YStack>
      <YStack flex={1} minHeight={0}>{children}</YStack>
    </YStack>
  );
}
