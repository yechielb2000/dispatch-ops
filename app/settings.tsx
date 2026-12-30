import { useEffect, useState } from 'react';
import { Image, Platform, ScrollView, Switch, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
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
        setUpdateCheck({ status: 'error', message: result.message ?? 'הורדת העדכון נכשלה' });
      else if (result.status === 'unavailable')
        setUpdateCheck({ status: 'error', message: 'לא ניתן להפעיל את העדכון כרגע' });
    } catch (cause) {
      setUpdateCheck({
        status: 'error',
        message: cause instanceof Error ? cause.message : String(cause),
      });
    } finally {
      setInstallingUpdate(false);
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
      setNotice(
        calendarSyncEnabled
          ? 'ההגדרות נשמרו. כדי להעביר נסיעות ליומן Google, לחצו על ״סנכרון נסיעות עכשיו״.'
          : 'ההגדרות נשמרו. שינוי מע״מ יחול רק על נסיעות חדשות.',
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'שמירת ההגדרות נכשלה');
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
      setNotice(`סונכרנו ${count} נסיעות אל Google Calendar.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'סנכרון Google Calendar נכשל');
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
        if (!permission.granted) throw new Error('יש לאשר גישה לתמונות כדי לבחור לוגו');
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        base64: true,
        quality: 0.85,
        allowsEditing: false,
      });
      if (result.canceled) return;
      const image = result.assets[0];
      if (!image?.base64) throw new Error('לא ניתן לקרוא את קובץ התמונה שנבחר');
      const mimeType = image.mimeType ?? 'image/jpeg';
      if (mimeType !== 'image/png' && mimeType !== 'image/jpeg')
        throw new Error('יש לבחור לוגו בפורמט PNG או JPEG');
      setSaving(true);
      const token = await requestGoogleAccessToken(DRIVE_FILE_SCOPE);
      const fileId = await uploadLogoToDrive(token, image.base64, mimeType);
      setValue('logoDriveFileId', fileId, { shouldDirty: true });
      setNotice('הלוגו הועלה ל־Google Drive. יש לשמור את ההגדרות כדי להשתמש בו בדוחות PDF.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'העלאת הלוגו נכשלה');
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
      <PageHeader title="הגדרות" description="פרטי העסק והעדפות המערכת" />
      <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center' }}>
        <YStack width="100%" maxWidth={800} gap="$4">
          {desktopUpdates ? (
            <Card elevate padding="$4" gap="$3">
              <H2>עדכוני אפליקציה</H2>
              <Paragraph>גרסה מותקנת: {desktopVersion ?? 'טוען…'}</Paragraph>
              <Button
                onPress={checkForDesktopUpdates}
                disabled={checkingUpdates || installingUpdate}
              >
                {checkingUpdates ? 'בודק עדכונים…' : 'בדיקת עדכונים'}
              </Button>
              {updateCheck?.status === 'current' ? <Paragraph>האפליקציה מעודכנת.</Paragraph> : null}
              {updateCheck?.status === 'available' ? (
                <>
                  <Paragraph>גרסה חדשה זמינה: {updateCheck.version}</Paragraph>
                  <Button theme="blue" onPress={installDesktopUpdate} disabled={installingUpdate}>
                    {installingUpdate ? 'מוריד עדכון…' : 'עדכון לגרסה החדשה'}
                  </Button>
                </>
              ) : null}
              {updateCheck?.status === 'checking' ? (
                <Paragraph>בדיקת עדכונים כבר מתבצעת.</Paragraph>
              ) : null}
              {updateCheck?.status === 'unavailable' ? (
                <Paragraph>בדיקת עדכונים זמינה בגרסת Windows המותקנת.</Paragraph>
              ) : null}
              {updateCheck?.status === 'error' ? (
                <Paragraph color="$red10">בדיקת העדכון נכשלה: {updateCheck.message}</Paragraph>
              ) : null}
            </Card>
          ) : null}
          {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
          {notice ? <Paragraph color="$blue9">{notice}</Paragraph> : null}
          <Card elevate padding="$4" gap="$3">
            <H2>פרטי העסק</H2>
            <FormInput control={control} name="businessName" placeholder="שם העסק" />
            <FormInput
              control={control}
              name="phone"
              placeholder="טלפון"
              keyboardType="phone-pad"
            />
            <FormInput
              control={control}
              name="email"
              placeholder="אימייל"
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <FormInput control={control} name="address" placeholder="כתובת" />
          </Card>
          <Card elevate padding="$4" gap="$3">
            <H2>לוגו לדוחות PDF</H2>
            <Paragraph color="$gray10">
              הלוגו יישמר ב־Google Drive של החשבון ויופיע בפינה הימנית העליונה של הדוח.
            </Paragraph>
            <Button onPress={selectLogo} disabled={saving || loadingSettings}>
              בחירת לוגו
            </Button>
            <Paragraph>{logoDriveFileId ? 'נבחר לוגו ב־Google Drive' : 'לא הוגדר לוגו'}</Paragraph>
          </Card>
          <Card elevate padding="$4" gap="$3">
            <H2>הגדרות כספיות</H2>
            <Paragraph>שיעור מע״מ ברירת מחדל (%)</Paragraph>
            <FormInput
              control={control}
              name="vatPercent"
              placeholder="לא מוגדר"
              keyboardType="decimal-pad"
            />
            <Paragraph color="$gray10">
              יש להגדיר את שיעור המע״מ ואת תחולתו מול רואה החשבון. שיעור ריק משבית חישוב מע״מ; שינוי
              יחול רק על נסיעות חדשות או מחיר שאושר מחדש.
            </Paragraph>
            <Paragraph>מטבע: שקל חדש (₪) · עיגול: לאגורה הקרובה</Paragraph>
          </Card>
          <Card elevate padding="$4" gap="$3">
            <H2>לוח שנה</H2>
            <Paragraph>תצוגת ברירת מחדל: חודש</Paragraph>
            <Paragraph color="$gray10">תצוגות יום, שבוע וחודש זמינות בלוח השנה.</Paragraph>
            <Paragraph color="$gray10">אזור זמן: Asia/Jerusalem · שבוע מתחיל ביום ראשון</Paragraph>
          </Card>
          <Card elevate padding="$4" gap="$3">
            <H2>חיבורים</H2>
            <XStack alignItems="center" justifyContent="space-between" gap="$3" direction="rtl">
              <YStack flex={1} gap="$1">
                <Paragraph fontWeight="700">סנכרון נסיעות עם Google Calendar</Paragraph>
                <Paragraph color="$gray10">
                  {calendarSyncEnabled
                    ? 'פעיל. סנכרון נסיעות יופעל לאחר שמירת ההגדרות.'
                    : 'כבוי כברירת מחדל. בהפעלה תתבקש הרשאת Google Calendar.'}
                </Paragraph>
              </YStack>
              <XStack alignItems="center" gap="$3" direction="ltr">
                <GoogleCalendarLogo />
                <Switch
                  value={calendarSyncField.value}
                  onValueChange={calendarSyncField.onChange}
                  disabled={saving || loadingSettings}
                  accessibilityLabel="סנכרון נסיעות עם Google Calendar"
                  trackColor={{ false: '#94a3b8', true: '#4285f4' }}
                  thumbColor="#ffffff"
                  ios_backgroundColor="#94a3b8"
                />
              </XStack>
            </XStack>
            <Paragraph color="$gray10">
              העלאת הלוגו ל־Google Drive מאושרת בנפרד בעת בחירת הקובץ.
            </Paragraph>
            {calendarSyncEnabled && calendarSyncApproved ? (
              <Button onPress={syncCalendar} disabled={saving || loadingSettings}>
                סנכרון נסיעות עכשיו
              </Button>
            ) : null}
          </Card>
          {loadingSettings ? <Paragraph>טוען הגדרות…</Paragraph> : null}
          <Button theme="blue" onPress={handleSubmit(save)} disabled={saving || loadingSettings}>
            {saving ? 'שומר…' : 'שמירת הגדרות'}
          </Button>
        </YStack>
      </ScrollView>
    </YStack>
  );
}
