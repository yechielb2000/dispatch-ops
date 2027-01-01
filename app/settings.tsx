import { useEffect, useState } from 'react';
import { Image, Platform, ScrollView, Switch, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Card, Paragraph, XStack, YStack } from 'tamagui';
import { Button } from '../src/ui/Button';
import { H1, H2 } from '../src/ui/Headings';
import { useSession } from '../src/features/auth/useSession';
import { firebaseConfigured } from '../src/lib/firebase';
import { PageHeader } from '../src/ui/PageHeader';
import { listenBusinessSettings, saveBusinessSettings } from '../src/features/settings/repository';
import {
  CALENDAR_EVENTS_SCOPE,
  DRIVE_FILE_SCOPE,
  requestGoogleAccessToken,
} from '../src/features/integrations/googleAuthorization';
import { uploadLogoToDrive } from '../src/features/integrations/googleDrive';
import { syncTripsToGoogleCalendar } from '../src/features/calendar/googleCalendarSync';
import { FormInput } from '../src/ui/FormInput';
import { useForm, useController } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { desktopUpdates, type UpdateCheckResult } from '../src/features/settings/desktopUpdates';
import { useTranslation } from 'react-i18next';

const settingsSchema = z.object({
  businessName: z.string(),
  phone: z.string(),
  email: z.string().trim().email('יש להזין כתובת אימייל תקינה').or(z.literal('')),
  address: z.string(),
  vatPercent: z.string().refine((value) => {
    const rawValue = value.trim();
    if (!rawValue) return true;
    const percent = Number(rawValue);
    return (
      /^\d+(?:\.\d{1,2})?$/.test(rawValue) &&
      Number.isFinite(percent) &&
      percent >= 0 &&
      percent <= 100
    );
  }, 'יש להזין אחוז מע״מ בין 0 ל־100, עד שתי ספרות אחרי הנקודה'),
  calendarSyncEnabled: z.boolean(),
  logoDriveFileId: z.string(),
});
type SettingsFormValues = z.infer<typeof settingsSchema>;
const defaultSettings: SettingsFormValues = {
  businessName: '',
  phone: '',
  email: '',
  address: '',
  vatPercent: '',
  calendarSyncEnabled: false,
  logoDriveFileId: '',
};

export default function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { user, loading } = useSession();
  const { control, handleSubmit, reset, setValue, watch } = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: defaultSettings,
  });
  const calendarSyncField = useController({ control, name: 'calendarSyncEnabled' }).field;
  const calendarSyncEnabled = watch('calendarSyncEnabled');
  const logoDriveFileId = watch('logoDriveFileId');
  const [calendarSyncApproved, setCalendarSyncApproved] = useState(false);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [desktopVersion, setDesktopVersion] = useState<string | null>(null);
  const [updateCheck, setUpdateCheck] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);

  useEffect(() => {
    if (!desktopUpdates) return;
    void desktopUpdates
      .getVersion()
      .then(setDesktopVersion)
      .catch(() => setDesktopVersion('—'));
  }, []);

  const checkForDesktopUpdates = async () => {
    if (!desktopUpdates) return;
    setCheckingUpdates(true);
    setUpdateCheck(null);
    try {
      setUpdateCheck(await desktopUpdates.checkForUpdates());
    } catch (cause) {
      setUpdateCheck({
        status: 'error',
        message: cause instanceof Error ? cause.message : String(cause),
      });
    } finally {
      setCheckingUpdates(false);
    }
  };

  const installDesktopUpdate = async () => {
    if (!desktopUpdates) return;
    setInstallingUpdate(true);
    try {
      const result = await desktopUpdates.installUpdate();
      if (result.status === 'error')
        setUpdateCheck({
          status: 'error',
          message: result.message ?? t('settingsUi.downloadFailed'),
        });
      else if (result.status === 'unavailable')
        setUpdateCheck({ status: 'error', message: t('settingsUi.updateUnavailable') });
    } catch (cause) {
      setUpdateCheck({
        status: 'error',
        message: cause instanceof Error ? cause.message : String(cause),
      });
    } finally {
      setInstallingUpdate(false);
    }
  };

  const openDesktopLogs = async () => {
    if (!desktopUpdates) return;
    try {
      await desktopUpdates.openLogs();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  useEffect(() => {
    if (!user) return;
    return listenBusinessSettings(
      (value) => {
        reset({
          businessName: value.name,
          phone: value.phone ?? '',
          email: value.email ?? '',
          address: value.address ?? '',
          vatPercent:
            value.defaultVatRateBasisPoints === undefined
              ? ''
              : (value.defaultVatRateBasisPoints / 100).toFixed(2).replace(/\.?0+$/, ''),
          calendarSyncEnabled: value.calendarSyncEnabled,
          logoDriveFileId: value.logoDriveFileId ?? '',
        });
        setCalendarSyncApproved(value.calendarSyncEnabled);
        setLoadingSettings(false);
      },
      (cause) => {
        setError(cause.message);
        setLoadingSettings(false);
      },
    );
  }, [user]);

  useEffect(() => {
    if (!loading && !user) router.replace('/');
  }, [loading, router, user]);

  const save = async (values: SettingsFormValues) => {
    const rawRate = values.vatPercent.trim();
    let defaultVatRateBasisPoints: number | undefined;
    if (rawRate) {
      defaultVatRateBasisPoints = Math.round(Number(rawRate) * 100);
    }

    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (calendarSyncEnabled && !calendarSyncApproved)
        await requestGoogleAccessToken(CALENDAR_EVENTS_SCOPE);
      await saveBusinessSettings({
        name: values.businessName,
        phone: values.phone,
        email: values.email,
        address: values.address,
        defaultVatRateBasisPoints,
        defaultCalendarView: 'month',
        calendarSyncEnabled,
        logoDriveFileId: values.logoDriveFileId || undefined,
      });
      setCalendarSyncApproved(calendarSyncEnabled);
      setNotice(calendarSyncEnabled ? t('settingsUi.savedCalendar') : t('settingsUi.saved'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('settingsUi.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const syncCalendar = async () => {
    if (!calendarSyncApproved || !calendarSyncEnabled) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const token = await requestGoogleAccessToken(CALENDAR_EVENTS_SCOPE);
      const count = await syncTripsToGoogleCalendar(token);
      setNotice(t('settingsUi.synced', { count }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('settingsUi.syncFailed'));
    } finally {
      setSaving(false);
    }
  };

  const GoogleCalendarLogo = () => (
    <Image
      source={require('../assets/google-calendar.png')}
      accessibilityLabel="Google Calendar"
      style={{ width: 40, height: 40 }}
    />
  );

  const selectLogo = async () => {
    setError('');
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) throw new Error(t('settingsUi.photoPermission'));
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        base64: true,
        quality: 0.85,
        allowsEditing: false,
      });
      if (result.canceled) return;
      const image = result.assets[0];
      if (!image?.base64) throw new Error(t('settingsUi.readImageFailed'));
      const mimeType = image.mimeType ?? 'image/jpeg';
      if (mimeType !== 'image/png' && mimeType !== 'image/jpeg')
        throw new Error(t('settingsUi.imageType'));
      setSaving(true);
      const token = await requestGoogleAccessToken(DRIVE_FILE_SCOPE);
      const fileId = await uploadLogoToDrive(token, image.base64, mimeType);
      setValue('logoDriveFileId', fileId, { shouldDirty: true });
      setNotice(t('settingsUi.logoUploaded'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('settingsUi.logoFailed'));
    } finally {
      setSaving(false);
    }
  };

  if (!firebaseConfigured || loading || !user) {
    return (
      <YStack flex={1} alignItems="center" justifyContent="center">
        <Paragraph>
          {!firebaseConfigured ? 'יש להגדיר את פרטי Firebase בקובץ ‎.env‎.' : 'טוען…'}
        </Paragraph>
      </YStack>
    );
  }

  return (
    <YStack flex={1} backgroundColor="$gray1">
      <PageHeader title={t('settings.title')} description={t('settings.description')} />
      <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center' }}>
        <YStack width="100%" maxWidth={800} gap="$4">
          <Card elevate padding="$4" gap="$3">
            <H2>{t('settings.languageTitle')}</H2>
            <Paragraph color="$gray10">{t('settings.languageDescription')}</Paragraph>
            <XStack
              alignItems="center"
              gap="$3"
              flexWrap="wrap"
              accessibilityRole="radiogroup"
              accessibilityLabel={t('settings.language')}
            >
              <Button
                theme={i18n.language.startsWith('he') ? 'blue' : undefined}
                accessibilityRole="radio"
                accessibilityState={{ selected: i18n.language.startsWith('he') }}
                onPress={() => void i18n.changeLanguage('he')}
              >
                {t('settings.hebrew')}
              </Button>
              <Button
                theme={i18n.language.startsWith('en') ? 'blue' : undefined}
                accessibilityRole="radio"
                accessibilityState={{ selected: i18n.language.startsWith('en') }}
                onPress={() => void i18n.changeLanguage('en')}
              >
                {t('settings.english')}
              </Button>
            </XStack>
            {Platform.OS === 'android' ? (
              <Paragraph color="$gray10">{t('settings.languageRestart')}</Paragraph>
            ) : null}
          </Card>
          {desktopUpdates ? (
            <Card elevate padding="$4" gap="$3">
              <H2>{t('settingsUi.updates')}</H2>
              <XStack alignItems="center" justifyContent="space-between" gap="$3" direction="rtl">
                <Paragraph>
                  {t('settingsUi.version', { version: desktopVersion ?? t('common.loading') })}
                </Paragraph>
                <XStack alignItems="center" gap="$2">
                  <Button
                    size="$3"
                    circular
                    onPress={openDesktopLogs}
                    accessibilityLabel={t('settingsUi.openLogs')}
                  >
                    <MaterialCommunityIcons
                      name="file-document-outline"
                      size={18}
                      color="#334155"
                    />
                  </Button>
                  <Button
                    size="$3"
                    circular
                    onPress={checkForDesktopUpdates}
                    disabled={checkingUpdates || installingUpdate}
                    accessibilityLabel={t('settingsUi.check')}
                  >
                    <MaterialCommunityIcons name="update" size={18} color="#334155" />
                  </Button>
                  {updateCheck?.status === 'available' ? (
                    <Button
                      size="$3"
                      circular
                      theme="blue"
                      onPress={installDesktopUpdate}
                      disabled={installingUpdate}
                      accessibilityLabel={t('settingsUi.install')}
                    >
                      <MaterialCommunityIcons name="download" size={18} color="#ffffff" />
                    </Button>
                  ) : null}
                </XStack>
              </XStack>
              {updateCheck?.status === 'current' ? (
                <Paragraph>{t('settingsUi.current')}</Paragraph>
              ) : null}
              {updateCheck?.status === 'available' ? (
                <Paragraph>
                  {installingUpdate
                    ? t('settingsUi.downloading')
                    : t('settingsUi.available', { version: updateCheck.version })}
                </Paragraph>
              ) : null}
              {updateCheck?.status === 'checking' ? (
                <Paragraph>{t('settingsUi.alreadyChecking')}</Paragraph>
              ) : null}
              {checkingUpdates ? <Paragraph>{t('settingsUi.checking')}</Paragraph> : null}
              {updateCheck?.status === 'unavailable' ? (
                <Paragraph>{t('settingsUi.unavailable')}</Paragraph>
              ) : null}
              {updateCheck?.status === 'error' ? (
                <Paragraph color="$red10">
                  {t('settingsUi.checkFailed', { message: updateCheck.message })}
                </Paragraph>
              ) : null}
            </Card>
          ) : null}
          {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
          {notice ? <Paragraph color="$blue9">{notice}</Paragraph> : null}
          <Card elevate padding="$4" gap="$3">
            <H2>{t('settingsUi.businessDetails')}</H2>
            <FormInput
              control={control}
              name="businessName"
              placeholder={t('settingsUi.businessName')}
            />
            <FormInput
              control={control}
              name="phone"
              placeholder={t('settingsUi.phone')}
              keyboardType="phone-pad"
            />
            <FormInput
              control={control}
              name="email"
              placeholder={t('settingsUi.email')}
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <FormInput control={control} name="address" placeholder={t('settingsUi.address')} />
          </Card>
          <Card elevate padding="$4" gap="$3">
            <H2>{t('settingsUi.pdfLogo')}</H2>
            <Paragraph color="$gray10">{t('settingsUi.logoDescription')}</Paragraph>
            <Button onPress={selectLogo} disabled={saving || loadingSettings}>
              {t('settingsUi.chooseLogo')}
            </Button>
            <Paragraph>
              {logoDriveFileId ? t('settingsUi.logoSelected') : t('settingsUi.noLogo')}
            </Paragraph>
          </Card>
          <Card elevate padding="$4" gap="$3">
            <H2>{t('settingsUi.financial')}</H2>
            <Paragraph>{t('settingsUi.vatRate')}</Paragraph>
            <FormInput
              control={control}
              name="vatPercent"
              placeholder={t('settingsUi.notSet')}
              keyboardType="decimal-pad"
            />
            <Paragraph color="$gray10">{t('settingsUi.vatHelp')}</Paragraph>
            <Paragraph>{t('settingsUi.currency')}</Paragraph>
          </Card>
          <Card elevate padding="$4" gap="$3">
            <H2>{t('settingsUi.calendar')}</H2>
            <Paragraph>{t('settingsUi.defaultView')}</Paragraph>
            <Paragraph color="$gray10">{t('settingsUi.calendarViews')}</Paragraph>
            <Paragraph color="$gray10">{t('settingsUi.timezone')}</Paragraph>
          </Card>
          <Card elevate padding="$4" gap="$3">
            <H2>{t('settingsUi.connections')}</H2>
            <XStack alignItems="center" justifyContent="space-between" gap="$3" direction="rtl">
              <YStack flex={1} gap="$1">
                <Paragraph fontWeight="700">{t('settingsUi.calendarSync')}</Paragraph>
                <Paragraph color="$gray10">
                  {calendarSyncEnabled ? t('settingsUi.syncEnabled') : t('settingsUi.syncDisabled')}
                </Paragraph>
              </YStack>
              <XStack alignItems="center" gap="$3" direction="ltr">
                <GoogleCalendarLogo />
                <Switch
                  value={calendarSyncField.value}
                  onValueChange={calendarSyncField.onChange}
                  disabled={saving || loadingSettings}
                  accessibilityLabel={t('settingsUi.calendarSync')}
                  trackColor={{ false: '#94a3b8', true: '#4285f4' }}
                  thumbColor="#ffffff"
                  ios_backgroundColor="#94a3b8"
                />
              </XStack>
            </XStack>
            <Paragraph color="$gray10">{t('settingsUi.driveLogoNote')}</Paragraph>
            {calendarSyncEnabled && calendarSyncApproved ? (
              <Button onPress={syncCalendar} disabled={saving || loadingSettings}>
                {t('settingsUi.syncNow')}
              </Button>
            ) : null}
          </Card>
          {loadingSettings ? <Paragraph>{t('settingsUi.loading')}</Paragraph> : null}
          <Button theme="blue" onPress={handleSubmit(save)} disabled={saving || loadingSettings}>
            {saving ? t('settingsUi.saving') : t('settingsUi.save')}
          </Button>
        </YStack>
      </ScrollView>
    </YStack>
  );
}
