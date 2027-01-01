import {
  addDoc,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { businessCollection, businessDocument } from '../../lib/businessData';
import type { TripStatus } from '../calendar/trip';

export interface Customer {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
  isActive: boolean;
}

export interface CustomerInput {
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
}

export interface CustomerTrip {
  id: string;
  title: string;
  startAt: Date;
  status: TripStatus;
}

const tripStatuses: TripStatus[] = [
  'planned',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
];

const customerFields = (input: CustomerInput) => ({
  name: input.name.trim(),
  phone: input.phone?.trim() || '',
  email: input.email?.trim() || '',
  address: input.address?.trim() || '',
  notes: input.notes?.trim() || '',
});

const mapCustomerDoc = (customerDoc: {
  id: string;
  data: () => Record<string, unknown>;
}): Customer => {
  const data = customerDoc.data();
  return {
    id: customerDoc.id,
    name: String(data.name ?? ''),
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    email: typeof data.email === 'string' ? data.email : undefined,
    address: typeof data.address === 'string' ? data.address : undefined,
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    isActive: typeof data.isActive === 'boolean' ? data.isActive : data.active !== false,
  };
};

export const listenCustomers = (next: (items: Customer[]) => void, fail: (error: Error) => void) =>
  onSnapshot(
    query(businessCollection('customers'), orderBy('name')),
    (snapshot) => next(snapshot.docs.map(mapCustomerDoc)),
    fail,
  );

export const getCustomers = async (): Promise<Customer[]> => {
  const snapshot = await getDocs(query(businessCollection('customers'), orderBy('name')));
  return snapshot.docs.map(mapCustomerDoc);
};

export const getCustomerById = async (id: string): Promise<Customer | null> => {
  const snapshot = await getDoc(businessDocument('customers', id));
  if (!snapshot.exists()) return null;
  return mapCustomerDoc(snapshot);
};

export const getCustomerTrips = async (customerId: string): Promise<CustomerTrip[]> => {
  const snapshot = await getDocs(
    query(businessCollection('trips'), where('customerId', '==', customerId)),
  );
  const trips: CustomerTrip[] = [];
  for (const tripDoc of snapshot.docs) {
    const data = tripDoc.data();
    if (!(data.startAt instanceof Timestamp)) {
      throw new Error(`Trip ${tripDoc.id} has no valid startAt timestamp`);
    }
    if (
      data.status !== undefined &&
      (typeof data.status !== 'string' || !tripStatuses.includes(data.status as TripStatus))
    ) {
      throw new Error(`Trip ${tripDoc.id} has an invalid status`);
    }
    const status = (data.status as TripStatus | undefined) ?? 'planned';
    trips.push({
      id: tripDoc.id,
      title: String(data.title ?? 'נסיעה'),
      startAt: data.startAt.toDate(),
      status,
    });
  }
  trips.sort((a, b) => b.startAt.getTime() - a.startAt.getTime());
  return trips;
};

export const listenCustomerTrips = (
  customerId: string,
  next: (items: CustomerTrip[]) => void,
  fail: (error: Error) => void,
) =>
  onSnapshot(
    query(businessCollection('trips'), where('customerId', '==', customerId)),
    (snapshot) => {
      const trips: CustomerTrip[] = [];
      for (const tripDoc of snapshot.docs) {
        const data = tripDoc.data();
        if (!(data.startAt instanceof Timestamp)) {
          fail(new Error(`Trip ${tripDoc.id} has no valid startAt timestamp`));
          return;
        }
        if (
          data.status !== undefined &&
          (typeof data.status !== 'string' || !tripStatuses.includes(data.status as TripStatus))
        ) {
          fail(new Error(`Trip ${tripDoc.id} has an invalid status`));
          return;
        }
        const status = (data.status as TripStatus | undefined) ?? 'planned';
        trips.push({
          id: tripDoc.id,
          title: String(data.title ?? 'נסיעה'),
          startAt: data.startAt.toDate(),
          status,
        });
      }
      trips.sort((a, b) => b.startAt.getTime() - a.startAt.getTime());
      next(trips);
    },
    fail,
  );

export const createCustomer = async (input: CustomerInput) => {
  validateCustomer(input);
  const now = Timestamp.now();
  return addDoc(businessCollection('customers'), {
    ...customerFields(input),
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
};

export const updateCustomer = async (id: string, input: CustomerInput) => {
  validateDocumentId(id, 'Customer');
  validateCustomer(input);
  await updateDoc(businessDocument('customers', id), {
    ...customerFields(input),
    updatedAt: Timestamp.now(),
  });
};

export const setCustomerActive = async (id: string, isActive: boolean) => {
  validateDocumentId(id, 'Customer');
  if (typeof isActive !== 'boolean') throw new Error('Customer active state is invalid');
  await updateDoc(businessDocument('customers', id), { isActive, updatedAt: Timestamp.now() });
};

export const deleteCustomer = async (id: string) => {
  validateDocumentId(id, 'Customer');
  await deleteDoc(businessDocument('customers', id));
};

const validateDocumentId = (id: string, label: string) => {
  if (!id.trim() || id.includes('/')) throw new Error(`${label} ID is invalid`);
};

const validateCustomer = (input: CustomerInput) => {
  if (!input.name.trim()) throw new Error('Customer name is required');
  if (input.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    throw new Error('Customer email is invalid');
  }
};
