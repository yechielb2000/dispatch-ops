import { useState } from 'react';
import { DrawerContentScrollView, DrawerItemList } from '@react-navigation/drawer';
import type { DrawerContentComponentProps } from '@react-navigation/drawer';
import { signOut } from 'firebase/auth';
import { Image, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Paragraph, XStack, YStack } from 'tamagui';
import { useSession } from '../features/auth/useSession';
import { auth } from '../lib/firebase';
import { appTheme } from './theme';

export function AppDrawerContent(props: DrawerContentComponentProps) {
  const { user } = useSession();
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);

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

  return (
    <DrawerContentScrollView
      {...props}
      style={{ backgroundColor: appTheme.color.sidebar }}
      contentContainerStyle={{ flexGrow: 1, direction: 'rtl' }}
    >
      <YStack flex={1} direction="rtl">
        <XStack
          height={58}
          paddingHorizontal="$4"
          alignItems="center"
          gap="$3"
          backgroundColor={appTheme.color.sidebarHeader}
        >
          <Image
            accessibilityLabel="Dispatch Ops"
            source={require('../../assets/branding/app-icon.png')}
            resizeMode="contain"
            style={{ width: 36, height: 36, borderRadius: 6 }}
          />
          <Paragraph color="white" fontSize="$5" fontWeight="800">
            ניהול נסיעות
          </Paragraph>
        </XStack>
        <YStack paddingTop="$3" paddingHorizontal="$2">
          <DrawerItemList {...props} />
        </YStack>
        <YStack marginTop="auto" padding="$3" gap="$2">
          <Paragraph color={appTheme.color.muted} fontSize="$2" numberOfLines={1} textAlign="right">
            {user?.displayName || user?.email || ''}
          </Paragraph>
          {logoutError ? (
            <Paragraph color={appTheme.color.danger} fontSize="$2">
              {logoutError}
            </Paragraph>
          ) : null}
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
            <XStack alignItems="center" justifyContent="space-between">
              <Paragraph color={loggingOut ? appTheme.color.surface : appTheme.color.ink}>
                {loggingOut ? 'יוצא…' : 'יציאה'}
              </Paragraph>
              <Ionicons
                name="log-out-outline"
                size={19}
                color={loggingOut ? appTheme.color.surface : appTheme.color.muted}
              />
            </XStack>
          </Pressable>
        </YStack>
      </YStack>
    </DrawerContentScrollView>
  );
}
