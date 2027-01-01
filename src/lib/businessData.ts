import { collection, doc } from 'firebase/firestore';
import { auth, db } from './firebase';

export type BusinessCollection =
  | 'businessSettings'
  | 'customers'
  | 'drivers'
  | 'assistantSessions'
  | 'payments'
  | 'tripActivity'
  | 'tripResourceSchedules'
  | 'tripSeries'
  | 'trips'
  | 'vehicleAssignments'
  | 'vehicles';

const currentBusinessId = () => {
  const businessId = auth.currentUser?.uid;
  if (!businessId) throw new Error('A signed-in business account is required');
  return businessId;
};

export const businessCollection = (name: BusinessCollection) =>
  collection(db, 'businesses', currentBusinessId(), name);

export const businessDocument = (name: BusinessCollection, id: string) =>
  doc(db, 'businesses', currentBusinessId(), name, id);
