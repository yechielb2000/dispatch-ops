import { RtlInput } from '../src/ui/RtlInput';
import { useEffect, useMemo, useState } from 'react';
import { Image, Modal, Platform, ScrollView } from 'react-native';
import { Card, Paragraph, XStack, YStack } from 'tamagui';
import { Button } from '../src/ui/Button';
import { H1, H2 } from '../src/ui/Headings';
import { PageHeader } from '../src/ui/PageHeader';
import { FontAwesome } from '@expo/vector-icons';
import { firebaseConfigured } from '../src/lib/firebase';
import { useSession } from '../src/features/auth/useSession';
import { signInWithGoogle } from '../src/features/auth/googleSignIn';
import { createTrip, editTrip, listenTrips, NewTrip, TripConflictError, updateTripStatus } from '../src/features/calendar/repository';
import { findTripAssignmentConflicts, TripAssignmentConflict } from '../src/features/calendar/conflicts';
import { createCustomer, listenCustomers, Customer } from '../src/features/customers/repository';
import { Driver, listenDrivers, listenVehicles, Vehicle } from '../src/features/fleet/repository';
import { Trip } from '../src/features/calendar/trip';
import { getIsraelCalendarMarkers } from '../src/features/calendar/israelCalendar';
import { getCalendarMarkerBackground } from '../src/features/calendar/calendarPresentation';
import { getCalendarDateRange, getCalendarViewDates, type CalendarView } from '../src/features/calendar/calendarViews';
import { OperationsCalendar } from '../src/features/calendar/OperationsCalendar';
import { parseJerusalemDateTime } from '../src/lib/dateTime';
import { listenBusinessSettings } from '../src/features/settings/repository';
import type { BusinessSettings } from '../src/features/settings/repository';

const localDate = (year: number, month: number, day: number) => new Date(year, month, day, 12);
const dateKey = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(date);
const dateFromKey = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return localDate(year, month - 1, day);
};
const moneyToAgorot = (value: string) => Math.round(Number(value || 0) * 100);

export default function Home() {
  const { user, loading } = useSession();
  const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [calendarView, setCalendarView] = useState<CalendarView>('month');
  const [customerFilter, setCustomerFilter] = useState('');
  const [driverFilter, setDriverFilter] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [trips, setTrips] = useState<Trip[]>([]); const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]); const [drivers, setDrivers] = useState<Driver[]>([]);
  const [businessSettings, setBusinessSettings] = useState<BusinessSettings>({ name: '', defaultCalendarView: 'month' });
  const [statusFilter, setStatusFilter] = useState<Trip['status'] | 'all'>('all');
  const [formOpen, setFormOpen] = useState(false); const [customerOpen, setCustomerOpen] = useState(false); const [activeTrip, setActiveTrip] = useState<Trip | null>(null); const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [title, setTitle] = useState(''); const [customerId, setCustomerId] = useState(''); const [startTime, setStartTime] = useState('09:00'); const [endTime, setEndTime] = useState('10:00');
  const [vehicleId, setVehicleId] = useState(''); const [driverId, setDriverId] = useState('');
  const [assignmentConflicts, setAssignmentConflicts] = useState<TripAssignmentConflict[]>([]);
  const [conflictConfirmationRequired, setConflictConfirmationRequired] = useState(false);
  const [conflictNotice, setConflictNotice] = useState('');
  const [origin, setOrigin] = useState(''); const [destination, setDestination] = useState(''); const [price, setPrice] = useState(''); const [cost, setCost] = useState(''); const [notes, setNotes] = useState('');
  const [editingVatRateBasisPoints, setEditingVatRateBasisPoints] = useState<number | undefined>();
  const [newCustomer, setNewCustomer] = useState(''); const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const selectedKey = dateKey(selectedDate);
  const calendarRangeKeys = useMemo(() => getCalendarDateRange(calendarView, selectedKey), [calendarView, selectedKey]);
  const visibleDates = useMemo(() => getCalendarViewDates(calendarView, selectedKey), [calendarView, selectedKey]);
  const calendarRange = useMemo(() => {
    const start = parseJerusalemDateTime(calendarRangeKeys.startDate, '00:00');
    const end = parseJerusalemDateTime(calendarRangeKeys.endExclusiveDate, '00:00');
    return start && end ? { start, end } : null;
  }, [calendarRangeKeys.endExclusiveDate, calendarRangeKeys.startDate]);
  useEffect(() => { if (!user) return; return listenCustomers(setCustomers, (e) => setError(e.message)); }, [user]);
  useEffect(() => {
    if (!user) return;
    const stopVehicles = listenVehicles(setVehicles, (e) => setError(e.message));
    const stopDrivers = listenDrivers(setDrivers, (e) => setError(e.message));
    const stopSettings = listenBusinessSettings(setBusinessSettings, (e) => setError(e.message));
    return () => { stopVehicles(); stopDrivers(); stopSettings(); };
  }, [user]);
  useEffect(() => {
    if (!user) {
      setTrips([]);
      setLoadingTrips(false);
      return;
    }
    if (!calendarRange) {
      setTrips([]);
      setLoadingTrips(false);
      setError('טווח התאריכים ביומן אינו תקין');
      return;
    }
    setLoadingTrips(true);
    return listenTrips(
      calendarRange.start,
      calendarRange.end,
      (items) => {
        setTrips(items);
        setLoadingTrips(false);
      },
      (cause) => {
        setError(cause.message);
        setLoadingTrips(false);
      },
    );
  }, [user, calendarRange]);
  const filteredTrips = useMemo(() => {
    const includes = (value: string, query: string) =>
      !query.trim() || value.toLocaleLowerCase('he-IL').includes(query.trim().toLocaleLowerCase('he-IL'));
    return trips.filter((trip) => {
      const driverName = drivers.find((driver) => driver.id === trip.driverId)?.fullName ?? '';
      const vehicle = vehicles.find((item) => item.id === trip.vehicleId);
      const vehicleName = vehicle ? `${vehicle.name} ${vehicle.registrationNumber}` : '';
      return includes(trip.customerName, customerFilter) &&
        includes(driverName, driverFilter) &&
        includes(vehicleName, vehicleFilter);
    });
  }, [customerFilter, driverFilter, drivers, trips, vehicleFilter, vehicles]);
  const tripDays = useMemo(() => {
    const map = new Map<string, Trip[]>();
    for (const trip of filteredTrips) {
      const key = dateKey(trip.startAt);
      map.set(key, [...(map.get(key) ?? []), trip]);
    }
    return map;
  }, [filteredTrips]);
  const israelMarkers = useMemo(
    () => getIsraelCalendarMarkers(calendarRangeKeys.startDate, calendarRangeKeys.endExclusiveDate),
    [calendarRangeKeys.endExclusiveDate, calendarRangeKeys.startDate],
  );
  const activeCustomers = customers.filter((customer) => customer.isActive);
  const monthTrips = tripDays.get(selectedKey) ?? [];
  const selectedMarker = israelMarkers[selectedKey];
  const visibleTrips = statusFilter === 'all' ? monthTrips : monthTrips.filter((trip) => trip.status === statusFilter);
  const changeCalendarView = (view: CalendarView) => setCalendarView(view);
  const shiftCalendar = (amount: number) => {
    if (calendarView === 'month') {
      setSelectedDate(new Date(selectedDate.getFullYear(), selectedDate.getMonth() + amount, 1, 12));
      return;
    }
    const nextDate = new Date(selectedDate);
    nextDate.setDate(nextDate.getDate() + amount * (calendarView === 'week' ? 7 : 1));
    setSelectedDate(nextDate);
  };
  const goToToday = () => setSelectedDate(new Date());
  const changeTripStatus = async (status: Trip["status"]) => { if (!activeTrip) return; setSaving(true); setError(""); try { await updateTripStatus(activeTrip.id, status, trips); setActiveTrip(null); setNotice("סטטוס הנסיעה עודכן"); } catch(e) { setError(e instanceof Error ? e.message : "עדכון הנסיעה נכשל"); } finally { setSaving(false); } };
  const openEditTrip = () => { if (!activeTrip) return; setTitle(activeTrip.title); setCustomerId(activeTrip.customerId); setStartTime(activeTrip.startAt.toLocaleTimeString("en-GB",{timeZone:"Asia/Jerusalem",hour:"2-digit",minute:"2-digit",hour12:false})); setEndTime(activeTrip.endAt.toLocaleTimeString("en-GB",{timeZone:"Asia/Jerusalem",hour:"2-digit",minute:"2-digit",hour12:false})); setOrigin(activeTrip.origin??""); setDestination(activeTrip.destination??""); setPrice(String(activeTrip.customerPriceAgorot/100)); setCost(String(activeTrip.driverCostAgorot/100)); setNotes(activeTrip.notes??""); setVehicleId(activeTrip.vehicleId??""); setDriverId(activeTrip.driverId??""); setEditingVatRateBasisPoints(activeTrip.vatRateBasisPoints); setAssignmentConflicts([]); setConflictConfirmationRequired(false); setConflictNotice(''); setSelectedDate(activeTrip.startAt); setEditingTripId(activeTrip.id); setActiveTrip(null); setFormOpen(true); };
  const resetTripForm = () => { setTitle(''); setCustomerId(''); setStartTime('09:00'); setEndTime('10:00'); setVehicleId(''); setDriverId(''); setAssignmentConflicts([]); setConflictConfirmationRequired(false); setConflictNotice(''); setOrigin(''); setDestination(''); setPrice(''); setCost(''); setNotes(''); setEditingVatRateBasisPoints(undefined); };
  const saveTrip = async (confirmConflicts = false) => {
    const customer = customers.find((item) => item.id === customerId);
    if (!customer || (!customer.isActive && !editingTripId) || !title.trim()) { setError('יש לבחור לקוח פעיל ולמלא כותרת לנסיעה'); return; }
    const startAt = parseJerusalemDateTime(selectedKey, startTime);
    const endAt = parseJerusalemDateTime(selectedKey, endTime);
    if (!startAt || !endAt || endAt <= startAt || Number(price)<0 || Number(cost)<0) { setError('יש לבדוק את השעות ואת הסכומים'); return; }
    const vehicle = vehicles.find((item) => item.id === vehicleId);
    const driver = drivers.find((item) => item.id === driverId);
    if (vehicleId && !vehicle) { setError('הרכב שנבחר אינו זמין'); return; }
    if (driverId && !driver) { setError('הנהג שנבחר אינו זמין'); return; }
    if (driver && driver.status !== 'ACTIVE') { setError('לא ניתן לשבץ נהג שאינו פעיל'); return; }
    if (vehicle && (vehicle.status === 'MAINTENANCE' || vehicle.status === 'OUT_OF_SERVICE')) {
      setError('לא ניתן לשבץ רכב שאינו זמין');
      return;
    }
    if (vehicle && (vehicle.status === 'IN_USE' || vehicle.currentDriverId) && vehicle.currentDriverId !== driverId) {
      setError('הרכב מוחזק כעת בידי נהג אחר');
      return;
    }
    if (driver?.currentAssignmentId && vehicleId && vehicle?.currentDriverId !== driver.id) {
      setError('הנהג מחזיק ברכב אחר; יש לבחור את הרכב המשויך אליו');
      return;
    }
    const tripData: NewTrip = {
      title: title.trim(), customerId, customerName: customer.name, startAt, endAt,
      vehicleId: vehicleId || undefined, driverId: driverId || undefined,
      origin: origin.trim() || undefined, destination: destination.trim() || undefined,
      customerPriceAgorot: moneyToAgorot(price), driverCostAgorot: moneyToAgorot(cost),
      ...(businessSettings.defaultVatRateBasisPoints !== undefined || editingVatRateBasisPoints !== undefined
        ? { vatRateBasisPoints: businessSettings.defaultVatRateBasisPoints ?? editingVatRateBasisPoints }
        : {}),
      notes: notes.trim() || undefined,
    };
    const conflicts = findTripAssignmentConflicts(trips, tripData, editingTripId ?? undefined);
    setAssignmentConflicts(conflicts);
    if (conflicts.length > 0 && !confirmConflicts) {
      setConflictConfirmationRequired(true);
      setConflictNotice('');
      setError('');
      return;
    }
    setSaving(true); setError('');
    try {
      const options = { knownTrips: trips, allowConflicts: confirmConflicts };
      if (editingTripId) { await editTrip(editingTripId, tripData, options); setEditingTripId(null); }
      else await createTrip(tripData, options);
      setFormOpen(false); resetTripForm(); setNotice('הנסיעה נשמרה ביומן');
    } catch(e) {
      if (e instanceof TripConflictError) {
        setAssignmentConflicts(findTripAssignmentConflicts(trips, tripData, editingTripId ?? undefined));
        setConflictConfirmationRequired(true);
        setConflictNotice('נמצאה חפיפה שנשמרה במקביל. יש לבדוק ולאשר את השיבוץ.');
      } else {
        setError(e instanceof Error?e.message:'שמירת הנסיעה נכשלה');
      }
    }
    finally {setSaving(false);}
  };
  const saveCustomer = async () => { if(!newCustomer.trim()) return; setSaving(true); setError(''); try {const ref=await createCustomer({name:newCustomer.trim(),phone:phone.trim()}); setCustomerId(ref.id); setNewCustomer('');setPhone('');setCustomerOpen(false);setNotice('הלקוח נוסף');}catch(e){setError(e instanceof Error?e.message:'שמירת הלקוח נכשלה');}finally{setSaving(false);} };
  if (!firebaseConfigured) return <YStack flex={1} alignItems="center" justifyContent="center" padding="$5" backgroundColor="$gray1"><Card elevate padding="$5" maxWidth={520} gap="$3"><H1>הגדרת המערכת</H1><Paragraph>יש להגדיר את פרטי Firebase בקובץ ‎.env‎.</Paragraph></Card></YStack>;
  if (loading) return <YStack flex={1} alignItems="center" justifyContent="center"><Paragraph>טוען…</Paragraph></YStack>;
  if (!user) return <YStack flex={1} alignItems="center" justifyContent="center" padding="$4" backgroundColor="$gray1"><Card elevate padding="$5" gap="$4" maxWidth={420} width="100%"><H1 textAlign="center">ניהול הסעות</H1><Paragraph textAlign="center">יומן תפעולי לניהול הנסיעות והצי</Paragraph><Button theme="blue" onPress={async()=>{try{setError('');await signInWithGoogle();}catch(e){setError(e instanceof Error?e.message:'ההתחברות נכשלה');}}}>התחברות באמצעות Google</Button>{error?<Paragraph color="$red10">{error}</Paragraph>:null}</Card></YStack>;
  return <YStack flex={1} backgroundColor="$gray1"><PageHeader title="יומן תפעולי" actions={<XStack alignItems="center" gap="$3" direction="ltr">{user.photoURL ? <Image accessibilityLabel="תמונת הפרופיל" source={{ uri: user.photoURL }} style={{ width: 32, height: 32, borderRadius: 16 }} /> : <FontAwesome name="user-circle" size={32} color="#748398" />}<Paragraph>{user.displayName??user.email}</Paragraph></XStack>} /><ScrollView contentContainerStyle={{padding:20,alignItems:'center'}}><YStack width="100%" maxWidth={920} gap="$4"><OperationsCalendar
  view={calendarView}
  selectedDateKey={selectedKey}
  visibleDates={visibleDates}
  tripsByDay={tripDays}
  markers={israelMarkers}
  statusFilter={statusFilter}
  customerFilter={customerFilter}
  driverFilter={driverFilter}
  vehicleFilter={vehicleFilter}
  loading={loadingTrips}
  error={error}
  notice={notice}
  onViewChange={changeCalendarView}
  onShift={shiftCalendar}
  onToday={goToToday}
  onSelectDate={(key) => setSelectedDate(dateFromKey(key))}
  onSelectTrip={setActiveTrip}
  onStatusFilterChange={setStatusFilter}
  onCustomerFilterChange={setCustomerFilter}
  onDriverFilterChange={setDriverFilter}
  onVehicleFilterChange={setVehicleFilter}
/>{calendarView === 'month' ? (<Card elevate padding="$4" gap="$3" backgroundColor={getCalendarMarkerBackground(selectedMarker)??'$gray3'}><XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$2"><H2>{selectedDate.toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem',weekday:'long',day:'numeric',month:'long'})}</H2><Button theme="blue" onPress={()=>{setEditingTripId(null); resetTripForm(); setError('');setFormOpen(!formOpen);}}>+ נסיעה חדשה</Button></XStack>{selectedMarker?.holidayNames.length?<Paragraph color="$gray12">{selectedMarker.holidayNames.join(' \u00b7 ')}</Paragraph>:selectedMarker?.isShabbat?<Paragraph color="$gray12">{'\u05e9\u05d1\u05ea'}</Paragraph>:null}{notice?<Paragraph color="$blue9">{notice}</Paragraph>:null}{error?<Paragraph color="$red10">{error}</Paragraph>:null}{monthTrips.length===0?<Paragraph color="$gray10">אין נסיעות מתוכננות ליום זה</Paragraph>:visibleTrips.length===0?<Paragraph color="$gray10">אין נסיעות בסטטוס הזה</Paragraph>:visibleTrips.map(t=><XStack key={t.id} justifyContent="space-between" alignItems="center" padding="$3" borderBottomWidth={1} borderColor="$gray4" onPress={()=>setActiveTrip(t)}><YStack><Paragraph fontWeight="700">{t.title}</Paragraph><Paragraph color="$gray10">{t.customerName} · {({planned:"מתוכננת",confirmed:"מאושרת",in_progress:"בביצוע",completed:"הושלמה",cancelled:"בוטלה"} as Record<string,string>)[t.status]??"מתוכננת"}{t.origin||t.destination?` · ${t.origin??''}${t.destination?` ← ${t.destination}`:''}`:''}</Paragraph></YStack><Paragraph>{t.startAt.toLocaleTimeString('he-IL',{timeZone:'Asia/Jerusalem',hour:'2-digit',minute:'2-digit'})}–{t.endAt.toLocaleTimeString('he-IL',{timeZone:'Asia/Jerusalem',hour:'2-digit',minute:'2-digit'})}</Paragraph></XStack>)}</Card>) : null}{formOpen?<Modal visible transparent animationType="fade" onRequestClose={()=>setFormOpen(false)}><YStack flex={1} backgroundColor="rgba(15,23,42,0.48)" alignItems="center" justifyContent="center" padding="$3"><ScrollView style={{width:"100%",maxWidth:600,maxHeight:"92%"}} contentContainerStyle={{flexGrow:1,justifyContent:"center"}} keyboardShouldPersistTaps="handled"><Card elevate padding="$4" gap="$3" width="100%"><XStack justifyContent="space-between" alignItems="center"><H2>נסיעה חדשה</H2><Button chromeless onPress={()=>setFormOpen(false)}>סגירה</Button></XStack><Paragraph>כותרת</Paragraph><RtlInput value={title} onChangeText={setTitle} placeholder="למשל: הסעה לשדה התעופה"/><Paragraph>לקוח</Paragraph>{activeCustomers.length?activeCustomers.map(c=><Button key={c.id} size="$3" theme={customerId===c.id?'blue':'alt1'} onPress={()=>setCustomerId(c.id)}>{customerId===c.id?'✓ ':''}{c.name}</Button>):<Paragraph>עדיין אין לקוחות במערכת</Paragraph>}<Button chromeless onPress={()=>setCustomerOpen(!customerOpen)}>{customerOpen?'סגירה':'＋ הוספת לקוח'}</Button>{customerOpen?<YStack gap="$2"><RtlInput value={newCustomer} onChangeText={setNewCustomer} placeholder="שם הלקוח"/><RtlInput value={phone} onChangeText={setPhone} placeholder="טלפון" keyboardType="phone-pad"/><Button onPress={saveCustomer} disabled={saving}>שמירת לקוח</Button></YStack>:null}<Paragraph>רכב (לא חובה)</Paragraph><XStack flexWrap="wrap" gap="$2">{vehicles.map((vehicle)=><Button key={vehicle.id} size="$2" disabled={vehicle.status==="MAINTENANCE"||vehicle.status==="OUT_OF_SERVICE"} theme={vehicleId===vehicle.id?"blue":"alt1"} onPress={()=>setVehicleId(vehicle.id)}>{vehicle.name} · {vehicle.registrationNumber}{vehicle.status==="IN_USE"?` · אצל ${drivers.find((driver)=>driver.id===vehicle.currentDriverId)?.fullName??"נהג אחר"}`:""}</Button>)}</XStack><Button chromeless onPress={()=>setVehicleId("")}>ללא רכב</Button><Paragraph>נהג (לא חובה)</Paragraph><XStack flexWrap="wrap" gap="$2">{drivers.filter((driver)=>driver.status==="ACTIVE").map((driver)=><Button key={driver.id} size="$2" theme={driverId===driver.id?"blue":"alt1"} onPress={()=>setDriverId(driver.id)}>{driver.fullName}{driver.currentAssignmentId?" · מחזיק ברכב":""}</Button>)}</XStack><Button chromeless onPress={()=>setDriverId("")}>ללא נהג</Button><XStack gap="$2"><YStack flex={1}><Paragraph>משעה</Paragraph><RtlInput value={startTime} onChangeText={setStartTime} placeholder="09:00"/></YStack><YStack flex={1}><Paragraph>עד שעה</Paragraph><RtlInput value={endTime} onChangeText={setEndTime} placeholder="10:00"/></YStack></XStack><RtlInput value={origin} onChangeText={setOrigin} placeholder="מוצא"/><RtlInput value={destination} onChangeText={setDestination} placeholder="יעד"/><XStack gap="$2"><YStack flex={1}><Paragraph>מחיר לפני מע״מ (₪)</Paragraph><RtlInput value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0"/></YStack><YStack flex={1}><Paragraph>עלות נהג לפני מע״מ (₪)</Paragraph><RtlInput value={cost} onChangeText={setCost} keyboardType="decimal-pad" placeholder="0"/></YStack></XStack><RtlInput value={notes} onChangeText={setNotes} placeholder="הערות"/>{conflictConfirmationRequired?<YStack padding="$3" gap="$2" backgroundColor="#fff4d6"><Paragraph fontWeight="700">נמצאה חפיפה בשיבוץ</Paragraph>{conflictNotice?<Paragraph>{conflictNotice}</Paragraph>:null}{assignmentConflicts.map(({trip,vehicleConflict,driverConflict})=><Paragraph key={trip.id}>{trip.title}: {vehicleConflict?"הרכב משובץ":""}{vehicleConflict&&driverConflict?" וגם ":""}{driverConflict?"הנהג משובץ":""}</Paragraph>)}<XStack gap="$2"><Button onPress={()=>{setConflictConfirmationRequired(false);setConflictNotice('');setAssignmentConflicts([]);}}>חזרה לעריכה</Button><Button theme="blue" onPress={()=>saveTrip(true)} disabled={saving}>שמירה למרות האזהרה</Button></XStack></YStack>:null}<XStack gap="$2"><Button theme="blue" onPress={()=>saveTrip(false)} disabled={saving}>{saving?'שומר…':'שמירת נסיעה'}</Button><Button onPress={()=>setFormOpen(false)}>ביטול</Button></XStack></Card></ScrollView></YStack></Modal>:null}{activeTrip?<Modal visible transparent animationType="fade" onRequestClose={()=>setActiveTrip(null)}><YStack flex={1} backgroundColor="rgba(15,23,42,0.48)" alignItems="center" justifyContent="center" padding="$3"><Card elevate padding="$4" gap="$3" width="100%" maxWidth={520}><XStack justifyContent="space-between" alignItems="center"><H2>פרטי נסיעה</H2><Button chromeless onPress={()=>setActiveTrip(null)}>סגירה</Button></XStack><H2>{activeTrip.title}</H2><Paragraph>{activeTrip.customerName}</Paragraph>{activeTrip.vehicleId?<Paragraph>רכב: {vehicles.find((vehicle)=>vehicle.id===activeTrip.vehicleId)?.name??"לא ידוע"}</Paragraph>:null}{activeTrip.driverId?<Paragraph>נהג: {drivers.find((driver)=>driver.id===activeTrip.driverId)?.fullName??"לא ידוע"}</Paragraph>:null}<Paragraph>{activeTrip.startAt.toLocaleDateString("he-IL",{timeZone:"Asia/Jerusalem"})} · {activeTrip.startAt.toLocaleTimeString("he-IL",{timeZone:"Asia/Jerusalem",hour:"2-digit",minute:"2-digit"})}–{activeTrip.endAt.toLocaleTimeString("he-IL",{timeZone:"Asia/Jerusalem",hour:"2-digit",minute:"2-digit"})}</Paragraph>{activeTrip.origin||activeTrip.destination?<Paragraph>{activeTrip.origin??"לא צוין מוצא"} ← {activeTrip.destination??"לא צוין יעד"}</Paragraph>:null}<Paragraph>מחיר: ₪{(activeTrip.customerPriceAgorot/100).toFixed(2)} · עלות: ₪{(activeTrip.driverCostAgorot/100).toFixed(2)}</Paragraph>{activeTrip.notes?<Paragraph>{activeTrip.notes}</Paragraph>:null}<Paragraph>סטטוס: {({planned:"מתוכננת",confirmed:"מאושרת",in_progress:"בביצוע",completed:"הושלמה",cancelled:"בוטלה"} as Record<string,string>)[activeTrip.status]??"מתוכננת"}</Paragraph>{activeTrip.status!=="completed"&&activeTrip.status!=="cancelled"?<Button onPress={openEditTrip}>עריכת נסיעה</Button>:null}<XStack flexWrap="wrap" gap="$2">{activeTrip.status==="planned"?<Button onPress={()=>changeTripStatus("confirmed")} disabled={saving}>אישור נסיעה</Button>:null}{activeTrip.status==="confirmed"?<Button onPress={()=>changeTripStatus("in_progress")} disabled={saving}>התחלת ביצוע</Button>:null}{activeTrip.status==="in_progress"?<Button theme="blue" onPress={()=>changeTripStatus("completed")} disabled={saving}>סיום נסיעה</Button>:null}{activeTrip.status!=="completed"&&activeTrip.status!=="cancelled"?<Button onPress={()=>changeTripStatus("cancelled")} disabled={saving}>ביטול נסיעה</Button>:null}</XStack></Card></YStack></Modal>:null}</YStack></ScrollView></YStack>;
}



