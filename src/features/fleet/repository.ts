import {
  addDoc,
  deleteField,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  Timestamp,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { businessCollection, businessDocument } from '../../lib/businessData';

export type VehicleStatus = 'AVAILABLE' | 'IN_USE' | 'MAINTENANCE' | 'OUT_OF_SERVICE';
export type DriverStatus = 'ACTIVE' | 'INACTIVE';
export type VehicleCondition = 'EXCELLENT' | 'GOOD' | 'FAIR' | 'POOR';

export interface Vehicle {
  id: string;
  name: string;
  registrationNumber: string;
  manufacturer?: string;
  model?: string;
  year?: number;
  seatCount?: number;
  status: VehicleStatus;
  condition?: VehicleCondition;
  conditionDescription?: string;
  currentDriverId?: string;
  testExpiryDate?: string;
  insuranceExpiryDate?: string;
  safetyOfficerName?: string;
  safetyOfficerPhone?: string;
  notes?: string;
}

export interface VehicleInput extends Omit<Vehicle, 'id' | 'currentDriverId'> {}

export interface Driver {
  id: string;
  fullName: string;
  phone?: string;
  email?: string;
  licenseNumber?: string;
  licenseExpiryDate?: string;
  notes?: string;
  status: DriverStatus;
  currentAssignmentId?: string;
}

export interface DriverInput extends Omit<Driver, 'id' | 'currentAssignmentId'> {}

export type AssignmentStatus = 'OPEN' | 'CLOSED';

export interface VehicleAssignment {
  id: string;
  vehicleId: string;
  driverId: string;
  startAt: Date;
  endAt?: Date;
  startMileage?: number;
  endMileage?: number;
  startNotes?: string;
  endNotes?: string;
  endCondition?: string;
  status: AssignmentStatus;
}

export interface NewVehicleAssignment {
  vehicleId: string;
  driverId: string;
  startAt: Date;
  startMileage?: number;
  startNotes?: string;
}

export interface VehicleAssignmentReturn {
  endAt: Date;
  endMileage?: number;
  endNotes?: string;
  endCondition: string;
}

const vehicleStatuses: VehicleStatus[] = ['AVAILABLE', 'IN_USE', 'MAINTENANCE', 'OUT_OF_SERVICE'];
const driverStatuses: DriverStatus[] = ['ACTIVE', 'INACTIVE'];

const optionalText = (value: string | undefined) => value?.trim() || '';

const validateId = (id: string, label: string) => {
  if (!id.trim() || id.includes('/')) throw new Error(`${label} ID is invalid`);
};

const validateDateOnly = (value: string | undefined, label: string) => {
  if (!value?.trim()) return;
  const date = value.trim();
  const timestamp = Date.parse(`${date}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString().slice(0, 10) !== date
  ) {
    throw new Error(`${label} must use a valid YYYY-MM-DD date`);
  }
};

const validateVehicle = (input: VehicleInput) => {
  if (!input.name.trim() || !input.registrationNumber.trim())
    throw new Error('Vehicle name and registration number are required');
  if (!vehicleStatuses.includes(input.status)) throw new Error('Vehicle status is invalid');
  if (
    input.year !== undefined &&
    (!Number.isSafeInteger(input.year) || input.year < 1900 || input.year > 2200)
  ) {
    throw new Error('Vehicle year is invalid');
  }
  if (
    input.seatCount !== undefined &&
    (!Number.isSafeInteger(input.seatCount) || input.seatCount < 1)
  ) {
    throw new Error('Vehicle seat count must be a positive integer');
  }
  validateDateOnly(input.testExpiryDate, 'Vehicle test expiry date');
  validateDateOnly(input.insuranceExpiryDate, 'Vehicle insurance expiry date');
};

const validateDriver = (input: DriverInput) => {
  if (!input.fullName.trim()) throw new Error('Driver name is required');
  if (!driverStatuses.includes(input.status)) throw new Error('Driver status is invalid');
  validateDateOnly(input.licenseExpiryDate, 'Driver license expiry date');
  if (input.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim()))
    throw new Error('Driver email is invalid');
};

const vehicleFields = (input: VehicleInput) => ({
  name: input.name.trim(),
  registrationNumber: input.registrationNumber.trim(),
  manufacturer: optionalText(input.manufacturer),
  model: optionalText(input.model),
  ...(input.year ? { year: input.year } : {}),
  seatCount: input.seatCount ?? null,
  status: input.status,
  condition: input.condition ?? 'GOOD',
  conditionDescription: optionalText(input.conditionDescription),
  testExpiryDate: optionalText(input.testExpiryDate),
  insuranceExpiryDate: optionalText(input.insuranceExpiryDate),
  safetyOfficerName: optionalText(input.safetyOfficerName),
  safetyOfficerPhone: optionalText(input.safetyOfficerPhone),
  notes: optionalText(input.notes),
});

const driverFields = (input: DriverInput) => ({
  fullName: input.fullName.trim(),
  phone: optionalText(input.phone),
  email: optionalText(input.email),
  licenseNumber: optionalText(input.licenseNumber),
  licenseExpiryDate: optionalText(input.licenseExpiryDate),
  notes: optionalText(input.notes),
  status: input.status,
});

export const listenVehicles = (next: (items: Vehicle[]) => void, fail: (error: Error) => void) =>
  onSnapshot(
    query(businessCollection('vehicles'), orderBy('name')),
    (snapshot) =>
      next(
        snapshot.docs.map((vehicleDoc) => {
          const data = vehicleDoc.data();
          const status = vehicleStatuses.find((value) => value === data.status) ?? 'AVAILABLE';
          return {
            id: vehicleDoc.id,
            name: String(data.name ?? ''),
            registrationNumber: String(data.registrationNumber ?? ''),
            manufacturer: typeof data.manufacturer === 'string' ? data.manufacturer : undefined,
            model: typeof data.model === 'string' ? data.model : undefined,
            year: typeof data.year === 'number' ? data.year : undefined,
            seatCount: typeof data.seatCount === 'number' ? data.seatCount : undefined,
            status,
            condition:
              (['EXCELLENT', 'GOOD', 'FAIR', 'POOR'] as const).find(
                (value) => value === data.condition,
              ) ?? 'GOOD',
            conditionDescription:
              typeof data.conditionDescription === 'string' ? data.conditionDescription : undefined,
            currentDriverId:
              typeof data.currentDriverId === 'string' ? data.currentDriverId : undefined,
            testExpiryDate:
              typeof data.testExpiryDate === 'string' ? data.testExpiryDate : undefined,
            insuranceExpiryDate:
              typeof data.insuranceExpiryDate === 'string' ? data.insuranceExpiryDate : undefined,
            safetyOfficerName:
              typeof data.safetyOfficerName === 'string' ? data.safetyOfficerName : undefined,
            safetyOfficerPhone:
              typeof data.safetyOfficerPhone === 'string' ? data.safetyOfficerPhone : undefined,
            notes: typeof data.notes === 'string' ? data.notes : undefined,
          };
        }),
      ),
    fail,
  );

export const listenDrivers = (next: (items: Driver[]) => void, fail: (error: Error) => void) =>
  onSnapshot(
    query(businessCollection('drivers'), orderBy('fullName')),
    (snapshot) =>
      next(
        snapshot.docs.map((driverDoc) => {
          const data = driverDoc.data();
          const status = driverStatuses.find((value) => value === data.status) ?? 'ACTIVE';
          return {
            id: driverDoc.id,
            fullName: String(data.fullName ?? ''),
            phone: typeof data.phone === 'string' ? data.phone : undefined,
            email: typeof data.email === 'string' ? data.email : undefined,
            licenseNumber: typeof data.licenseNumber === 'string' ? data.licenseNumber : undefined,
            licenseExpiryDate:
              typeof data.licenseExpiryDate === 'string' ? data.licenseExpiryDate : undefined,
            notes: typeof data.notes === 'string' ? data.notes : undefined,
            status,
            currentAssignmentId:
              typeof data.currentAssignmentId === 'string' ? data.currentAssignmentId : undefined,
          };
        }),
      ),
    fail,
  );

export const createVehicle = async (input: VehicleInput) => {
  validateVehicle(input);
  if (input.status === 'IN_USE')
    throw new Error('Vehicle can only be marked in use through handover');
  const now = Timestamp.now();
  return addDoc(businessCollection('vehicles'), {
    ...vehicleFields(input),
    attachments: [],
    createdAt: now,
    updatedAt: now,
  });
};

export const updateVehicle = async (id: string, input: VehicleInput) => {
  validateId(id, 'Vehicle');
  validateVehicle(input);
  const vehicleRef = businessDocument('vehicles', id);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(vehicleRef);
    if (!snapshot.exists()) throw new Error('Vehicle does not exist');
    const currentDriverId = snapshot.data().currentDriverId;
    if (input.status === 'IN_USE' && !currentDriverId) {
      throw new Error('Vehicle can only be marked in use through handover');
    }
    if (currentDriverId && input.status !== 'IN_USE')
      throw new Error('Vehicle has an open assignment');
    transaction.update(vehicleRef, { ...vehicleFields(input), updatedAt: Timestamp.now() });
  });
};

export const createDriver = async (input: DriverInput) => {
  validateDriver(input);
  const now = Timestamp.now();
  return addDoc(businessCollection('drivers'), {
    ...driverFields(input),
    createdAt: now,
    updatedAt: now,
  });
};

export const updateDriver = async (id: string, input: DriverInput) => {
  validateId(id, 'Driver');
  validateDriver(input);
  const driverRef = businessDocument('drivers', id);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(driverRef);
    if (!snapshot.exists()) throw new Error('Driver does not exist');
    if (snapshot.data().currentAssignmentId && input.status === 'INACTIVE') {
      throw new Error('Driver has an open assignment');
    }
    transaction.update(driverRef, { ...driverFields(input), updatedAt: Timestamp.now() });
  });
};

export const listenVehicleAssignments = (
  next: (items: VehicleAssignment[]) => void,
  fail: (error: Error) => void,
) =>
  onSnapshot(
    query(businessCollection('vehicleAssignments'), orderBy('startAt', 'desc')),
    (snapshot) => {
      const assignments: VehicleAssignment[] = [];
      for (const assignmentDoc of snapshot.docs) {
        const data = assignmentDoc.data();
        if (!(data.startAt instanceof Timestamp)) {
          fail(new Error(`Assignment ${assignmentDoc.id} has no valid startAt timestamp`));
          return;
        }
        if (data.endAt !== undefined && !(data.endAt instanceof Timestamp)) {
          fail(new Error(`Assignment ${assignmentDoc.id} has an invalid endAt timestamp`));
          return;
        }
        const status = data.status === 'CLOSED' ? 'CLOSED' : 'OPEN';
        assignments.push({
          id: assignmentDoc.id,
          vehicleId: String(data.vehicleId ?? ''),
          driverId: String(data.driverId ?? ''),
          startAt: data.startAt.toDate(),
          endAt: data.endAt instanceof Timestamp ? data.endAt.toDate() : undefined,
          startMileage: typeof data.startMileage === 'number' ? data.startMileage : undefined,
          endMileage: typeof data.endMileage === 'number' ? data.endMileage : undefined,
          startNotes: typeof data.startNotes === 'string' ? data.startNotes : undefined,
          endNotes: typeof data.endNotes === 'string' ? data.endNotes : undefined,
          endCondition: typeof data.endCondition === 'string' ? data.endCondition : undefined,
          status,
        });
      }
      next(assignments);
    },
    fail,
  );

export const createVehicleAssignment = async (input: NewVehicleAssignment) => {
  validateId(input.vehicleId, 'Vehicle');
  validateId(input.driverId, 'Driver');
  if (!Number.isFinite(input.startAt.getTime())) throw new Error('Invalid handover time');
  if (
    input.startMileage !== undefined &&
    (!Number.isInteger(input.startMileage) || input.startMileage < 0)
  ) {
    throw new Error('Start mileage must be a non-negative integer');
  }

  const vehicleRef = businessDocument('vehicles', input.vehicleId);
  const driverRef = businessDocument('drivers', input.driverId);
  const assignmentRef = doc(businessCollection('vehicleAssignments'));
  const now = Timestamp.now();

  await runTransaction(db, async (transaction) => {
    const [vehicleSnapshot, driverSnapshot] = await Promise.all([
      transaction.get(vehicleRef),
      transaction.get(driverRef),
    ]);

    if (!vehicleSnapshot.exists()) throw new Error('Vehicle does not exist');
    if (!driverSnapshot.exists()) throw new Error('Driver does not exist');
    if (vehicleSnapshot.data().status !== 'AVAILABLE' || vehicleSnapshot.data().currentDriverId) {
      throw new Error('Vehicle is not available');
    }
    if (driverSnapshot.data().status !== 'ACTIVE') throw new Error('Driver is not active');
    if (driverSnapshot.data().currentAssignmentId)
      throw new Error('Driver already has an open assignment');

    transaction.set(assignmentRef, {
      vehicleId: input.vehicleId,
      driverId: input.driverId,
      startAt: Timestamp.fromDate(input.startAt),
      ...(input.startMileage !== undefined ? { startMileage: input.startMileage } : {}),
      startNotes: optionalText(input.startNotes),
      status: 'OPEN',
      createdAt: now,
      updatedAt: now,
    });
    transaction.update(vehicleRef, {
      status: 'IN_USE',
      currentDriverId: input.driverId,
      updatedAt: now,
    });
    transaction.update(driverRef, { currentAssignmentId: assignmentRef.id, updatedAt: now });
  });

  return assignmentRef.id;
};

export const closeVehicleAssignment = async (id: string, input: VehicleAssignmentReturn) => {
  validateId(id, 'Vehicle assignment');
  if (!Number.isFinite(input.endAt.getTime())) throw new Error('Invalid return time');
  if (!input.endCondition.trim()) throw new Error('Return condition is required');
  if (
    input.endMileage !== undefined &&
    (!Number.isInteger(input.endMileage) || input.endMileage < 0)
  ) {
    throw new Error('End mileage must be a non-negative integer');
  }

  const assignmentRef = businessDocument('vehicleAssignments', id);
  const now = Timestamp.now();

  await runTransaction(db, async (transaction) => {
    const assignmentSnapshot = await transaction.get(assignmentRef);
    if (!assignmentSnapshot.exists()) throw new Error('Assignment does not exist');
    const assignment = assignmentSnapshot.data();
    if (assignment.status !== 'OPEN') throw new Error('Assignment is already closed');
    if (!(assignment.startAt instanceof Timestamp))
      throw new Error('Assignment has no valid handover time');
    if (input.endAt.getTime() <= assignment.startAt.toDate().getTime()) {
      throw new Error('Return time must be after handover time');
    }
    if (
      typeof assignment.startMileage === 'number' &&
      input.endMileage !== undefined &&
      input.endMileage < assignment.startMileage
    ) {
      throw new Error('End mileage cannot be less than start mileage');
    }

    const vehicleRef = businessDocument('vehicles', String(assignment.vehicleId));
    const driverRef = businessDocument('drivers', String(assignment.driverId));
    const [vehicleSnapshot, driverSnapshot] = await Promise.all([
      transaction.get(vehicleRef),
      transaction.get(driverRef),
    ]);
    if (!vehicleSnapshot.exists()) throw new Error('Assigned vehicle does not exist');
    if (!driverSnapshot.exists()) throw new Error('Assigned driver does not exist');
    if (
      vehicleSnapshot.data().currentDriverId &&
      vehicleSnapshot.data().currentDriverId !== assignment.driverId
    ) {
      throw new Error('Vehicle has a different open assignment');
    }
    if (
      driverSnapshot.data().currentAssignmentId &&
      driverSnapshot.data().currentAssignmentId !== id
    ) {
      throw new Error('Driver has a different open assignment');
    }

    transaction.update(assignmentRef, {
      endAt: Timestamp.fromDate(input.endAt),
      ...(input.endMileage !== undefined ? { endMileage: input.endMileage } : {}),
      endNotes: optionalText(input.endNotes),
      endCondition: optionalText(input.endCondition),
      status: 'CLOSED',
      updatedAt: now,
    });
    const vehicle = vehicleSnapshot.data();
    transaction.update(vehicleRef, {
      ...(vehicle.status === 'IN_USE' ? { status: 'AVAILABLE' } : {}),
      ...(vehicle.currentDriverId === assignment.driverId
        ? { currentDriverId: deleteField() }
        : {}),
      updatedAt: now,
    });
    transaction.update(driverRef, {
      ...(driverSnapshot.data().currentAssignmentId === id
        ? { currentAssignmentId: deleteField() }
        : {}),
      updatedAt: now,
    });
  });
};

const once = <T>(
  subscribe: (next: (items: T) => void, fail: (error: Error) => void) => () => void,
): Promise<T> =>
  new Promise((resolve, reject) => {
    let settled = false;
    let unsubscribe: (() => void) | undefined;
    unsubscribe = subscribe(
      (items) => {
        if (settled) return;
        settled = true;
        unsubscribe?.();
        resolve(items);
      },
      (error) => {
        if (settled) return;
        settled = true;
        unsubscribe?.();
        reject(error);
      },
    );
  });

export const getVehicles = (): Promise<Vehicle[]> => once(listenVehicles);

export const getVehicleById = async (id: string): Promise<Vehicle | null> => {
  const vehicles = await getVehicles();
  return vehicles.find((vehicle) => vehicle.id === id) ?? null;
};

export const getDrivers = (): Promise<Driver[]> => once(listenDrivers);

export const getDriverById = async (id: string): Promise<Driver | null> => {
  const drivers = await getDrivers();
  return drivers.find((driver) => driver.id === id) ?? null;
};

export const getVehicleAssignments = (): Promise<VehicleAssignment[]> =>
  once(listenVehicleAssignments);
