import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Card, H1, H2, Input, Paragraph, XStack, YStack } from 'tamagui';
import { useSession } from '../src/features/auth/useSession';
import { firebaseConfigured } from '../src/lib/firebase';
import { listenBusinessSettings, saveBusinessSettings } from '../src/features/settings/repository';

export default function SettingsScreen() {
  const router = useRouter();
  const { user, loading } = useSession();
  const [businessName, setBusinessName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [vatPercent, setVatPercent] = useState('');
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!user) return;
    return listenBusinessSettings((value) => {
      setBusinessName(value.name);
      setPhone(value.phone ?? '');
      setEmail(value.email ?? '');
      setAddress(value.address ?? '');
      setVatPercent(value.defaultVatRateBasisPoints === undefined ? '' : (value.defaultVatRateBasisPoints / 100).toFixed(2).replace(/\.?0+$/, ''));
      setLoadingSettings(false);
    }, (cause) => {
      setError(cause.message);
      setLoadingSettings(false);
    });
  }, [user]);

  useEffect(() => {
    if (!loading && !user) router.replace('/');
  }, [loading, router, user]);

  const save = async () => {
    const rawRate = vatPercent.trim();
    let defaultVatRateBasisPoints: number | undefined;
    if (rawRate) {
      const percent = Number(rawRate);
      if (!/^\d+(?:\.\d{1,2})?$/.test(rawRate) || !Number.isFinite(percent) || percent < 0 || percent > 100) {
        setError('יש להזין אחוז מע״מ בין 0 ל־100, עד שתי ספרות אחרי הנקודה');
        return;
      }
      defaultVatRateBasisPoints = Math.round(percent * 100);
    }

    setSaving(true);
    setError('');
    setNotice('');
    try {
      await saveBusinessSettings({
        name: businessName,
        phone,
        email,
        address,
        defaultVatRateBasisPoints,
        defaultCalendarView: 'month',
      });
      setNotice('ההגדרות נשמרו. שינוי מע״מ יחול רק על נסיעות חדשות.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'שמירת ההגדרות נכשלה');
    } finally {
      setSaving(false);
    }
  };

  if (!firebaseConfigured || loading || !user) {
    return <YStack flex={1} alignItems="center" justifyContent="center"><Paragraph>{!firebaseConfigured ? 'יש להגדיר את פרטי Firebase בקובץ ‎.env‎.' : 'טוען…'}</Paragraph></YStack>;
  }

  return (
    <YStack flex={1} backgroundColor="#f5f7fa">
      <XStack alignItems="center" justifyContent="space-between" padding="$4" backgroundColor="white" flexWrap="wrap" gap="$3">
        <H1>הגדרות</H1>
        <Button onPress={() => router.back()}>חזרה</Button>
      </XStack>
      <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center' }}>
        <YStack width="100%" maxWidth={800} gap="$4">
          {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
          {notice ? <Paragraph color="#1769aa">{notice}</Paragraph> : null}
          <Card elevate padding="$4" gap="$3">
            <H2>פרטי העסק</H2>
            <Input value={businessName} onChangeText={setBusinessName} placeholder="שם העסק" />
            <Input value={phone} onChangeText={setPhone} placeholder="טלפון" keyboardType="phone-pad" />
            <Input value={email} onChangeText={setEmail} placeholder="אימייל" keyboardType="email-address" autoCapitalize="none" />
            <Input value={address} onChangeText={setAddress} placeholder="כתובת" />
          </Card>
          <Card elevate padding="$4" gap="$3">
            <H2>הגדרות כספיות</H2>
            <Paragraph>שיעור מע״מ ברירת מחדל (%)</Paragraph>
            <Input value={vatPercent} onChangeText={setVatPercent} placeholder="לא מוגדר" keyboardType="decimal-pad" />
            <Paragraph color="$gray10">יש להגדיר את שיעור המע״מ ואת תחולתו מול רואה החשבון. שיעור ריק משבית חישוב מע״מ; שינוי יחול רק על נסיעות חדשות או מחיר שאושר מחדש.</Paragraph>
            <Paragraph>מטבע: שקל חדש (₪) · עיגול: לאגורה הקרובה</Paragraph>
          </Card>
          <Card elevate padding="$4" gap="$3">
            <H2>לוח שנה</H2>
            <Paragraph>תצוגת ברירת מחדל: חודש</Paragraph>
            <Paragraph color="$gray10">תצוגות יום ושבוע עדיין אינן זמינות.</Paragraph>
            <Paragraph color="$gray10">אזור זמן: Asia/Jerusalem · שבוע מתחיל ביום ראשון</Paragraph>
          </Card>
          <Card elevate padding="$4" gap="$3">
            <H2>חיבורים</H2>
            <Paragraph>Google Drive ו־Google Calendar יוגדרו באינטגרציה נפרדת. אין כרגע הרשאת גישה או סנכרון פעיל.</Paragraph>
          </Card>
          {loadingSettings ? <Paragraph>טוען הגדרות…</Paragraph> : null}
          <Button theme="blue" onPress={save} disabled={saving || loadingSettings}>{saving ? 'שומר…' : 'שמירת הגדרות'}</Button>
        </YStack>
      </ScrollView>
    </YStack>
  );
}
