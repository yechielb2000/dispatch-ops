import { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Input } from '../src/ui/Input';
import { Card, Paragraph, XStack, YStack } from 'tamagui';
import { Button } from '../src/ui/Button';
import { H1, H2 } from '../src/ui/Headings';
import { useSession } from '../src/features/auth/useSession';
import {
  Customer,
  CustomerInput,
  CustomerTrip,
  createCustomer,
  deleteCustomer,
  listenCustomers,
  listenCustomerTrips,
  setCustomerActive,
  updateCustomer,
} from '../src/features/customers/repository';
import { firebaseConfigured } from '../src/lib/firebase';
import { PageHeader } from '../src/ui/PageHeader';
import { FormInput } from '../src/ui/FormInput';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';

type CustomerFilter = 'active' | 'inactive';

const customerSchema = z.object({
  name: z.string().trim().min(1, 'יש להזין שם לקוח'),
  phone: z.string(),
  email: z.string().trim().email('יש להזין כתובת אימייל תקינה').or(z.literal('')),
  address: z.string(),
  notes: z.string(),
});
type CustomerFormValues = z.infer<typeof customerSchema>;
const emptyCustomer: CustomerFormValues = {
  name: '',
  phone: '',
  email: '',
  address: '',
  notes: '',
};

export default function CustomersScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { user, loading } = useSession();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerTrips, setCustomerTrips] = useState<CustomerTrip[]>([]);
  const [filter, setFilter] = useState<CustomerFilter>('active');
  const [search, setSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const { control, handleSubmit, reset } = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: emptyCustomer,
  });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId) ?? null;
  const visibleCustomers = useMemo(
    () =>
      customers.filter(
        (customer) =>
          customer.isActive === (filter === 'active') &&
          customer.name
            .toLocaleLowerCase('he-IL')
            .includes(search.trim().toLocaleLowerCase('he-IL')),
      ),
    [customers, filter, search],
  );

  useEffect(() => {
    if (!user) return;
    return listenCustomers(setCustomers, (cause) => setError(cause.message));
  }, [user]);

  useEffect(() => {
    if (!selectedCustomerId) {
      setCustomerTrips([]);
      return;
    }
    return listenCustomerTrips(selectedCustomerId, setCustomerTrips, (cause) =>
      setError(cause.message),
    );
  }, [selectedCustomerId]);

  useEffect(() => {
    if (!loading && !user) router.replace('/');
  }, [loading, router, user]);

  const resetForm = () => {
    reset(emptyCustomer);
    setEditingCustomerId(null);
  };

  const openNewCustomer = () => {
    resetForm();
    setError('');
    setFormOpen(true);
  };

  const openEditCustomer = (customer: Customer) => {
    reset({
      name: customer.name,
      phone: customer.phone ?? '',
      email: customer.email ?? '',
      address: customer.address ?? '',
      notes: customer.notes ?? '',
    });
    setEditingCustomerId(customer.id);
    setError('');
    setFormOpen(true);
  };

  const openEditFromDetails = (customer: Customer) => {
    setSelectedCustomerId(null);
    setFormOpen(false);
    reset({
      name: customer.name,
      phone: customer.phone ?? '',
      email: customer.email ?? '',
      address: customer.address ?? '',
      notes: customer.notes ?? '',
    });
    setEditingCustomerId(customer.id);
    setError('');
    requestAnimationFrame(() => setFormOpen(true));
  };

  const saveCustomer = async (values: CustomerFormValues) => {
    const input: CustomerInput = values;
    setSaving(true);
    setError('');
    try {
      if (editingCustomerId) await updateCustomer(editingCustomerId, input);
      else await createCustomer(input);
      setFormOpen(false);
      resetForm();
      setNotice(editingCustomerId ? t('customerUi.updated') : t('customerUi.added'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('customerUi.saveFailed'));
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
      setNotice(
        customer.isActive ? t('customerUi.archivedNotice') : t('customerUi.reactivatedNotice'),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('customerUi.stateFailed'));
    } finally {
      setSaving(false);
    }
  };

  const removeCustomer = async (customer: Customer) => {
    if (customerTrips.length > 0) return;
    setSaving(true);
    setError('');
    try {
      await deleteCustomer(customer.id);
      setSelectedCustomerId(null);
      setNotice(t('customerUi.removed'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('customerUi.removeFailed'));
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
      <PageHeader title="לקוחות" description="ניהול פרטי לקוחות והיסטוריית הנסיעות שלהם" />
      <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center' }}>
        <YStack width="100%" maxWidth={920} gap="$4">
          <Card elevate padding="$4" gap="$3">
            <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$2">
              <H2>{filter === 'active' ? t('customerUi.active') : t('customerUi.archived')}</H2>
              <Button theme="blue" onPress={openNewCustomer}>
                ＋ {t('customerUi.new')}
              </Button>
            </XStack>
            <Input value={search} onChangeText={setSearch} placeholder={t('customerUi.search')} />
            <XStack gap="$2">
              <Button
                theme={filter === 'active' ? 'blue' : 'alt1'}
                onPress={() => setFilter('active')}
              >
                {t('customerUi.activeTab')}
              </Button>
              <Button
                theme={filter === 'inactive' ? 'blue' : 'alt1'}
                onPress={() => setFilter('inactive')}
              >
                {t('customerUi.archiveTab')}
              </Button>
            </XStack>
            {notice ? <Paragraph color="$blue9">{notice}</Paragraph> : null}
            {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
            {visibleCustomers.length === 0 ? (
              <Paragraph color="$gray10">
                {search ? t('customerUi.noMatches') : t('customerUi.empty')}
              </Paragraph>
            ) : (
              visibleCustomers.map((customer) => (
                <XStack
                  key={customer.id}
                  justifyContent="space-between"
                  alignItems="center"
                  padding="$3"
                  borderBottomWidth={1}
                  borderColor="$gray4"
                  onPress={() => setSelectedCustomerId(customer.id)}
                >
                  <YStack flex={1}>
                    <Paragraph fontWeight="700">{customer.name}</Paragraph>
                    <Paragraph color="$gray10">
                      {[customer.phone, customer.email].filter(Boolean).join(' · ') ||
                        t('customerUi.noContact')}
                    </Paragraph>
                  </YStack>
                  <Button size="$2" onPress={() => setSelectedCustomerId(customer.id)}>
                    {t('customerUi.edit')}
                  </Button>
                </XStack>
              ))
            )}
          </Card>
        </YStack>
      </ScrollView>

      <Modal
        visible={formOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFormOpen(false)}
      >
        <YStack
          flex={1}
          backgroundColor="rgba(15,23,42,0.48)"
          alignItems="center"
          justifyContent="center"
          padding="$3"
        >
          <ScrollView
            style={{ width: '100%', maxWidth: 560, maxHeight: '92%' }}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
            keyboardShouldPersistTaps="handled"
          >
            <Card elevate padding="$4" gap="$3" width="100%">
              <XStack justifyContent="space-between" alignItems="center">
                <H2>{editingCustomerId ? t('customerUi.editTitle') : t('customerUi.new')}</H2>
                <Button chromeless onPress={() => setFormOpen(false)}>
                  {t('common.close')}
                </Button>
              </XStack>
              <FormInput control={control} name="name" placeholder={t('customerUi.customerName')} />
              <FormInput
                control={control}
                name="phone"
                placeholder={t('customerUi.phone')}
                keyboardType="phone-pad"
              />
              <FormInput
                control={control}
                name="email"
                placeholder={t('customerUi.email')}
                keyboardType="email-address"
                autoCapitalize="none"
              />
              <FormInput control={control} name="address" placeholder={t('customerUi.address')} />
              <FormInput control={control} name="notes" placeholder={t('customerUi.notes')} />
              {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
              <XStack gap="$2">
                <Button theme="blue" onPress={handleSubmit(saveCustomer)} disabled={saving}>
                  {saving ? t('customerUi.saving') : t('customerUi.save')}
                </Button>
                <Button onPress={() => setFormOpen(false)}>{t('customerUi.cancel')}</Button>
              </XStack>
            </Card>
          </ScrollView>
        </YStack>
      </Modal>

      <Modal
        visible={Boolean(selectedCustomer)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedCustomerId(null)}
      >
        {selectedCustomer ? (
          <YStack
            flex={1}
            backgroundColor="rgba(15,23,42,0.48)"
            alignItems="center"
            justifyContent="center"
            padding="$3"
          >
            <ScrollView
              style={{ width: '100%', maxWidth: 600, maxHeight: '92%' }}
              contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
            >
              <Card elevate padding="$4" gap="$3" width="100%">
                <XStack justifyContent="space-between" alignItems="center">
                  <H2>{t('customerUi.details')}</H2>
                  <Button chromeless onPress={() => setSelectedCustomerId(null)}>
                    {t('common.close')}
                  </Button>
                </XStack>
                <H2>{selectedCustomer.name}</H2>
                {selectedCustomer.phone ? (
                  <Paragraph>
                    {t('customerUi.phone')}: {selectedCustomer.phone}
                  </Paragraph>
                ) : null}
                {selectedCustomer.email ? (
                  <Paragraph>
                    {t('customerUi.email')}: {selectedCustomer.email}
                  </Paragraph>
                ) : null}
                {selectedCustomer.address ? (
                  <Paragraph>
                    {t('customerUi.address')}: {selectedCustomer.address}
                  </Paragraph>
                ) : null}
                {selectedCustomer.notes ? (
                  <Paragraph>
                    {t('customerUi.notes')}: {selectedCustomer.notes}
                  </Paragraph>
                ) : null}
                <XStack flexWrap="wrap" gap="$2">
                  <Button
                    flex={1}
                    minWidth={130}
                    height={44}
                    onPress={() => openEditFromDetails(selectedCustomer)}
                  >
                    {t('customerUi.editDetails')}
                  </Button>
                  <Button
                    flex={1}
                    minWidth={130}
                    height={44}
                    onPress={() => toggleCustomerActive(selectedCustomer)}
                    disabled={saving}
                  >
                    {selectedCustomer.isActive
                      ? t('customerUi.archive')
                      : t('customerUi.reactivate')}
                  </Button>
                  {customerTrips.length === 0 ? (
                    <Button
                      flex={1}
                      minWidth={130}
                      height={44}
                      theme="red"
                      disabled={saving}
                      onPress={() => {
                        if (
                          typeof window !== 'undefined' &&
                          window.confirm(
                            t('customerUi.deleteConfirm', { name: selectedCustomer.name }),
                          )
                        ) {
                          void removeCustomer(selectedCustomer);
                        }
                      }}
                    >
                      {t('customerUi.remove')}
                    </Button>
                  ) : null}
                </XStack>
                {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
                <H2>{t('customerUi.history', { count: customerTrips.length })}</H2>
                {customerTrips.length === 0 ? (
                  <Paragraph color="$gray10">{t('customerUi.noTrips')}</Paragraph>
                ) : (
                  customerTrips.map((trip) => (
                    <YStack key={trip.id} padding="$2" borderBottomWidth={1} borderColor="$gray4">
                      <Paragraph fontWeight="700">{trip.title || t('customerUi.trip')}</Paragraph>
                      <Paragraph color="$gray10">
                        {trip.startAt.toLocaleDateString(
                          i18n.language === 'en' ? 'en-US' : 'he-IL',
                          { timeZone: 'Asia/Jerusalem' },
                        )}{' '}
                        ·{' '}
                        {t(
                          `common.status${trip.status === 'in_progress' ? 'InProgress' : trip.status.charAt(0).toUpperCase() + trip.status.slice(1)}`,
                          { defaultValue: trip.status },
                        )}
                      </Paragraph>
                    </YStack>
                  ))
                )}
              </Card>
            </ScrollView>
          </YStack>
        ) : null}
      </Modal>
    </YStack>
  );
}
