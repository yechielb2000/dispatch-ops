import { addDoc, collection, doc, onSnapshot, orderBy, query, Timestamp, updateDoc, where } from 'firebase/firestore';
import { db } from '../../lib/firebase';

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
  status: string;
}

const customerFields = (input: CustomerInput) => ({
  name: input.name.trim(),
  phone: input.phone?.trim() || '',
  email: input.email?.trim() || '',
  address: input.address?.trim() || '',
  notes: input.notes?.trim() || '',
});

export const listenCustomers = (next: (items: Customer[]) => void, fail: (error: Error) => void) =>
  onSnapshot(query(collection(db, 'customers'), orderBy('name')), (snapshot) =>
    next(snapshot.docs.map((customerDoc) => {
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
    })),
    fail,
  );

export const listenCustomerTrips = (customerId: string, next: (items: CustomerTrip[]) => void, fail: (error: Error) => void) =>
  onSnapshot(query(collection(db, 'trips'), where('customerId', '==', customerId)), (snapshot) => {
    const trips: CustomerTrip[] = [];
    for (const tripDoc of snapshot.docs) {
      const data = tripDoc.data();
      if (!(data.startAt instanceof Timestamp)) {
        fail(new Error(`Trip ${tripDoc.id} has no valid startAt timestamp`));
        return;
      }
      trips.push({ id: tripDoc.id, title: String(data.title ?? ''), startAt: data.startAt.toDate(), status: String(data.status ?? 'planned') });
    }
    trips.sort((a, b) => b.startAt.getTime() - a.startAt.getTime());
    next(trips);
  }, fail);

export const createCustomer = async (input: CustomerInput) => {
  const now = Timestamp.now();
  return addDoc(collection(db, 'customers'), { ...customerFields(input), isActive: true, createdAt: now, updatedAt: now });
};

export const updateCustomer = async (id: string, input: CustomerInput) =>
  updateDoc(doc(db, 'customers', id), { ...customerFields(input), updatedAt: Timestamp.now() });

export const setCustomerActive = async (id: string, isActive: boolean) =>
  updateDoc(doc(db, 'customers', id), { isActive, updatedAt: Timestamp.now() });
