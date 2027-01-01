import { deleteField, onSnapshot, setDoc, Timestamp } from 'firebase/firestore';
import { businessDocument } from '../../lib/businessData';
import { MAX_VAT_RATE_BASIS_POINTS } from '../finance/money';

export type CalendarView = 'month';

export interface BusinessSettings {
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  defaultVatRateBasisPoints?: number;
  defaultCalendarView: CalendarView;
  calendarSyncEnabled: boolean;
  logoDriveFileId?: string;
  updatedAt?: Date;
}

export type BusinessSettingsInput = Omit<BusinessSettings, 'updatedAt'>;

const parseSettings = (value: Record<string, unknown>): BusinessSettings => {
  const vat = value.defaultVatRateBasisPoints;
  if (
    vat !== undefined &&
    (typeof vat !== 'number' ||
      !Number.isSafeInteger(vat) ||
      vat < 0 ||
      vat > MAX_VAT_RATE_BASIS_POINTS)
  )
    throw new Error('Business settings contain an invalid VAT rate');
  const view = value.defaultCalendarView;
  if (view !== undefined && view !== 'month') {
    throw new Error('Business settings contain an invalid calendar view');
  }
  if (value.calendarSyncEnabled !== undefined && typeof value.calendarSyncEnabled !== 'boolean') {
    throw new Error('Business settings contain an invalid calendar sync approval');
  }
  if (value.logoDriveFileId !== undefined && typeof value.logoDriveFileId !== 'string') {
    throw new Error('Business settings contain an invalid logo Drive file ID');
  }
  const optionalString = (key: 'phone' | 'email' | 'address') => {
    const item = value[key];
    if (item !== undefined && typeof item !== 'string')
      throw new Error(`Business settings contain an invalid ${key}`);
    return typeof item === 'string' ? item : undefined;
  };
  if (value.name !== undefined && typeof value.name !== 'string')
    throw new Error('Business settings contain an invalid name');
  if (value.updatedAt !== undefined && !(value.updatedAt instanceof Timestamp))
    throw new Error('Business settings contain an invalid update time');
  return {
    name: typeof value.name === 'string' ? value.name : '',
    phone: optionalString('phone'),
    email: optionalString('email'),
    address: optionalString('address'),
    defaultVatRateBasisPoints: typeof vat === 'number' ? vat : undefined,
    defaultCalendarView: 'month',
    calendarSyncEnabled: value.calendarSyncEnabled === true,
    logoDriveFileId: typeof value.logoDriveFileId === 'string' ? value.logoDriveFileId : undefined,
    updatedAt: value.updatedAt instanceof Timestamp ? value.updatedAt.toDate() : undefined,
  };
};

export const listenBusinessSettings = (
  next: (settings: BusinessSettings) => void,
  fail: (error: Error) => void,
) =>
  onSnapshot(
    businessDocument('businessSettings', 'default'),
    (snapshot) => {
      if (!snapshot.exists()) {
        next({ name: '', defaultCalendarView: 'month', calendarSyncEnabled: false });
        return;
      }
      try {
        next(parseSettings(snapshot.data()));
      } catch (cause) {
        fail(cause instanceof Error ? cause : new Error('Business settings are invalid'));
      }
    },
    fail,
  );

export const saveBusinessSettings = async (input: BusinessSettingsInput) => {
  const name = input.name.trim();
  const vat = input.defaultVatRateBasisPoints;
  if (
    vat !== undefined &&
    (!Number.isSafeInteger(vat) || vat < 0 || vat > MAX_VAT_RATE_BASIS_POINTS)
  ) {
    throw new Error('VAT rate must be between 0 and 100 percent');
  }
  if (input.defaultCalendarView !== 'month') throw new Error('Default calendar view is invalid');
  const email = input.email?.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Error('Business email is invalid');
  await setDoc(
    businessDocument('businessSettings', 'default'),
    {
      name,
      phone: input.phone?.trim() || deleteField(),
      email: email || deleteField(),
      address: input.address?.trim() || deleteField(),
      defaultVatRateBasisPoints: vat === undefined ? deleteField() : vat,
      defaultCalendarView: input.defaultCalendarView,
      calendarSyncEnabled: input.calendarSyncEnabled === true,
      logoDriveFileId: input.logoDriveFileId || deleteField(),
      currency: deleteField(),
      locale: deleteField(),
      timeZone: deleteField(),
      weekStartsOn: deleteField(),
      updatedAt: Timestamp.now(),
    },
    { merge: true },
  );
};
