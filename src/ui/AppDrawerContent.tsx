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
import { useTranslation } from 'react-i18next';

export function AppDrawerContent(props: DrawerContentComponentProps) {
  const { user } = useSession();
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language !== 'en';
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
      contentContainerStyle={{ flexGrow: 1, direction: isRtl ? 'rtl' : 'ltr' }}
    >
      <YStack flex={1} direction={isRtl ? 'rtl' : 'ltr'}>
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
            {t('appName')}
          </Paragraph>
        </XStack>
        <YStack paddingTop="$3" paddingHorizontal="$2">
          <DrawerItemList {...props} />
        </YStack>
        <YStack marginTop="auto" padding="$3" gap="$2">
          <XStack alignItems="center" gap="$3" direction="ltr">
            {user?.photoURL ? (
              <Image
                accessibilityLabel={t('homeUi.profileImageLabel')}
                source={{ uri: user.photoURL }}
                style={{ width: 36, height: 36, borderRadius: 18 }}
              />
            ) : (
              <Ionicons name="person-circle-outline" size={38} color={appTheme.color.muted} />
            )}
            <Paragraph
              flex={1}
              color={appTheme.color.muted}
              fontSize="$2"
              numberOfLines={1}
              textAlign={isRtl ? 'right' : 'left'}
            >
              {user?.displayName || user?.email || ''}
            </Paragraph>
          </XStack>
          {logoutError ? (
            <Paragraph color={appTheme.color.danger} fontSize="$2">
              {logoutError}
            </Paragraph>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.logout')}
            disabled={loggingOut}
            onPress={logout}
            style={{
              minHeight: 40,
              justifyContent: 'center',
              paddingHorizontal: 10,
              borderRadius: appTheme.radius.control,
              backgroundColor: loggingOut ? appTheme.color.disabled : appTheme.color.dangerSoft,
            }}
          >
            <XStack alignItems="center" justifyContent="space-between">
              <Paragraph color={loggingOut ? appTheme.color.surface : appTheme.color.danger}>
                {loggingOut ? t('common.loggingOut') : t('common.logout')}
              </Paragraph>
              <Ionicons
                name="log-out-outline"
                size={19}
                color={loggingOut ? appTheme.color.surface : appTheme.color.danger}
              />
            </XStack>
          </Pressable>
        </YStack>
      </YStack>
    </DrawerContentScrollView>
  );
}
