import { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Input } from '../src/ui/Input';
import { Card, Paragraph, XStack, YStack } from 'tamagui';
import { Button } from '../src/ui/Button';
import { H1, H2 } from '../src/ui/Headings';
import { useSession } from '../src/features/auth/useSession';
import {
  createDriver,
  createVehicleAssignment,
  createVehicle,
  closeVehicleAssignment,
  Driver,
  DriverInput,
  DriverStatus,
  listenDrivers,
  listenVehicles,
  listenVehicleAssignments,
  updateDriver,
  updateVehicle,
  VehicleAssignment,
  Vehicle,
  VehicleInput,
  VehicleStatus,
} from '../src/features/fleet/repository';
import { jerusalemDateTimeFields, parseJerusalemDateTime } from '../src/lib/dateTime';
import { firebaseConfigured } from '../src/lib/firebase';
import { PageHeader } from '../src/ui/PageHeader';
import { DateTimeField } from '../src/ui/DateTimeField';
import { DateRangePicker } from '../src/ui/DateRangePicker';
import { filterVehicles } from '../src/features/fleet/vehicleSearch';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';

type FleetTab = 'vehicles' | 'drivers' | 'assignments';
type RecordForm = 'vehicles' | 'drivers';
type VehicleCondition = 'EXCELLENT' | 'GOOD' | 'FAIR' | 'POOR';
const vehicleConditionOptions: Array<{ value: VehicleCondition; label: string }> = [
  { value: 'EXCELLENT', label: 'fleetUi.conditions.EXCELLENT' },
  { value: 'GOOD', label: 'fleetUi.conditions.GOOD' },
  { value: 'FAIR', label: 'fleetUi.conditions.FAIR' },
  { value: 'POOR', label: 'fleetUi.conditions.POOR' },
];

const vehicleStatusOptions: Array<{ value: VehicleStatus; label: string }> = [
  { value: 'AVAILABLE', label: 'fleetUi.vehicleStatuses.AVAILABLE' },
  { value: 'IN_USE', label: 'fleetUi.vehicleStatuses.IN_USE' },
  { value: 'MAINTENANCE', label: 'fleetUi.vehicleStatuses.MAINTENANCE' },
  { value: 'OUT_OF_SERVICE', label: 'fleetUi.vehicleStatuses.OUT_OF_SERVICE' },
];

const driverStatusOptions: Array<{ value: DriverStatus; label: string }> = [
  { value: 'ACTIVE', label: 'fleetUi.driverStatuses.ACTIVE' },
  { value: 'INACTIVE', label: 'fleetUi.driverStatuses.INACTIVE' },
];

const vehicleStatusLabel = (status: VehicleStatus) =>
  vehicleStatusOptions.find((option) => option.value === status)?.label ?? status;

const validIsoDate = (value: string) => {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const optionalIsoDate = z
  .string()
  .refine((value) => !value || validIsoDate(value), 'fleetUi.validation.isoDate');
const optionalInteger = (min: number, max = Number.MAX_SAFE_INTEGER) =>
  z
    .string()
    .refine(
      (value) =>
        !value ||
        (/^\d+$/.test(value) &&
          Number.isSafeInteger(Number(value)) &&
          Number(value) >= min &&
          Number(value) <= max),
      'fleetUi.validation.integer',
    );
const vehicleSchema = z.object({
  vehicleName: z.string().trim().min(1, 'fleetUi.validation.vehicleName'),
  registrationNumber: z.string().trim().min(1, 'fleetUi.validation.registrationNumber'),
  manufacturer: z.string(),
  model: z.string(),
  year: optionalInteger(1900, 2200),
  seatCount: optionalInteger(1),
  vehicleStatus: z.enum(['AVAILABLE', 'IN_USE', 'MAINTENANCE', 'OUT_OF_SERVICE']),
  vehicleCondition: z.enum(['EXCELLENT', 'GOOD', 'FAIR', 'POOR']),
  vehicleConditionDescription: z.string(),
  testExpiryDate: optionalIsoDate,
  insuranceExpiryDate: optionalIsoDate,
  safetyOfficerName: z.string(),
  safetyOfficerPhone: z.string(),
  vehicleNotes: z.string(),
});
type VehicleFormValues = z.infer<typeof vehicleSchema>;
const defaultVehicleForm: VehicleFormValues = {
  vehicleName: '',
  registrationNumber: '',
  manufacturer: '',
  model: '',
  year: '',
  seatCount: '',
  vehicleStatus: 'AVAILABLE',
  vehicleCondition: 'GOOD',
  vehicleConditionDescription: '',
  testExpiryDate: '',
  insuranceExpiryDate: '',
  safetyOfficerName: '',
  safetyOfficerPhone: '',
  vehicleNotes: '',
};
const driverSchema = z.object({
  driverName: z.string().trim().min(1, 'fleetUi.validation.driverName'),
  driverPhone: z.string(),
  driverEmail: z.string().trim().email('fleetUi.validation.driverEmail').or(z.literal('')),
  licenseNumber: z.string(),
  licenseExpiryDate: optionalIsoDate,
  driverNotes: z.string(),
  driverStatus: z.enum(['ACTIVE', 'INACTIVE']),
});
type DriverFormValues = z.infer<typeof driverSchema>;
const defaultDriverForm: DriverFormValues = {
  driverName: '',
  driverPhone: '',
  driverEmail: '',
  licenseNumber: '',
  licenseExpiryDate: '',
  driverNotes: '',
  driverStatus: 'ACTIVE',
};
const handoverSchema = z
  .object({
    selectedVehicleId: z.string().min(1, 'fleetUi.validation.selectVehicle'),
    selectedDriverId: z.string().min(1, 'fleetUi.validation.selectDriver'),
    startDate: z.string(),
    startTime: z.string(),
    startMileage: optionalInteger(0),
    startNotes: z.string(),
  })
  .refine((values) => Boolean(parseJerusalemDateTime(values.startDate, values.startTime)), {
    path: ['startDate'],
    message: 'fleetUi.validation.jerusalemDateTime',
  });
type HandoverFormValues = z.infer<typeof handoverSchema>;
const defaultHandoverForm: HandoverFormValues = {
  selectedVehicleId: '',
  selectedDriverId: '',
  startDate: '',
  startTime: '',
  startMileage: '',
  startNotes: '',
};
const returnSchema = z
  .object({
    endDate: z.string(),
    endTime: z.string(),
    endMileage: optionalInteger(0),
    endNotes: z.string(),
    endCondition: z.string().trim().min(1, 'fleetUi.validation.endCondition'),
  })
  .refine((values) => Boolean(parseJerusalemDateTime(values.endDate, values.endTime)), {
    path: ['endDate'],
    message: 'fleetUi.validation.jerusalemDateTime',
  });
type ReturnFormValues = z.infer<typeof returnSchema>;
const defaultReturnForm: ReturnFormValues = {
  endDate: '',
  endTime: '',
  endMileage: '',
  endNotes: '',
  endCondition: '',
};

const daysUntil = (isoDate: string) => {
  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(
    new Date(),
  );
  const today = Date.parse(`${todayKey}T00:00:00.000Z`);
  return Math.floor((Date.parse(`${isoDate}T00:00:00.000Z`) - today) / 86_400_000);
};

const assignmentErrorMessage = (cause: unknown, fallback: string) => {
  const message = cause instanceof Error ? cause.message : '';
  const knownErrors: Record<string, string> = {
    'Vehicle does not exist': 'fleetUi.errors.vehicleNotFound',
    'Driver does not exist': 'fleetUi.errors.driverNotFound',
    'Vehicle is not available': 'fleetUi.errors.vehicleNotAvailable',
    'Driver is not active': 'fleetUi.errors.driverNotActive',
    'Vehicle already has an open assignment': 'fleetUi.errors.vehicleOpenAssignment',
    'Driver already has an open assignment': 'fleetUi.errors.driverOpenAssignment',
    'Assignment does not exist': 'fleetUi.errors.assignmentNotFound',
    'Assignment is already closed': 'fleetUi.errors.assignmentClosed',
    'Assignment has no valid handover time': 'fleetUi.errors.assignmentNoHandoverTime',
    'Return time must be after handover time': 'fleetUi.errors.returnAfterHandover',
    'End mileage cannot be less than start mileage': 'fleetUi.errors.endMileageLower',
    'Assigned vehicle does not exist': 'fleetUi.errors.assignedVehicleNotFound',
    'Assigned driver does not exist': 'fleetUi.errors.assignedDriverNotFound',
    'Driver has a different open assignment': 'fleetUi.errors.driverOtherOpen',
    'Vehicle has a different open assignment': 'fleetUi.errors.vehicleOtherOpen',
    'Vehicle can only be marked in use through handover': 'fleetUi.errors.inUseRequiresHandover',
    'Vehicle has an open assignment': 'fleetUi.errors.vehicleHasOpenReturnFirst',
    'Driver has an open assignment': 'fleetUi.errors.driverHasOpenReturnFirst',
  };
  return knownErrors[message] ?? fallback;
};

export default function FleetScreen() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en-US' : 'he-IL';
  const router = useRouter();
  const { user, loading } = useSession();
  const [tab, setTab] = useState<FleetTab>('vehicles');
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [vehicleStatusFilters, setVehicleStatusFilters] = useState<VehicleStatus[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [assignments, setAssignments] = useState<VehicleAssignment[]>([]);
  const [formKind, setFormKind] = useState<RecordForm | null>(null);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [returningAssignment, setReturningAssignment] = useState<VehicleAssignment | null>(null);
  const handoverForm = useForm<HandoverFormValues>({
    resolver: zodResolver(handoverSchema),
    defaultValues: defaultHandoverForm,
  });
  const {
    handleSubmit: handleHandoverSubmit,
    reset: resetHandover,
    setValue: setHandoverValue,
    watch: watchHandover,
    formState: { errors: handoverErrors },
  } = handoverForm;
  const handoverValues = watchHandover();
  const { selectedVehicleId, selectedDriverId, startDate, startTime, startMileage, startNotes } =
    handoverValues;
  const setSelectedVehicleId = (value: string) =>
    setHandoverValue('selectedVehicleId', value, { shouldDirty: true });
  const setSelectedDriverId = (value: string) =>
    setHandoverValue('selectedDriverId', value, { shouldDirty: true });
  const setStartDate = (value: string) =>
    setHandoverValue('startDate', value, { shouldDirty: true });
  const setStartTime = (value: string) =>
    setHandoverValue('startTime', value, { shouldDirty: true });
  const setStartMileage = (value: string) =>
    setHandoverValue('startMileage', value, { shouldDirty: true });
  const setStartNotes = (value: string) =>
    setHandoverValue('startNotes', value, { shouldDirty: true });
  const returnForm = useForm<ReturnFormValues>({
    resolver: zodResolver(returnSchema),
    defaultValues: defaultReturnForm,
  });
  const {
    handleSubmit: handleReturnSubmit,
    reset: resetReturn,
    setValue: setReturnValue,
    watch: watchReturn,
    formState: { errors: returnErrors },
  } = returnForm;
  const returnValues = watchReturn();
  const { endDate, endTime, endMileage, endNotes, endCondition } = returnValues;
  const setEndDate = (value: string) => setReturnValue('endDate', value, { shouldDirty: true });
  const setEndTime = (value: string) => setReturnValue('endTime', value, { shouldDirty: true });
  const setEndMileage = (value: string) =>
    setReturnValue('endMileage', value, { shouldDirty: true });
  const setEndNotes = (value: string) => setReturnValue('endNotes', value, { shouldDirty: true });
  const setEndCondition = (value: string) =>
    setReturnValue('endCondition', value, { shouldDirty: true });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const vehicleForm = useForm<VehicleFormValues>({
    resolver: zodResolver(vehicleSchema),
    defaultValues: defaultVehicleForm,
  });
  const {
    handleSubmit: handleVehicleSubmit,
    reset: resetVehicle,
    setValue: setVehicleValue,
    watch: watchVehicle,
    formState: { errors: vehicleErrors },
  } = vehicleForm;
  const vehicleValues = watchVehicle();
  const {
    vehicleName,
    registrationNumber,
    manufacturer,
    model,
    year,
    seatCount,
    vehicleStatus,
    vehicleCondition,
    vehicleConditionDescription,
    testExpiryDate,
    insuranceExpiryDate,
    safetyOfficerName,
    safetyOfficerPhone,
    vehicleNotes,
  } = vehicleValues;
  const setVehicleName = (value: string) =>
    setVehicleValue('vehicleName', value, { shouldDirty: true });
  const setRegistrationNumber = (value: string) =>
    setVehicleValue('registrationNumber', value, { shouldDirty: true });
  const setManufacturer = (value: string) =>
    setVehicleValue('manufacturer', value, { shouldDirty: true });
  const setModel = (value: string) => setVehicleValue('model', value, { shouldDirty: true });
  const setYear = (value: string) => setVehicleValue('year', value, { shouldDirty: true });
  const setSeatCount = (value: string) =>
    setVehicleValue('seatCount', value, { shouldDirty: true });
  const setVehicleStatus = (value: VehicleStatus) =>
    setVehicleValue('vehicleStatus', value, { shouldDirty: true });
  const setVehicleCondition = (value: VehicleCondition) =>
    setVehicleValue('vehicleCondition', value, { shouldDirty: true });
  const setVehicleConditionDescription = (value: string) =>
    setVehicleValue('vehicleConditionDescription', value, { shouldDirty: true });
  const setTestExpiryDate = (value: string) =>
    setVehicleValue('testExpiryDate', value, { shouldDirty: true });
  const setInsuranceExpiryDate = (value: string) =>
    setVehicleValue('insuranceExpiryDate', value, { shouldDirty: true });
  const setSafetyOfficerName = (value: string) =>
    setVehicleValue('safetyOfficerName', value, { shouldDirty: true });
  const setSafetyOfficerPhone = (value: string) =>
    setVehicleValue('safetyOfficerPhone', value, { shouldDirty: true });
  const setVehicleNotes = (value: string) =>
    setVehicleValue('vehicleNotes', value, { shouldDirty: true });
  const driverForm = useForm<DriverFormValues>({
    resolver: zodResolver(driverSchema),
    defaultValues: defaultDriverForm,
  });
  const {
    handleSubmit: handleDriverSubmit,
    reset: resetDriver,
    setValue: setDriverValue,
    watch: watchDriver,
    formState: { errors: driverErrors },
  } = driverForm;
  const driverValues = watchDriver();
  const {
    driverName,
    driverPhone,
    driverEmail,
    licenseNumber,
    licenseExpiryDate,
    driverNotes,
    driverStatus,
  } = driverValues;
  const setDriverName = (value: string) =>
    setDriverValue('driverName', value, { shouldDirty: true });
  const setDriverPhone = (value: string) =>
    setDriverValue('driverPhone', value, { shouldDirty: true });
  const setDriverEmail = (value: string) =>
    setDriverValue('driverEmail', value, { shouldDirty: true });
  const setLicenseNumber = (value: string) =>
    setDriverValue('licenseNumber', value, { shouldDirty: true });
  const setLicenseExpiryDate = (value: string) =>
    setDriverValue('licenseExpiryDate', value, { shouldDirty: true });
  const setDriverNotes = (value: string) =>
    setDriverValue('driverNotes', value, { shouldDirty: true });
  const setDriverStatus = (value: DriverStatus) =>
    setDriverValue('driverStatus', value, { shouldDirty: true });

  const expiryAlerts = useMemo(() => {
    const alerts: string[] = [];
    for (const vehicle of vehicles) {
      if (vehicle.status === 'MAINTENANCE')
        alerts.push(t('fleetUi.alerts.maintenance', { name: vehicle.name }));
      if (vehicle.status === 'OUT_OF_SERVICE')
        alerts.push(t('fleetUi.alerts.outOfService', { name: vehicle.name }));
      for (const [label, date] of [
        [t('fleetUi.alerts.test'), vehicle.testExpiryDate],
        [t('fleetUi.alerts.insurance'), vehicle.insuranceExpiryDate],
      ] as const) {
        if (!date || !validIsoDate(date)) continue;
        const remainingDays = daysUntil(date);
        if (remainingDays > 30) continue;
        const dueText =
          remainingDays < 0
            ? t('fleetUi.alerts.expiredDaysAgo', { days: Math.abs(remainingDays) })
            : remainingDays === 0
              ? t('fleetUi.alerts.expiresToday')
              : t('fleetUi.alerts.expiresInDays', { days: remainingDays });
        alerts.push(`${vehicle.name}: ${label} ${dueText} (${date})`);
      }
    }
    return alerts;
  }, [vehicles]);
  const filteredVehicles = useMemo(
    () => filterVehicles(vehicles, vehicleSearch, vehicleStatusFilters),
    [vehicleSearch, vehicleStatusFilters, vehicles],
  );
  const toggleVehicleStatusFilter = (status: VehicleStatus) => {
    setVehicleStatusFilters((selected) =>
      selected.includes(status)
        ? selected.filter((value) => value !== status)
        : [...selected, status],
    );
  };
  const availableVehicles = vehicles.filter(
    (vehicle) => vehicle.status === 'AVAILABLE' && !vehicle.currentDriverId,
  );
  const availableDrivers = drivers.filter(
    (driver) => driver.status === 'ACTIVE' && !driver.currentAssignmentId,
  );

  useEffect(() => {
    if (!user) return;
    const stopVehicles = listenVehicles(setVehicles, (cause) => setError(cause.message));
    const stopDrivers = listenDrivers(setDrivers, (cause) => setError(cause.message));
    const stopAssignments = listenVehicleAssignments(setAssignments, (cause) =>
      setError(cause.message),
    );
    return () => {
      stopVehicles();
      stopDrivers();
      stopAssignments();
    };
  }, [user]);

  useEffect(() => {
    if (!loading && !user) router.replace('/');
  }, [loading, router, user]);

  const resetForm = () => {
    resetVehicle(defaultVehicleForm);
    resetDriver(defaultDriverForm);
    setEditingId(null);
  };

  const openNewVehicle = () => {
    resetForm();
    setError('');
    setFormKind('vehicles');
  };

  const openNewDriver = () => {
    resetForm();
    setError('');
    setFormKind('drivers');
  };

  const openVehicle = (vehicle: Vehicle) => {
    resetVehicle({
      vehicleName: vehicle.name,
      registrationNumber: vehicle.registrationNumber,
      manufacturer: vehicle.manufacturer ?? '',
      model: vehicle.model ?? '',
      year: vehicle.year?.toString() ?? '',
      seatCount: vehicle.seatCount?.toString() ?? '',
      vehicleStatus: vehicle.status,
      vehicleCondition: vehicle.condition ?? 'GOOD',
      vehicleConditionDescription: vehicle.conditionDescription ?? '',
      testExpiryDate: vehicle.testExpiryDate ?? '',
      insuranceExpiryDate: vehicle.insuranceExpiryDate ?? '',
      safetyOfficerName: vehicle.safetyOfficerName ?? '',
      safetyOfficerPhone: vehicle.safetyOfficerPhone ?? '',
      vehicleNotes: vehicle.notes ?? '',
    });
    setEditingId(vehicle.id);
    setError('');
    setFormKind('vehicles');
  };

  const openDriver = (driver: Driver) => {
    resetDriver({
      driverName: driver.fullName,
      driverPhone: driver.phone ?? '',
      driverEmail: driver.email ?? '',
      licenseNumber: driver.licenseNumber ?? '',
      licenseExpiryDate: driver.licenseExpiryDate ?? '',
      driverNotes: driver.notes ?? '',
      driverStatus: driver.status,
    });
    setEditingId(driver.id);
    setError('');
    setFormKind('drivers');
  };

  const openNewHandover = () => {
    const now = jerusalemDateTimeFields(new Date());
    resetHandover({ ...defaultHandoverForm, startDate: now.date, startTime: now.time });
    setError('');
    setHandoverOpen(true);
  };

  const openReturn = (assignment: VehicleAssignment) => {
    const now = jerusalemDateTimeFields(new Date());
    resetReturn({ ...defaultReturnForm, endDate: now.date, endTime: now.time });
    setError('');
    setReturningAssignment(assignment);
  };

  const persistHandover = async (values: HandoverFormValues) => {
    const startAt = parseJerusalemDateTime(values.startDate, values.startTime);
    if (!startAt) return;
    const mileage = values.startMileage ? Number(values.startMileage) : undefined;
    setSaving(true);
    setError('');
    try {
      await createVehicleAssignment({
        vehicleId: values.selectedVehicleId,
        driverId: values.selectedDriverId,
        startAt,
        startMileage: mileage,
        startNotes: values.startNotes,
      });
      setHandoverOpen(false);
      setNotice(t('fleetUi.notices.handoverSaved'));
    } catch (cause) {
      setError(assignmentErrorMessage(cause, t('fleetUi.errors.handoverFailed')));
    } finally {
      setSaving(false);
    }
  };

  const showFormValidationError = (
    _validationErrors: Record<string, { message?: string } | undefined>,
    _fallback: string,
  ) => {
    setError('');
  };
  const saveHandover = () =>
    handleHandoverSubmit(persistHandover, (validationErrors) =>
      showFormValidationError(validationErrors, t('fleetUi.errors.checkHandoverDetails')),
    )();

  const persistReturn = async (values: ReturnFormValues) => {
    if (!returningAssignment) return;
    const endAt = parseJerusalemDateTime(values.endDate, values.endTime);
    if (!endAt) {
      setError(t('fleetUi.validation.jerusalemDateTime'));
      return;
    }
    const mileage = values.endMileage ? Number(values.endMileage) : undefined;
    if (endAt.getTime() <= returningAssignment.startAt.getTime()) {
      setError(t('fleetUi.errors.returnAfterHandover'));
      return;
    }
    if (
      returningAssignment.startMileage !== undefined &&
      mileage !== undefined &&
      mileage < returningAssignment.startMileage
    ) {
      setError(t('fleetUi.errors.endMileageLowerStart'));
      return;
    }

    setSaving(true);
    setError('');
    try {
      await closeVehicleAssignment(returningAssignment.id, {
        endAt,
        endMileage: mileage,
        endNotes: values.endNotes,
        endCondition: values.endCondition,
      });
      setReturningAssignment(null);
      setNotice(t('fleetUi.notices.returnSaved'));
    } catch (cause) {
      setError(assignmentErrorMessage(cause, t('fleetUi.errors.returnFailed')));
    } finally {
      setSaving(false);
    }
  };

  const saveReturn = () =>
    handleReturnSubmit(persistReturn, (validationErrors) =>
      showFormValidationError(validationErrors, t('fleetUi.errors.checkReturnDetails')),
    )();

  const persistVehicle = async (values: VehicleFormValues) => {
    setError('');
    const currentVehicle = vehicles.find((vehicle) => vehicle.id === editingId);
    if (values.vehicleStatus === 'IN_USE' && !currentVehicle?.currentDriverId) {
      setError(t('fleetUi.errors.inUseViaHandover'));
      return;
    }
    if (currentVehicle?.currentDriverId && values.vehicleStatus !== 'IN_USE') {
      setError(t('fleetUi.errors.vehicleHasOpenReturnFirst'));
      return;
    }
    const input: VehicleInput = {
      name: values.vehicleName.trim(),
      registrationNumber: values.registrationNumber.trim(),
      manufacturer: values.manufacturer,
      model: values.model,
      year: values.year ? Number(values.year) : undefined,
      seatCount: values.seatCount ? Number(values.seatCount) : undefined,
      status: values.vehicleStatus,
      condition: values.vehicleCondition,
      conditionDescription: values.vehicleConditionDescription,
      testExpiryDate: values.testExpiryDate,
      insuranceExpiryDate: values.insuranceExpiryDate,
      safetyOfficerName: values.safetyOfficerName,
      safetyOfficerPhone: values.safetyOfficerPhone,
      notes: values.vehicleNotes,
    };
    setSaving(true);
    try {
      if (editingId) await updateVehicle(editingId, input);
      else await createVehicle(input);
      setNotice(
        editingId ? t('fleetUi.notices.vehicleUpdated') : t('fleetUi.notices.vehicleAdded'),
      );
      setFormKind(null);
      resetForm();
    } catch (cause) {
      setError(assignmentErrorMessage(cause, t('fleetUi.errors.vehicleSaveFailed')));
    } finally {
      setSaving(false);
    }
  };

  const persistDriver = async (values: DriverFormValues) => {
    setError('');
    if (
      values.driverStatus === 'INACTIVE' &&
      drivers.some((driver) => driver.id === editingId && driver.currentAssignmentId)
    ) {
      setError(t('fleetUi.errors.driverHasOpenReturnFirst'));
      return;
    }
    const input: DriverInput = {
      fullName: values.driverName.trim(),
      phone: values.driverPhone,
      email: values.driverEmail,
      licenseNumber: values.licenseNumber,
      licenseExpiryDate: values.licenseExpiryDate,
      notes: values.driverNotes,
      status: values.driverStatus,
    };
    setSaving(true);
    try {
      if (editingId) await updateDriver(editingId, input);
      else await createDriver(input);
      setNotice(editingId ? t('fleetUi.notices.driverUpdated') : t('fleetUi.notices.driverAdded'));
      setFormKind(null);
      resetForm();
    } catch (cause) {
      setError(assignmentErrorMessage(cause, t('fleetUi.errors.driverSaveFailed')));
    } finally {
      setSaving(false);
    }
  };
  const saveRecord = () =>
    formKind === 'vehicles'
      ? handleVehicleSubmit(persistVehicle, (validationErrors) =>
          showFormValidationError(validationErrors, t('fleetUi.errors.checkVehicleDetails')),
        )()
      : handleDriverSubmit(persistDriver, (validationErrors) =>
          showFormValidationError(validationErrors, t('fleetUi.errors.checkDriverDetails')),
        )();

  if (!firebaseConfigured || loading || !user) {
    return (
      <YStack flex={1} alignItems="center" justifyContent="center">
        <Paragraph>
          {!firebaseConfigured ? t('tripUi.firebaseMissing') : t('tripUi.loading')}
        </Paragraph>
      </YStack>
    );
  }

  return (
    <YStack flex={1} backgroundColor="$gray1">
      <PageHeader title={t('fleetUi.pageTitle')} description={t('fleetUi.pageDescription')} />
      <ScrollView
        contentContainerStyle={{ padding: 20, alignItems: 'center' }}
        keyboardShouldPersistTaps="handled"
      >
        <YStack width="100%" maxWidth={920} gap="$4">
          <XStack gap="$2">
            <Button theme={tab === 'vehicles' ? 'blue' : 'alt1'} onPress={() => setTab('vehicles')}>
              {t('fleetUi.tabs.vehiclesCount', { count: vehicles.length })}
            </Button>
            <Button theme={tab === 'drivers' ? 'blue' : 'alt1'} onPress={() => setTab('drivers')}>
              {t('fleetUi.tabs.driversCount', { count: drivers.length })}
            </Button>
            <Button
              theme={tab === 'assignments' ? 'blue' : 'alt1'}
              onPress={() => setTab('assignments')}
            >
              {t('fleetUi.tabs.assignments')}
            </Button>
          </XStack>
          {expiryAlerts.length > 0 ? (
            <Card elevate padding="$4" gap="$2" borderWidth={1} borderColor="$gray4">
              <H2>{t('fleetUi.alerts.title')}</H2>
              {expiryAlerts.map((alert) => (
                <Paragraph key={alert} color="$red10">
                  {alert}
                </Paragraph>
              ))}
            </Card>
          ) : null}
          <Card elevate padding="$4" gap="$3" borderWidth={1} borderColor="$gray4">
            <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$2">
              <H2>
                {tab === 'vehicles'
                  ? t('fleetUi.tabs.vehicles')
                  : tab === 'drivers'
                    ? t('fleetUi.tabs.drivers')
                    : t('fleetUi.tabs.assignments')}
              </H2>
              {tab === 'assignments' ? (
                <Button theme="blue" onPress={openNewHandover}>
                  {t('fleetUi.actions.handover')}
                </Button>
              ) : (
                <Button theme="blue" onPress={tab === 'vehicles' ? openNewVehicle : openNewDriver}>
                  {tab === 'vehicles'
                    ? t('fleetUi.actions.newVehicle')
                    : t('fleetUi.actions.newDriver')}
                </Button>
              )}
            </XStack>
            {notice ? <Paragraph color="$blue9">{notice}</Paragraph> : null}
            {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
            {tab === 'vehicles' ? (
              <>
                <Input
                  value={vehicleSearch}
                  onChangeText={setVehicleSearch}
                  placeholder={t('fleetUi.filters.searchPlaceholder')}
                  accessibilityLabel={t('fleetUi.filters.searchLabel')}
                />
                <YStack gap="$2">
                  <Paragraph color="$gray10">{t('fleetUi.filters.statusFilterLabel')}</Paragraph>
                  <XStack flexWrap="wrap" gap="$2">
                    <Button
                      size="$2"
                      theme={vehicleStatusFilters.length === 0 ? 'blue' : 'alt1'}
                      onPress={() => setVehicleStatusFilters([])}
                    >
                      {t('fleetUi.filters.allStatuses')}
                    </Button>
                    {vehicleStatusOptions.map((option) => {
                      const selected = vehicleStatusFilters.includes(option.value);
                      return (
                        <Button
                          key={option.value}
                          size="$2"
                          theme={selected ? 'blue' : 'alt1'}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: selected }}
                          onPress={() => toggleVehicleStatusFilter(option.value)}
                        >
                          {selected ? '✓ ' : ''}
                          {t(option.label)}
                        </Button>
                      );
                    })}
                  </XStack>
                  <Paragraph>{t('fleetUi.vehicles.conditionTitle')}</Paragraph>
                  <XStack flexWrap="wrap" gap="$2">
                    {vehicleConditionOptions.map((option) => (
                      <Button
                        key={option.value}
                        size="$2"
                        theme={vehicleCondition === option.value ? 'blue' : 'alt1'}
                        onPress={() => setVehicleCondition(option.value)}
                      >
                        {t(option.label)}
                      </Button>
                    ))}
                  </XStack>
                  <Input
                    value={vehicleConditionDescription}
                    onChangeText={setVehicleConditionDescription}
                    placeholder={t('fleetUi.vehicles.conditionNotesPlaceholder')}
                  />
                </YStack>
                {vehicles.length === 0 ? (
                  <Paragraph color="$gray10">{t('fleetUi.vehicles.empty')}</Paragraph>
                ) : filteredVehicles.length === 0 ? (
                  <Paragraph color="$gray10">{t('fleetUi.vehicles.noMatch')}</Paragraph>
                ) : (
                  filteredVehicles.map((vehicle) => {
                    const currentDriver = drivers.find(
                      (driver) => driver.id === vehicle.currentDriverId,
                    );
                    const statusTone = {
                      AVAILABLE: { backgroundColor: '$green3', color: '$green10' },
                      IN_USE: { backgroundColor: '$blue3', color: '$blue10' },
                      MAINTENANCE: { backgroundColor: '$orange3', color: '$orange10' },
                      OUT_OF_SERVICE: { backgroundColor: '$red3', color: '$red10' },
                    }[vehicle.status];
                    return (
                      <Card
                        key={vehicle.id}
                        backgroundColor="$gray2"
                        borderColor="$gray4"
                        borderWidth={1}
                        borderRadius="$5"
                        padding="$2"
                        gap="$2"
                      >
                        <XStack justifyContent="space-between" alignItems="center" gap="$3">
                          <Paragraph
                            fontSize="$5"
                            fontWeight="700"
                            color="$gray12"
                            textAlign="right"
                          >
                            {vehicle.name}
                          </Paragraph>
                          <XStack alignItems="center" gap="$2">
                            <Paragraph
                              backgroundColor={statusTone.backgroundColor}
                              borderRadius="$10"
                              color={statusTone.color}
                              fontSize="$2"
                              fontWeight="700"
                              paddingHorizontal="$2"
                              paddingVertical="$1"
                            >
                              {vehicleStatusLabel(vehicle.status)}
                            </Paragraph>
                            <Button size="$2" onPress={() => openVehicle(vehicle)}>
                              {t('fleetUi.actions.edit')}
                            </Button>
                          </XStack>
                        </XStack>
                        <XStack flexWrap="wrap" alignItems="center" gap="$2">
                          <XStack
                            flex={1}
                            minWidth={160}
                            alignItems="center"
                            flexWrap="wrap"
                            gap="$2"
                          >
                            <Paragraph color="$gray10" fontSize="$3" textAlign="right">
                              {[vehicle.manufacturer, vehicle.model, vehicle.year]
                                .filter(Boolean)
                                .join(' ') || t('fleetUi.vehicles.noModelDetails')}
                            </Paragraph>
                            <Paragraph
                              backgroundColor="$gray1"
                              borderColor="$blue8"
                              borderWidth={1}
                              borderRadius="$2"
                              color="$blue10"
                              fontSize="$3"
                              fontWeight="700"
                              paddingHorizontal="$2"
                              paddingVertical="$1"
                              selectable
                            >
                              {vehicle.registrationNumber}
                            </Paragraph>
                          </XStack>
                          <XStack flex={2} minWidth={260} flexWrap="wrap" gap="$2">
                            {vehicle.seatCount !== undefined ? (
                              <YStack
                                flex={1}
                                minWidth={130}
                                backgroundColor="$gray3"
                                borderRadius="$3"
                                paddingHorizontal="$2"
                                paddingVertical="$1"
                                gap="$1"
                              >
                                <Paragraph color="$gray10" fontSize="$2">
                                  {t('fleetUi.vehicles.seats')}
                                </Paragraph>
                                <Paragraph fontWeight="600">{vehicle.seatCount}</Paragraph>
                              </YStack>
                            ) : null}
                            <YStack
                              flex={1}
                              minWidth={130}
                              backgroundColor="$gray3"
                              borderRadius="$3"
                              paddingHorizontal="$2"
                              paddingVertical="$1"
                              gap="$1"
                            >
                              <Paragraph color="$gray10" fontSize="$2">
                                {t('fleetUi.vehicles.currentDriver')}
                              </Paragraph>
                              <Paragraph fontWeight="600">
                                {currentDriver?.fullName ?? t('fleetUi.vehicles.unassigned')}
                              </Paragraph>
                            </YStack>
                          </XStack>
                        </XStack>
                        {vehicle.testExpiryDate || vehicle.insuranceExpiryDate ? (
                          <XStack
                            flexWrap="wrap"
                            gap="$2"
                            borderTopWidth={1}
                            borderColor="$gray4"
                            paddingTop="$1"
                          >
                            {vehicle.testExpiryDate ? (
                              <XStack flex={1} minWidth={120} alignItems="center" gap="$2">
                                <Paragraph color="$gray10" fontSize="$2">
                                  {t('fleetUi.vehicles.testUntil')}
                                </Paragraph>
                                <Paragraph fontWeight="600" selectable>
                                  {vehicle.testExpiryDate}
                                </Paragraph>
                              </XStack>
                            ) : null}
                            {vehicle.insuranceExpiryDate ? (
                              <XStack flex={1} minWidth={120} alignItems="center" gap="$2">
                                <Paragraph color="$gray10" fontSize="$2">
                                  {t('fleetUi.vehicles.insuranceUntil')}
                                </Paragraph>
                                <Paragraph fontWeight="600" selectable>
                                  {vehicle.insuranceExpiryDate}
                                </Paragraph>
                              </XStack>
                            ) : null}
                          </XStack>
                        ) : null}
                      </Card>
                    );
                  })
                )}
              </>
            ) : tab === 'drivers' ? (
              drivers.length === 0 ? (
                <Paragraph color="$gray10">{t('fleetUi.drivers.empty')}</Paragraph>
              ) : (
                drivers.map((driver) => (
                  <XStack
                    key={driver.id}
                    justifyContent="space-between"
                    alignItems="center"
                    gap="$3"
                    padding="$3"
                    borderBottomWidth={1}
                    borderColor="$gray4"
                  >
                    <YStack flex={1}>
                      <Paragraph fontWeight="700">{driver.fullName}</Paragraph>
                      <Paragraph color="$gray10">
                        {[driver.phone, driver.email].filter(Boolean).join(' · ') ||
                          t('fleetUi.drivers.noContact')}
                      </Paragraph>
                      <Paragraph color="$gray10">
                        {
                          driverStatusOptions.find((option) => option.value === driver.status)
                            ?.label
                        }
                      </Paragraph>
                      {driver.licenseNumber ? (
                        <Paragraph color="$gray10">
                          {t('fleetUi.drivers.licenseNumber', { license: driver.licenseNumber })}
                        </Paragraph>
                      ) : null}
                      {driver.licenseExpiryDate ? (
                        <Paragraph color="$gray10">
                          {t('fleetUi.drivers.licenseExpiry', { date: driver.licenseExpiryDate })}
                        </Paragraph>
                      ) : null}
                    </YStack>
                    <Button size="$2" onPress={() => openDriver(driver)}>
                      {t('fleetUi.actions.edit')}
                    </Button>
                  </XStack>
                ))
              )
            ) : assignments.length === 0 ? (
              <Paragraph color="$gray10">{t('fleetUi.assignments.empty')}</Paragraph>
            ) : (
              assignments.map((assignment) => {
                const vehicle = vehicles.find((item) => item.id === assignment.vehicleId);
                const driver = drivers.find((item) => item.id === assignment.driverId);
                return (
                  <YStack
                    key={assignment.id}
                    gap="$2"
                    padding="$3"
                    borderBottomWidth={1}
                    borderColor="$gray4"
                  >
                    <XStack justifyContent="space-between" alignItems="center" gap="$2">
                      <YStack flex={1}>
                        <Paragraph fontWeight="700">
                          {vehicle?.name ?? t('fleetUi.assignments.unknownVehicle')} ·{' '}
                          {driver?.fullName ?? t('fleetUi.assignments.unknownDriver')}
                        </Paragraph>
                        <Paragraph color="$gray10">
                          {assignment.status === 'OPEN'
                            ? t('fleetUi.assignments.open')
                            : t('fleetUi.assignments.returned')}{' '}
                          · {t('fleetUi.assignments.handoverLabel')}
                          {assignment.startAt.toLocaleString(locale, {
                            timeZone: 'Asia/Jerusalem',
                          })}
                        </Paragraph>
                        {assignment.endAt ? (
                          <Paragraph color="$gray10">
                            {t('fleetUi.assignments.returnLabel')}
                            {assignment.endAt.toLocaleString(locale, {
                              timeZone: 'Asia/Jerusalem',
                            })}
                          </Paragraph>
                        ) : null}
                      </YStack>
                      {assignment.status === 'OPEN' ? (
                        <Button size="$2" onPress={() => openReturn(assignment)}>
                          {t('fleetUi.actions.recordReturn')}
                        </Button>
                      ) : null}
                    </XStack>
                    <Paragraph color="$gray10">
                      {t('fleetUi.assignments.startMileage', {
                        mileage: assignment.startMileage ?? '—',
                      })}
                      {assignment.endMileage !== undefined
                        ? t('fleetUi.assignments.endMileage', { mileage: assignment.endMileage })
                        : ''}
                    </Paragraph>
                    {assignment.startNotes ? (
                      <Paragraph color="$gray10">
                        {t('fleetUi.assignments.startNotes', { notes: assignment.startNotes })}
                      </Paragraph>
                    ) : null}
                    {assignment.endCondition ? (
                      <Paragraph color="$gray10">
                        {t('fleetUi.assignments.endCondition', {
                          condition: assignment.endCondition,
                        })}
                      </Paragraph>
                    ) : null}
                    {assignment.endNotes ? (
                      <Paragraph color="$gray10">
                        {t('fleetUi.assignments.endNotes', { notes: assignment.endNotes })}
                      </Paragraph>
                    ) : null}
                  </YStack>
                );
              })
            )}
          </Card>
        </YStack>
      </ScrollView>

      <Modal
        visible={formKind !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setFormKind(null)}
      >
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
            keyboardShouldPersistTaps="handled"
          >
            <Card elevate padding="$4" gap="$3" width="100%" direction="rtl">
              <XStack justifyContent="space-between" alignItems="center" direction="rtl">
                <H2>
                  {formKind === 'vehicles'
                    ? editingId
                      ? t('fleetUi.vehicles.editTitle')
                      : t('fleetUi.vehicles.newTitle')
                    : editingId
                      ? t('fleetUi.drivers.editTitle')
                      : t('fleetUi.drivers.newTitle')}
                </H2>
                <Button chromeless onPress={() => setFormKind(null)}>
                  {t('fleetUi.actions.close')}
                </Button>
              </XStack>
              {formKind === 'vehicles' ? (
                <>
                  <Input
                    value={vehicleName}
                    onChangeText={setVehicleName}
                    placeholder={t('fleetUi.vehicles.namePlaceholder')}
                    errorMessage={vehicleErrors.vehicleName?.message}
                  />
                  <Input
                    value={registrationNumber}
                    onChangeText={setRegistrationNumber}
                    placeholder={t('fleetUi.vehicles.registrationPlaceholder')}
                    numericOnly
                    errorMessage={vehicleErrors.registrationNumber?.message}
                  />
                  <XStack gap="$2" direction="rtl">
                    <Input
                      flex={1}
                      value={manufacturer}
                      onChangeText={setManufacturer}
                      placeholder={t('fleetUi.vehicles.makePlaceholder')}
                    />
                    <Input
                      flex={1}
                      value={model}
                      onChangeText={setModel}
                      placeholder={t('fleetUi.vehicles.modelPlaceholder')}
                    />
                    <Input
                      flex={1}
                      value={year}
                      onChangeText={setYear}
                      placeholder={t('fleetUi.vehicles.yearPlaceholder')}
                      numericOnly
                      errorMessage={vehicleErrors.year?.message}
                    />
                  </XStack>
                  <Input
                    value={seatCount}
                    onChangeText={setSeatCount}
                    placeholder={t('fleetUi.vehicles.seatsPlaceholder')}
                    numericOnly
                    errorMessage={vehicleErrors.seatCount?.message}
                  />
                  <Paragraph>{t('fleetUi.vehicles.operationalStatus')}</Paragraph>
                  <XStack flexWrap="wrap" gap="$2">
                    {vehicleStatusOptions.map((option) => (
                      <Button
                        key={option.value}
                        size="$2"
                        theme={vehicleStatus === option.value ? 'blue' : 'alt1'}
                        onPress={() => setVehicleStatus(option.value)}
                      >
                        {t(option.label)}
                      </Button>
                    ))}
                  </XStack>
                  <DateRangePicker
                    selectionMode="single"
                    date={testExpiryDate}
                    label={t('fleetUi.vehicles.testDateLabel')}
                    dateError={vehicleErrors.testExpiryDate?.message}
                    onChange={setTestExpiryDate}
                    onClear={() => setTestExpiryDate('')}
                  />
                  <DateRangePicker
                    selectionMode="single"
                    date={insuranceExpiryDate}
                    label={t('fleetUi.vehicles.insuranceDateLabel')}
                    dateError={vehicleErrors.insuranceExpiryDate?.message}
                    onChange={setInsuranceExpiryDate}
                    onClear={() => setInsuranceExpiryDate('')}
                  />
                  <Input
                    value={safetyOfficerName}
                    onChangeText={setSafetyOfficerName}
                    placeholder={t('fleetUi.vehicles.safetyOfficerNamePlaceholder')}
                  />
                  <Input
                    value={safetyOfficerPhone}
                    onChangeText={setSafetyOfficerPhone}
                    placeholder={t('fleetUi.vehicles.safetyOfficerPhonePlaceholder')}
                    keyboardType="phone-pad"
                  />
                  <Input
                    value={vehicleNotes}
                    onChangeText={setVehicleNotes}
                    placeholder={t('fleetUi.vehicles.notesPlaceholder')}
                  />
                </>
              ) : (
                <>
                  <Input
                    value={driverName}
                    onChangeText={setDriverName}
                    placeholder={t('fleetUi.drivers.fullNamePlaceholder')}
                    errorMessage={driverErrors.driverName?.message}
                  />
                  <Input
                    value={driverPhone}
                    onChangeText={setDriverPhone}
                    placeholder={t('fleetUi.drivers.phonePlaceholder')}
                    keyboardType="phone-pad"
                  />
                  <Input
                    value={driverEmail}
                    onChangeText={setDriverEmail}
                    placeholder={t('fleetUi.drivers.emailPlaceholder')}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    errorMessage={driverErrors.driverEmail?.message}
                  />
                  <Input
                    value={licenseNumber}
                    onChangeText={setLicenseNumber}
                    placeholder={t('fleetUi.drivers.licensePlaceholder')}
                    numericOnly
                  />
                  <DateRangePicker
                    selectionMode="single"
                    date={licenseExpiryDate}
                    label={t('fleetUi.drivers.licenseExpiryLabel')}
                    dateError={driverErrors.licenseExpiryDate?.message}
                    onChange={setLicenseExpiryDate}
                    onClear={() => setLicenseExpiryDate('')}
                  />
                  <Paragraph>{t('fleetUi.drivers.statusLabel')}</Paragraph>
                  <XStack flexWrap="wrap" gap="$2">
                    {driverStatusOptions.map((option) => (
                      <Button
                        key={option.value}
                        size="$2"
                        theme={driverStatus === option.value ? 'blue' : 'alt1'}
                        onPress={() => setDriverStatus(option.value)}
                      >
                        {t(option.label)}
                      </Button>
                    ))}
                  </XStack>
                  <Input
                    value={driverNotes}
                    onChangeText={setDriverNotes}
                    placeholder={t('fleetUi.vehicles.notesPlaceholder')}
                  />
                </>
              )}
              {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
              <XStack gap="$2">
                <Button theme="blue" onPress={saveRecord} disabled={saving}>
                  {saving ? t('fleetUi.actions.saving') : t('fleetUi.actions.save')}
                </Button>
                <Button onPress={() => setFormKind(null)}>{t('fleetUi.actions.cancel')}</Button>
              </XStack>
            </Card>
          </ScrollView>
        </YStack>
      </Modal>

      <Modal
        visible={handoverOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setHandoverOpen(false)}
      >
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
            keyboardShouldPersistTaps="handled"
          >
            <Card elevate padding="$4" gap="$3" width="100%" direction="rtl">
              <XStack justifyContent="space-between" alignItems="center" direction="rtl">
                <H2>{t('fleetUi.assignments.handoverTitle')}</H2>
                <Button chromeless onPress={() => setHandoverOpen(false)}>
                  {t('fleetUi.actions.close')}
                </Button>
              </XStack>
              <Paragraph>{t('fleetUi.assignments.availableVehicle')}</Paragraph>
              {handoverErrors.selectedVehicleId?.message ? (
                <Paragraph color="$red10" accessibilityRole="alert">
                  {handoverErrors.selectedVehicleId.message}
                </Paragraph>
              ) : null}
              {availableVehicles.length === 0 ? (
                <Paragraph color="$gray10">
                  {t('fleetUi.assignments.noAvailableVehicles')}
                </Paragraph>
              ) : (
                availableVehicles.map((vehicle) => (
                  <Button
                    key={vehicle.id}
                    theme={selectedVehicleId === vehicle.id ? 'blue' : 'alt1'}
                    onPress={() => setSelectedVehicleId(vehicle.id)}
                  >
                    {vehicle.name} · {vehicle.registrationNumber}
                  </Button>
                ))
              )}
              <Paragraph>{t('fleetUi.assignments.activeDriver')}</Paragraph>
              {handoverErrors.selectedDriverId?.message ? (
                <Paragraph color="$red10" accessibilityRole="alert">
                  {handoverErrors.selectedDriverId.message}
                </Paragraph>
              ) : null}
              {availableDrivers.length === 0 ? (
                <Paragraph color="$gray10">{t('fleetUi.assignments.noActiveDrivers')}</Paragraph>
              ) : (
                availableDrivers.map((driver) => (
                  <Button
                    key={driver.id}
                    theme={selectedDriverId === driver.id ? 'blue' : 'alt1'}
                    onPress={() => setSelectedDriverId(driver.id)}
                  >
                    {driver.fullName}
                  </Button>
                ))
              )}
              <DateTimeField
                label={t('fleetUi.assignments.handoverTimeLabel')}
                date={startDate}
                time={startTime}
                errorMessage={handoverErrors.startDate?.message}
                onChange={(date, time) => {
                  setStartDate(date);
                  setStartTime(time);
                }}
              />
              <Input
                value={startMileage}
                onChangeText={setStartMileage}
                placeholder={t('fleetUi.assignments.startMileagePlaceholder')}
                numericOnly
              />
              <Input
                value={startNotes}
                onChangeText={setStartNotes}
                placeholder={t('fleetUi.assignments.startNotesPlaceholder')}
              />
              {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
              <XStack gap="$2">
                <Button theme="blue" onPress={saveHandover} disabled={saving}>
                  {saving ? t('fleetUi.actions.saving') : t('fleetUi.actions.saveHandover')}
                </Button>
                <Button onPress={() => setHandoverOpen(false)}>
                  {t('fleetUi.actions.cancel')}
                </Button>
              </XStack>
            </Card>
          </ScrollView>
        </YStack>
      </Modal>

      <Modal
        visible={returningAssignment !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setReturningAssignment(null)}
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
                <H2>{t('fleetUi.assignments.returnTitle')}</H2>
                <Button chromeless onPress={() => setReturningAssignment(null)}>
                  {t('fleetUi.actions.close')}
                </Button>
              </XStack>
              <DateTimeField
                label={t('fleetUi.assignments.returnTimeLabel')}
                date={endDate}
                time={endTime}
                errorMessage={returnErrors.endDate?.message}
                onChange={(date, time) => {
                  setEndDate(date);
                  setEndTime(time);
                }}
              />
              <Input
                value={endMileage}
                onChangeText={setEndMileage}
                placeholder={t('fleetUi.assignments.endMileagePlaceholder')}
                numericOnly
              />
              <Input
                value={endCondition}
                onChangeText={setEndCondition}
                placeholder={t('fleetUi.assignments.endConditionPlaceholder')}
                errorMessage={returnErrors.endCondition?.message}
              />
              <Input
                value={endNotes}
                onChangeText={setEndNotes}
                placeholder={t('fleetUi.assignments.endNotesPlaceholder')}
              />
              {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
              <XStack gap="$2">
                <Button theme="blue" onPress={saveReturn} disabled={saving}>
                  {saving ? t('fleetUi.actions.saving') : t('fleetUi.actions.saveReturn')}
                </Button>
                <Button onPress={() => setReturningAssignment(null)}>
                  {t('fleetUi.actions.cancel')}
                </Button>
              </XStack>
            </Card>
          </ScrollView>
        </YStack>
      </Modal>
    </YStack>
  );
}
