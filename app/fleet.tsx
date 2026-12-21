import { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { RtlInput } from '../src/ui/RtlInput';
import { Card, Input, Paragraph, XStack, YStack } from 'tamagui';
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

type FleetTab = 'vehicles' | 'drivers' | 'assignments';
type RecordForm = 'vehicles' | 'drivers';

const vehicleStatusOptions: Array<{ value: VehicleStatus; label: string }> = [
  { value: 'AVAILABLE', label: 'זמין' },
  { value: 'IN_USE', label: 'בשימוש' },
  { value: 'MAINTENANCE', label: 'בטיפול' },
  { value: 'OUT_OF_SERVICE', label: 'מושבת' },
];

const driverStatusOptions: Array<{ value: DriverStatus; label: string }> = [
  { value: 'ACTIVE', label: 'פעיל' },
  { value: 'INACTIVE', label: 'לא פעיל' },
];

const vehicleStatusLabel = (status: VehicleStatus) =>
  vehicleStatusOptions.find((option) => option.value === status)?.label ?? status;

const validIsoDate = (value: string) => {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

const daysUntil = (isoDate: string) => {
  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
  const today = Date.parse(`${todayKey}T00:00:00.000Z`);
  return Math.floor((Date.parse(`${isoDate}T00:00:00.000Z`) - today) / 86_400_000);
};

const assignmentErrorMessage = (cause: unknown, fallback: string) => {
  const message = cause instanceof Error ? cause.message : '';
  const knownErrors: Record<string, string> = {
    'Vehicle does not exist': 'הרכב שנבחר לא נמצא',
    'Driver does not exist': 'הנהג שנבחר לא נמצא',
    'Vehicle is not available': 'הרכב אינו זמין למסירה',
    'Driver is not active': 'הנהג אינו פעיל',
    'Vehicle already has an open assignment': 'לרכב כבר קיימת החזקה פתוחה',
    'Driver already has an open assignment': 'לנהג כבר קיימת החזקה פתוחה',
    'Assignment does not exist': 'רשומת המסירה לא נמצאה',
    'Assignment is already closed': 'ההחזקה כבר נסגרה',
    'Assignment has no valid handover time': 'לרשומת המסירה אין זמן תקין',
    'Return time must be after handover time': 'מועד ההחזרה חייב להיות מאוחר ממועד המסירה',
    'End mileage cannot be less than start mileage': 'הקילומטראז׳ הסופי לא יכול להיות נמוך מההתחלתי',
    'Assigned vehicle does not exist': 'הרכב המשויך לא נמצא',
    'Assigned driver does not exist': 'הנהג המשויך לא נמצא',
    'Driver has a different open assignment': 'לנהג משויכת מסירה פתוחה אחרת',
    'Vehicle has a different open assignment': 'לרכב משויכת מסירה פתוחה אחרת',
    'Vehicle can only be marked in use through handover': 'ניתן לסמן רכב כ״בשימוש״ רק באמצעות מסירה לנהג',
    'Vehicle has an open assignment': 'יש לרשום את החזרת הרכב לפני שינוי מצבו',
    'Driver has an open assignment': 'יש להשלים את החזרת הרכב לפני השבתת הנהג',
  };
  return knownErrors[message] ?? fallback;
};

export default function FleetScreen() {
  const router = useRouter();
  const { user, loading } = useSession();
  const [tab, setTab] = useState<FleetTab>('vehicles');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [assignments, setAssignments] = useState<VehicleAssignment[]>([]);
  const [formKind, setFormKind] = useState<RecordForm | null>(null);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [returningAssignment, setReturningAssignment] = useState<VehicleAssignment | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [startMileage, setStartMileage] = useState('');
  const [startNotes, setStartNotes] = useState('');
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('');
  const [endMileage, setEndMileage] = useState('');
  const [endNotes, setEndNotes] = useState('');
  const [endCondition, setEndCondition] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [vehicleName, setVehicleName] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [seatCount, setSeatCount] = useState('');
  const [vehicleStatus, setVehicleStatus] = useState<VehicleStatus>('AVAILABLE');
  const [testExpiryDate, setTestExpiryDate] = useState('');
  const [insuranceExpiryDate, setInsuranceExpiryDate] = useState('');
  const [safetyOfficerName, setSafetyOfficerName] = useState('');
  const [safetyOfficerPhone, setSafetyOfficerPhone] = useState('');
  const [vehicleNotes, setVehicleNotes] = useState('');

  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [driverEmail, setDriverEmail] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [licenseExpiryDate, setLicenseExpiryDate] = useState('');
  const [driverNotes, setDriverNotes] = useState('');
  const [driverStatus, setDriverStatus] = useState<DriverStatus>('ACTIVE');

  const expiryAlerts = useMemo(() => {
    const alerts: string[] = [];
    for (const vehicle of vehicles) {
      if (vehicle.status === 'MAINTENANCE') alerts.push(`${vehicle.name}: הרכב בטיפול`);
      if (vehicle.status === 'OUT_OF_SERVICE') alerts.push(`${vehicle.name}: הרכב מושבת`);
      for (const [label, date] of [['טסט', vehicle.testExpiryDate], ['ביטוח', vehicle.insuranceExpiryDate]] as const) {
        if (!date || !validIsoDate(date)) continue;
        const remainingDays = daysUntil(date);
        if (remainingDays > 30) continue;
        const dueText = remainingDays < 0
          ? `פג לפני ${Math.abs(remainingDays)} ימים`
          : remainingDays === 0
            ? 'פג היום'
            : `יפוג בעוד ${remainingDays} ימים`;
        alerts.push(`${vehicle.name}: ${label} ${dueText} (${date})`);
      }
    }
    return alerts;
  }, [vehicles]);
  const availableVehicles = vehicles.filter((vehicle) => vehicle.status === 'AVAILABLE' && !vehicle.currentDriverId);
  const availableDrivers = drivers.filter((driver) => driver.status === 'ACTIVE' && !driver.currentAssignmentId);

  useEffect(() => {
    if (!user) return;
    const stopVehicles = listenVehicles(setVehicles, (cause) => setError(cause.message));
    const stopDrivers = listenDrivers(setDrivers, (cause) => setError(cause.message));
    const stopAssignments = listenVehicleAssignments(setAssignments, (cause) => setError(cause.message));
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
    setVehicleName('');
    setRegistrationNumber('');
    setManufacturer('');
    setModel('');
    setYear('');
    setSeatCount('');
    setVehicleStatus('AVAILABLE');
    setTestExpiryDate('');
    setInsuranceExpiryDate('');
    setSafetyOfficerName('');
    setSafetyOfficerPhone('');
    setVehicleNotes('');
    setDriverName('');
    setDriverPhone('');
    setDriverEmail('');
    setLicenseNumber('');
    setLicenseExpiryDate('');
    setDriverNotes('');
    setDriverStatus('ACTIVE');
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
    setVehicleName(vehicle.name);
    setRegistrationNumber(vehicle.registrationNumber);
    setManufacturer(vehicle.manufacturer ?? '');
    setModel(vehicle.model ?? '');
    setYear(vehicle.year?.toString() ?? '');
    setSeatCount(vehicle.seatCount?.toString() ?? '');
    setVehicleStatus(vehicle.status);
    setTestExpiryDate(vehicle.testExpiryDate ?? '');
    setInsuranceExpiryDate(vehicle.insuranceExpiryDate ?? '');
    setSafetyOfficerName(vehicle.safetyOfficerName ?? '');
    setSafetyOfficerPhone(vehicle.safetyOfficerPhone ?? '');
    setVehicleNotes(vehicle.notes ?? '');
    setEditingId(vehicle.id);
    setError('');
    setFormKind('vehicles');
  };

  const openDriver = (driver: Driver) => {
    setDriverName(driver.fullName);
    setDriverPhone(driver.phone ?? '');
    setDriverEmail(driver.email ?? '');
    setLicenseNumber(driver.licenseNumber ?? '');
    setLicenseExpiryDate(driver.licenseExpiryDate ?? '');
    setDriverNotes(driver.notes ?? '');
    setDriverStatus(driver.status);
    setEditingId(driver.id);
    setError('');
    setFormKind('drivers');
  };

  const openNewHandover = () => {
    const now = jerusalemDateTimeFields(new Date());
    setSelectedVehicleId('');
    setSelectedDriverId('');
    setStartDate(now.date);
    setStartTime(now.time);
    setStartMileage('');
    setStartNotes('');
    setError('');
    setHandoverOpen(true);
  };

  const openReturn = (assignment: VehicleAssignment) => {
    const now = jerusalemDateTimeFields(new Date());
    setEndDate(now.date);
    setEndTime(now.time);
    setEndMileage('');
    setEndNotes('');
    setEndCondition('');
    setError('');
    setReturningAssignment(assignment);
  };

  const saveHandover = async () => {
    if (!selectedVehicleId || !selectedDriverId) {
      setError('יש לבחור רכב ונהג');
      return;
    }
    const startAt = parseJerusalemDateTime(startDate, startTime);
    if (!startAt) {
      setError('יש להזין תאריך ושעה תקינים לפי שעון ישראל');
      return;
    }
    const mileage = startMileage.trim() ? Number(startMileage) : undefined;
    if (mileage !== undefined && (!Number.isInteger(mileage) || mileage < 0)) {
      setError('הקילומטראז׳ חייב להיות מספר שלם שאינו שלילי');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await createVehicleAssignment({
        vehicleId: selectedVehicleId,
        driverId: selectedDriverId,
        startAt,
        startMileage: mileage,
        startNotes,
      });
      setHandoverOpen(false);
      setNotice('מסירת הרכב נשמרה');
    } catch (cause) {
      setError(assignmentErrorMessage(cause, 'שמירת המסירה נכשלה'));
    } finally {
      setSaving(false);
    }
  };

  const saveReturn = async () => {
    if (!returningAssignment) return;
    const endAt = parseJerusalemDateTime(endDate, endTime);
    if (!endAt) {
      setError('יש להזין תאריך ושעה תקינים לפי שעון ישראל');
      return;
    }
    const mileage = endMileage.trim() ? Number(endMileage) : undefined;
    if (mileage !== undefined && (!Number.isInteger(mileage) || mileage < 0)) {
      setError('הקילומטראז׳ חייב להיות מספר שלם שאינו שלילי');
      return;
    }
    if (endAt.getTime() <= returningAssignment.startAt.getTime()) {
      setError('מועד ההחזרה חייב להיות מאוחר ממועד המסירה');
      return;
    }
    if (!endCondition.trim()) {
      setError('יש לתעד את מצב הרכב בהחזרה');
      return;
    }
    if (returningAssignment.startMileage !== undefined && mileage !== undefined && mileage < returningAssignment.startMileage) {
      setError('הקילומטראז׳ הסופי לא יכול להיות נמוך מהקילומטראז׳ בתחילת ההחזקה');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await closeVehicleAssignment(returningAssignment.id, {
        endAt,
        endMileage: mileage,
        endNotes,
        endCondition,
      });
      setReturningAssignment(null);
      setNotice('החזרת הרכב נשמרה');
    } catch (cause) {
      setError(assignmentErrorMessage(cause, 'שמירת ההחזרה נכשלה'));
    } finally {
      setSaving(false);
    }
  };

  const saveRecord = async () => {
    setError('');
    if (formKind === 'vehicles') {
      if (!vehicleName.trim() || !registrationNumber.trim()) {
        setError('יש להזין שם רכב ומספר רישוי');
        return;
      }
      if (!validIsoDate(testExpiryDate) || !validIsoDate(insuranceExpiryDate)) {
        setError('יש להזין תאריכי טסט וביטוח בפורמט YYYY-MM-DD');
        return;
      }
      const currentVehicle = vehicles.find((vehicle) => vehicle.id === editingId);
      if (vehicleStatus === 'IN_USE' && !currentVehicle?.currentDriverId) {
        setError('יש לשנות את מצב הרכב ל״בשימוש״ דרך תהליך מסירת רכב');
        return;
      }
      if (currentVehicle?.currentDriverId && vehicleStatus !== 'IN_USE') {
        setError('יש לרשום את החזרת הרכב לפני שינוי מצבו');
        return;
      }
      const parsedYear = year.trim() ? Number(year) : undefined;
      if (parsedYear !== undefined && (!Number.isInteger(parsedYear) || parsedYear < 1900 || parsedYear > 2200)) {
        setError('יש להזין שנת ייצור תקינה');
        return;
      }
      const parsedSeatCount = seatCount.trim() ? Number(seatCount) : undefined;
      if (parsedSeatCount !== undefined && (!Number.isInteger(parsedSeatCount) || parsedSeatCount < 1)) {
        setError('יש להזין מספר מקומות ישיבה שלם וחיובי');
        return;
      }
      const input: VehicleInput = {
        name: vehicleName,
        registrationNumber,
        manufacturer,
        model,
        year: parsedYear,
        seatCount: parsedSeatCount,
        status: vehicleStatus,
        testExpiryDate,
        insuranceExpiryDate,
        safetyOfficerName,
        safetyOfficerPhone,
        notes: vehicleNotes,
      };
      setSaving(true);
      try {
        if (editingId) await updateVehicle(editingId, input);
        else await createVehicle(input);
        setNotice(editingId ? 'פרטי הרכב עודכנו' : 'הרכב נוסף לצי');
        setFormKind(null);
        resetForm();
      } catch (cause) {
        setError(assignmentErrorMessage(cause, 'שמירת הרכב נכשלה'));
      } finally {
        setSaving(false);
      }
      return;
    }

    if (formKind === 'drivers') {
      if (!driverName.trim()) {
        setError('יש להזין שם נהג');
        return;
      }
      if (!validIsoDate(licenseExpiryDate)) {
        setError('יש להזין תאריך תוקף רישיון בפורמט YYYY-MM-DD');
        return;
      }
      if (driverStatus === 'INACTIVE' && drivers.some((driver) => driver.id === editingId && driver.currentAssignmentId)) {
        setError('יש להשלים את החזרת הרכב לפני השבתת הנהג');
        return;
      }
      const input: DriverInput = {
        fullName: driverName,
        phone: driverPhone,
        email: driverEmail,
        licenseNumber,
        licenseExpiryDate,
        notes: driverNotes,
        status: driverStatus,
      };
      setSaving(true);
      try {
        if (editingId) await updateDriver(editingId, input);
        else await createDriver(input);
        setNotice(editingId ? 'פרטי הנהג עודכנו' : 'הנהג נוסף');
        setFormKind(null);
        resetForm();
      } catch (cause) {
        setError(assignmentErrorMessage(cause, 'שמירת הנהג נכשלה'));
      } finally {
        setSaving(false);
      }
    }
  };

  if (!firebaseConfigured || loading || !user) {
    return <YStack flex={1} alignItems="center" justifyContent="center"><Paragraph>{!firebaseConfigured ? 'יש להגדיר את פרטי Firebase בקובץ ‎.env‎.' : 'טוען…'}</Paragraph></YStack>;
  }

  return (
    <YStack flex={1} backgroundColor="$gray1">
      <PageHeader title="צי רכב ונהגים" description="ניהול כלי רכב, נהגים ומסירות" />
      <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center' }}>
        <YStack width="100%" maxWidth={920} gap="$4">
          <XStack gap="$2">
            <Button theme={tab === 'vehicles' ? 'blue' : 'alt1'} onPress={() => setTab('vehicles')}>רכבים ({vehicles.length})</Button>
            <Button theme={tab === 'drivers' ? 'blue' : 'alt1'} onPress={() => setTab('drivers')}>נהגים ({drivers.length})</Button>
            <Button theme={tab === 'assignments' ? 'blue' : 'alt1'} onPress={() => setTab('assignments')}>מסירות והחזרות</Button>
          </XStack>
          {expiryAlerts.length > 0 ? (
            <Card elevate padding="$4" gap="$2" borderWidth={1} borderColor="$gray4">
              <H2>התראות צי</H2>
              {expiryAlerts.map((alert) => <Paragraph key={alert} color="$red10">{alert}</Paragraph>)}
            </Card>
          ) : null}
          <Card elevate padding="$4" gap="$3" borderWidth={1} borderColor="$gray4">
            <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$2">
              <H2>{tab === 'vehicles' ? 'רכבים' : tab === 'drivers' ? 'נהגים' : 'מסירות והחזרות'}</H2>
              {tab === 'assignments'
                ? <Button theme="blue" onPress={openNewHandover}>＋ מסירת רכב</Button>
                : <Button theme="blue" onPress={tab === 'vehicles' ? openNewVehicle : openNewDriver}>
                  {tab === 'vehicles' ? '＋ רכב חדש' : '＋ נהג חדש'}
                </Button>}
            </XStack>
            {notice ? <Paragraph color="$blue9">{notice}</Paragraph> : null}
            {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
            {tab === 'vehicles' ? (
              vehicles.length === 0
                ? <Paragraph color="$gray10">אין רכבים בצי</Paragraph>
                : vehicles.map((vehicle) => {
                  const currentDriver = drivers.find((driver) => driver.id === vehicle.currentDriverId);
                  return (
                    <XStack key={vehicle.id} justifyContent="space-between" alignItems="center" gap="$3" padding="$3" borderBottomWidth={1} borderColor="$gray4">
                      <YStack flex={1}>
                        <Paragraph fontWeight="700">{vehicle.name} · {vehicle.registrationNumber}</Paragraph>
                        <Paragraph color="$gray10">
                          {[vehicle.manufacturer, vehicle.model, vehicle.year].filter(Boolean).join(' ')} · {vehicleStatusLabel(vehicle.status)}
                        </Paragraph>
                        {vehicle.seatCount !== undefined ? <Paragraph color="$gray10">מספר מקומות ישיבה: {vehicle.seatCount}</Paragraph> : null}
                        <Paragraph color="$gray10">נהג נוכחי: {currentDriver?.fullName ?? 'לא משויך'}</Paragraph>
                        {vehicle.testExpiryDate ? <Paragraph color="$gray10">טסט: {vehicle.testExpiryDate}</Paragraph> : null}
                        {vehicle.insuranceExpiryDate ? <Paragraph color="$gray10">ביטוח: {vehicle.insuranceExpiryDate}</Paragraph> : null}
                      </YStack>
                      <Button size="$2" onPress={() => openVehicle(vehicle)}>עריכה</Button>
                    </XStack>
                  );
                })
            ) : tab === 'drivers' ? drivers.length === 0
              ? <Paragraph color="$gray10">אין נהגים במערכת</Paragraph>
              : drivers.map((driver) => (
                <XStack key={driver.id} justifyContent="space-between" alignItems="center" gap="$3" padding="$3" borderBottomWidth={1} borderColor="$gray4">
                  <YStack flex={1}>
                    <Paragraph fontWeight="700">{driver.fullName}</Paragraph>
                    <Paragraph color="$gray10">{[driver.phone, driver.email].filter(Boolean).join(' · ') || 'אין פרטי קשר'}</Paragraph>
                    <Paragraph color="$gray10">{driverStatusOptions.find((option) => option.value === driver.status)?.label}</Paragraph>
                    {driver.licenseNumber ? <Paragraph color="$gray10">רישיון: {driver.licenseNumber}</Paragraph> : null}
                    {driver.licenseExpiryDate ? <Paragraph color="$gray10">תוקף רישיון: {driver.licenseExpiryDate}</Paragraph> : null}
                  </YStack>
                  <Button size="$2" onPress={() => openDriver(driver)}>עריכה</Button>
                </XStack>
              ))
              : assignments.length === 0
                ? <Paragraph color="$gray10">אין מסירות והחזרות להצגה</Paragraph>
                : assignments.map((assignment) => {
                  const vehicle = vehicles.find((item) => item.id === assignment.vehicleId);
                  const driver = drivers.find((item) => item.id === assignment.driverId);
                  return (
                    <YStack key={assignment.id} gap="$2" padding="$3" borderBottomWidth={1} borderColor="$gray4">
                      <XStack justifyContent="space-between" alignItems="center" gap="$2">
                        <YStack flex={1}>
                          <Paragraph fontWeight="700">{vehicle?.name ?? 'רכב לא ידוע'} · {driver?.fullName ?? 'נהג לא ידוע'}</Paragraph>
                          <Paragraph color="$gray10">
                            {assignment.status === 'OPEN' ? 'החזקה פתוחה' : 'הוחזר'} · מסירה {assignment.startAt.toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}
                          </Paragraph>
                          {assignment.endAt ? <Paragraph color="$gray10">החזרה {assignment.endAt.toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}</Paragraph> : null}
                        </YStack>
                        {assignment.status === 'OPEN' ? <Button size="$2" onPress={() => openReturn(assignment)}>רישום החזרה</Button> : null}
                      </XStack>
                      <Paragraph color="$gray10">
                        ק״מ במסירה: {assignment.startMileage ?? '—'}{assignment.endMileage !== undefined ? ` · ק״מ בהחזרה: ${assignment.endMileage}` : ''}
                      </Paragraph>
                      {assignment.startNotes ? <Paragraph color="$gray10">הערות מסירה: {assignment.startNotes}</Paragraph> : null}
                      {assignment.endCondition ? <Paragraph color="$gray10">מצב בהחזרה: {assignment.endCondition}</Paragraph> : null}
                      {assignment.endNotes ? <Paragraph color="$gray10">הערות החזרה: {assignment.endNotes}</Paragraph> : null}
                    </YStack>
                  );
                })}
          </Card>
        </YStack>
      </ScrollView>

      <Modal visible={formKind !== null} transparent animationType="fade" onRequestClose={() => setFormKind(null)}>
        <YStack flex={1} backgroundColor="rgba(15,23,42,0.48)" alignItems="center" justifyContent="center" padding="$3">
          <ScrollView style={{ width: '100%', maxWidth: 600, maxHeight: '92%' }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
            <Card elevate padding="$4" gap="$3" width="100%" direction="rtl">
              <XStack justifyContent="space-between" alignItems="center" direction="rtl">
                <H2>{formKind === 'vehicles' ? editingId ? 'עריכת רכב' : 'רכב חדש' : editingId ? 'עריכת נהג' : 'נהג חדש'}</H2>
                <Button chromeless onPress={() => setFormKind(null)}>סגירה</Button>
              </XStack>
              {formKind === 'vehicles' ? (
                <>
                  <RtlInput value={vehicleName} onChangeText={setVehicleName} placeholder="שם הרכב" />
                  <RtlInput value={registrationNumber} onChangeText={setRegistrationNumber} placeholder="מספר רישוי" />
                  <XStack gap="$2" direction="rtl">
                    <RtlInput flex={1} value={manufacturer} onChangeText={setManufacturer} placeholder="יצרן" />
                    <RtlInput flex={1} value={model} onChangeText={setModel} placeholder="דגם" />
                    <RtlInput flex={1} value={year} onChangeText={setYear} placeholder="שנה" keyboardType="number-pad" />
                  </XStack>
                  <RtlInput value={seatCount} onChangeText={setSeatCount} placeholder="מספר מקומות ישיבה" keyboardType="number-pad" />
                  <Paragraph>מצב תפעולי</Paragraph>
                  <XStack flexWrap="wrap" gap="$2">
                    {vehicleStatusOptions.map((option) => (
                      <Button key={option.value} size="$2" theme={vehicleStatus === option.value ? 'blue' : 'alt1'} onPress={() => setVehicleStatus(option.value)}>{option.label}</Button>
                    ))}
                  </XStack>
                  <RtlInput value={testExpiryDate} onChangeText={setTestExpiryDate} placeholder="תאריך טסט (YYYY-MM-DD)" />
                  <RtlInput value={insuranceExpiryDate} onChangeText={setInsuranceExpiryDate} placeholder="תאריך ביטוח (YYYY-MM-DD)" />
                  <RtlInput value={safetyOfficerName} onChangeText={setSafetyOfficerName} placeholder="שם קצין בטיחות" />
                  <RtlInput value={safetyOfficerPhone} onChangeText={setSafetyOfficerPhone} placeholder="טלפון קצין בטיחות" keyboardType="phone-pad" />
                  <RtlInput value={vehicleNotes} onChangeText={setVehicleNotes} placeholder="הערות" />
                </>
              ) : (
                <>
                  <RtlInput value={driverName} onChangeText={setDriverName} placeholder="שם מלא" />
                  <RtlInput value={driverPhone} onChangeText={setDriverPhone} placeholder="טלפון" keyboardType="phone-pad" />
                  <RtlInput value={driverEmail} onChangeText={setDriverEmail} placeholder="אימייל" keyboardType="email-address" autoCapitalize="none" />
                  <RtlInput value={licenseNumber} onChangeText={setLicenseNumber} placeholder="מספר רישיון" />
                  <RtlInput value={licenseExpiryDate} onChangeText={setLicenseExpiryDate} placeholder="תוקף רישיון (YYYY-MM-DD)" />
                  <Paragraph>מצב נהג</Paragraph>
                  <XStack flexWrap="wrap" gap="$2">
                    {driverStatusOptions.map((option) => (
                      <Button key={option.value} size="$2" theme={driverStatus === option.value ? 'blue' : 'alt1'} onPress={() => setDriverStatus(option.value)}>{option.label}</Button>
                    ))}
                  </XStack>
                  <RtlInput value={driverNotes} onChangeText={setDriverNotes} placeholder="הערות" />
                </>
              )}
              {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
              <XStack gap="$2">
                <Button theme="blue" onPress={saveRecord} disabled={saving}>{saving ? 'שומר…' : 'שמירה'}</Button>
                <Button onPress={() => setFormKind(null)}>ביטול</Button>
              </XStack>
            </Card>
          </ScrollView>
        </YStack>
      </Modal>

      <Modal visible={handoverOpen} transparent animationType="fade" onRequestClose={() => setHandoverOpen(false)}>
        <YStack flex={1} backgroundColor="rgba(15,23,42,0.48)" alignItems="center" justifyContent="center" padding="$3">
          <ScrollView style={{ width: '100%', maxWidth: 600, maxHeight: '92%' }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
            <Card elevate padding="$4" gap="$3" width="100%" direction="rtl">
              <XStack justifyContent="space-between" alignItems="center" direction="rtl">
                <H2>מסירת רכב לנהג</H2>
                <Button chromeless onPress={() => setHandoverOpen(false)}>סגירה</Button>
              </XStack>
              <Paragraph>רכב זמין</Paragraph>
              {availableVehicles.length === 0
                ? <Paragraph color="$gray10">אין רכבים זמינים למסירה</Paragraph>
                : availableVehicles.map((vehicle) => (
                  <Button key={vehicle.id} theme={selectedVehicleId === vehicle.id ? 'blue' : 'alt1'} onPress={() => setSelectedVehicleId(vehicle.id)}>
                    {vehicle.name} · {vehicle.registrationNumber}
                  </Button>
                ))}
              <Paragraph>נהג פעיל</Paragraph>
              {availableDrivers.length === 0
                ? <Paragraph color="$gray10">אין נהגים פעילים</Paragraph>
                : availableDrivers.map((driver) => (
                  <Button key={driver.id} theme={selectedDriverId === driver.id ? 'blue' : 'alt1'} onPress={() => setSelectedDriverId(driver.id)}>
                    {driver.fullName}
                  </Button>
                ))}
              <DateTimeField
                label="מועד מסירה"
                date={startDate}
                time={startTime}
                onChange={(date, time) => {
                  setStartDate(date);
                  setStartTime(time);
                }}
              />
              <RtlInput value={startMileage} onChangeText={setStartMileage} placeholder="קילומטראז׳ במסירה" keyboardType="number-pad" />
              <RtlInput value={startNotes} onChangeText={setStartNotes} placeholder="הערות במסירה" />
              {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
              <XStack gap="$2">
                <Button theme="blue" onPress={saveHandover} disabled={saving}>{saving ? 'שומר…' : 'שמירת מסירה'}</Button>
                <Button onPress={() => setHandoverOpen(false)}>ביטול</Button>
              </XStack>
            </Card>
          </ScrollView>
        </YStack>
      </Modal>

      <Modal visible={returningAssignment !== null} transparent animationType="fade" onRequestClose={() => setReturningAssignment(null)}>
        <YStack flex={1} backgroundColor="rgba(15,23,42,0.48)" alignItems="center" justifyContent="center" padding="$3">
          <ScrollView style={{ width: '100%', maxWidth: 560, maxHeight: '92%' }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
            <Card elevate padding="$4" gap="$3" width="100%">
              <XStack justifyContent="space-between" alignItems="center">
                <H2>החזרת רכב</H2>
                <Button chromeless onPress={() => setReturningAssignment(null)}>סגירה</Button>
              </XStack>
              <DateTimeField
                label="מועד החזרה"
                date={endDate}
                time={endTime}
                onChange={(date, time) => {
                  setEndDate(date);
                  setEndTime(time);
                }}
              />
              <RtlInput value={endMileage} onChangeText={setEndMileage} placeholder="קילומטראז׳ בהחזרה" keyboardType="number-pad" />
              <RtlInput value={endCondition} onChangeText={setEndCondition} placeholder="מצב הרכב בהחזרה" />
              <RtlInput value={endNotes} onChangeText={setEndNotes} placeholder="הערות החזרה" />
              {error ? <Paragraph color="$red10">{error}</Paragraph> : null}
              <XStack gap="$2">
                <Button theme="blue" onPress={saveReturn} disabled={saving}>{saving ? 'שומר…' : 'שמירת החזרה'}</Button>
                <Button onPress={() => setReturningAssignment(null)}>ביטול</Button>
              </XStack>
            </Card>
          </ScrollView>
        </YStack>
      </Modal>
    </YStack>
  );
}
