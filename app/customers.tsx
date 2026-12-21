import { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Card, H1, H2, Input, Paragraph, XStack, YStack } from 'tamagui';
import { useSession } from '../src/features/auth/useSession';
import { Customer, CustomerInput, CustomerTrip, createCustomer, listenCustomers, listenCustomerTrips, setCustomerActive, updateCustomer } from '../src/features/customers/repository';
import { firebaseConfigured } from '../src/lib/firebase';

type CustomerFilter = 'active' | 'inactive';

const customerStatusLabel = (status: string) => ({
  planned: 'מתוכננת',
  confirmed: 'מאושרת',
  in_progress: 'בביצוע',
  completed: 'הושלמה',
  cancelled: 'בוטלה',
}[status] ?? status);

export default function CustomersScreen() {
  const router = useRouter();
  const { user, loading } = useSession();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerTrips, setCustomerTrips] = useState<CustomerTrip[]>([]);
  const [filter, setFilter] = useState<CustomerFilter>('active');
  const [search, setSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId) ?? null;
  const visibleCustomers = useMemo(() => customers.filter((customer) =>
    customer.isActive === (filter === 'active') &&
    customer.name.toLocaleLowerCase('he-IL').includes(search.trim().toLocaleLowerCase('he-IL')),
  ), [customers, filter, search]);

  useEffect(() => {
    if (!user) return;
    return listenCustomers(setCustomers, (cause) => setError(cause.message));
  }, [user]);

  useEffect(() => {
    if (!selectedCustomerId) {
      setCustomerTrips([]);
      return;
    }
    return listenCustomerTrips(selectedCustomerId, setCustomerTrips, (cause) => setError(cause.message));
  }, [selectedCustomerId]);

  useEffect(() => {
    if (!loading && !user) router.replace('/');
  }, [loading, router, user]);

  const resetForm = () => {
    setName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setNotes('');
    setEditingCustomerId(null);
  };

  const openNewCustomer = () => {
    resetForm();
    setError('');
    setFormOpen(true);
  };

  const openEditCustomer = (customer: Customer) => {
    setName(customer.name);
    setPhone(customer.phone ?? '');
    setEmail(customer.email ?? '');
    setAddress(customer.address ?? '');
    setNotes(customer.notes ?? '');
    setEditingCustomerId(customer.id);
    setSelectedCustomerId(null);
    setError('');
    setFormOpen(true);
  };

  const saveCustomer = async () => {
    if (!name.trim()) {
      setError('יש להזין שם לקוח');
      return;
    }
    const input: CustomerInput = { name, phone, email, address, notes };
    setSaving(true);
    setError('');
    try {
      if (editingCustomerId) await updateCustomer(editingCustomerId, input);
      else await createCustomer(input);
      setFormOpen(false);
      resetForm();
      setNotice(editingCustomerId ? 'פרטי הלקוח עודכנו' : 'הלקוח נוסף');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'שמירת הלקוח נכשלה');
    } finally {
      setSaving(false);
    }
  };

  const toggleCustomerActive = async (customer: Customer) => {
    setSaving(true);
    setError('');
    try {
      await setCustomerActive(customer.id, !customer.isActive);
      setSelectedCustomerId(null);
      setNotice(customer.isActive ? 'הלקוח הועבר לארכיון' : 'הלקוח הופעל מחדש');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'עדכון מצב הלקוח נכשל');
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
        <H1>לקוחות</H1>
        <XStack gap="$2">
          <Button onPress={() => router.push('/trips')}>נסיעות</Button>
          <Button onPress={() => router.push('/calendar')}>יומן</Button>
          <Button onPress={() => router.push('/recurrences')}>נסיעות חוזרות</Button>
          <Button onPress={() => router.push('/payments')}>תשלומים וגבייה</Button>
          <Button onPress={() => router.push('/finance')}>כספים</Button>
          <Button onPress={() => router.push('/reports')}>דוחות</Button>
          <Button onPress={() => router.push('/settings')}>הגדרות</Button>
          <Button onPress={() => router.back()}>חזרה ליומן</Button>
        </XStack>
      </XStack>
      <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center' }}>
        <YStack width="100%" maxWidth={920} gap="$4">
          <Card elevate padding="$4" gap="$3">
            <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$2">
              <H2>{filter === 'active' ? 'לקוחות פעילים' : 'לקוחות בארכיון'}</H2>
              <Button theme="blue" onPress={openNewCustomer}>＋ לקוח חדש</Button>
            </XStack>
            <Input value={search} onChangeText={setSearch} placeholder="חיפוש לפי שם" />
            <XStack gap="$2">
              <Button theme={filter === 'active' ? 'blue' : 'alt1'} onPress={() => setFilter('active')}>פעילים</Button>
              <Button theme={filter === 'inactive' ? 'blue' : 'alt1'} onPress={() => setFilter('inactive')}>ארכיון</Button>
            </XStack>
            {notice ? <Paragraph color="#1769aa">{notice}</Paragraph> : null}
            {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
            {visibleCustomers.length === 0
              ? <Paragraph color="$gray10">{search ? 'לא נמצאו לקוחות מתאימים' : 'אין לקוחות להצגה'}</Paragraph>
              : visibleCustomers.map((customer) => (
                <XStack key={customer.id} justifyContent="space-between" alignItems="center" padding="$3" borderBottomWidth={1} borderColor="#e6eaf0" onPress={() => setSelectedCustomerId(customer.id)}>
                  <YStack flex={1}>
                    <Paragraph fontWeight="700">{customer.name}</Paragraph>
                    <Paragraph color="$gray10">{[customer.phone, customer.email].filter(Boolean).join(' · ') || 'אין פרטי קשר'}</Paragraph>
                  </YStack>
                  <Button size="$2" onPress={() => openEditCustomer(customer)}>עריכה</Button>
                </XStack>
              ))}
          </Card>
        </YStack>
      </ScrollView>

      <Modal visible={formOpen} transparent animationType="fade" onRequestClose={() => setFormOpen(false)}>
        <YStack flex={1} backgroundColor="rgba(15,23,42,0.48)" alignItems="center" justifyContent="center" padding="$3">
          <ScrollView style={{ width: '100%', maxWidth: 560, maxHeight: '92%' }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
            <Card elevate padding="$4" gap="$3" width="100%">
              <XStack justifyContent="space-between" alignItems="center">
                <H2>{editingCustomerId ? 'עריכת לקוח' : 'לקוח חדש'}</H2>
                <Button chromeless onPress={() => setFormOpen(false)}>סגירה</Button>
              </XStack>
              <Input value={name} onChangeText={setName} placeholder="שם הלקוח" />
              <Input value={phone} onChangeText={setPhone} placeholder="טלפון" keyboardType="phone-pad" />
              <Input value={email} onChangeText={setEmail} placeholder="אימייל" keyboardType="email-address" autoCapitalize="none" />
              <Input value={address} onChangeText={setAddress} placeholder="כתובת" />
              <Input value={notes} onChangeText={setNotes} placeholder="הערות" />
              {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
              <XStack gap="$2">
                <Button theme="blue" onPress={saveCustomer} disabled={saving}>{saving ? 'שומר…' : 'שמירה'}</Button>
                <Button onPress={() => setFormOpen(false)}>ביטול</Button>
              </XStack>
            </Card>
          </ScrollView>
        </YStack>
      </Modal>

      <Modal visible={Boolean(selectedCustomer)} transparent animationType="fade" onRequestClose={() => setSelectedCustomerId(null)}>
        {selectedCustomer ? (
          <YStack flex={1} backgroundColor="rgba(15,23,42,0.48)" alignItems="center" justifyContent="center" padding="$3">
            <ScrollView style={{ width: '100%', maxWidth: 600, maxHeight: '92%' }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
              <Card elevate padding="$4" gap="$3" width="100%">
                <XStack justifyContent="space-between" alignItems="center">
                  <H2>פרטי לקוח</H2>
                  <Button chromeless onPress={() => setSelectedCustomerId(null)}>סגירה</Button>
                </XStack>
                <H2>{selectedCustomer.name}</H2>
                {selectedCustomer.phone ? <Paragraph>טלפון: {selectedCustomer.phone}</Paragraph> : null}
                {selectedCustomer.email ? <Paragraph>אימייל: {selectedCustomer.email}</Paragraph> : null}
                {selectedCustomer.address ? <Paragraph>כתובת: {selectedCustomer.address}</Paragraph> : null}
                {selectedCustomer.notes ? <Paragraph>הערות: {selectedCustomer.notes}</Paragraph> : null}
                <XStack flexWrap="wrap" gap="$2">
                  <Button onPress={() => openEditCustomer(selectedCustomer)}>עריכת פרטים</Button>
                  <Button onPress={() => toggleCustomerActive(selectedCustomer)} disabled={saving}>
                    {selectedCustomer.isActive ? 'העברה לארכיון' : 'הפעלה מחדש'}
                  </Button>
                </XStack>
                <H2>היסטוריית נסיעות ({customerTrips.length})</H2>
                {customerTrips.length === 0
                  ? <Paragraph color="$gray10">אין נסיעות קודמות</Paragraph>
                  : customerTrips.map((trip) => (
                    <YStack key={trip.id} padding="$2" borderBottomWidth={1} borderColor="#e6eaf0">
                      <Paragraph fontWeight="700">{trip.title}</Paragraph>
                      <Paragraph color="$gray10">
                        {trip.startAt.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' })} · {customerStatusLabel(trip.status)}
                      </Paragraph>
                    </YStack>
                  ))}
              </Card>
            </ScrollView>
          </YStack>
        ) : null}
      </Modal>
    </YStack>
  );
}
