import { tripReceivableAgorot, tripVatAgorot } from '../finance/money';
import type { Trip } from '../calendar/trip';
import type { Driver, Vehicle } from '../fleet/repository';
import type { Customer } from '../customers/repository';

export type ReportType =
  | 'trips'
  | 'revenue'
  | 'expenses'
  | 'debts'
  | 'vehicles'
  | 'drivers'
  | 'vehicleUsage'
  | 'profitability';
export type ReportCell = string | number;
export interface ReportColumn {
  key: string;
  label: string;
  moneyAgorot?: boolean;
}
export type ReportRow = Record<string, ReportCell>;

const moneyColumns = (keys: Array<[string, string]>) =>
  keys.map(([key, label]) => ({ key, label: `${label} (אגורות)`, moneyAgorot: true }));
const dateLabel = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(date);
const paidByCustomer = (trip: Trip) =>
  typeof trip.customerPaidAgorot === 'number'
    ? trip.customerPaidAgorot
    : trip.paymentStatus === 'paid'
      ? tripReceivableAgorot(trip)
      : 0;
const paidToDriver = (trip: Trip) => trip.driverPaidAgorot ?? 0;
const dueFromCustomer = (trip: Trip) =>
  Math.max(0, tripReceivableAgorot(trip) - paidByCustomer(trip));
const dueToDriver = (trip: Trip) => Math.max(0, trip.driverCostAgorot - paidToDriver(trip));

export const reportTypeLabels: Record<ReportType, string> = {
  trips: 'דוח נסיעות',
  revenue: 'דוח הכנסות',
  expenses: 'דוח הוצאות',
  debts: 'דוח חובות',
  vehicles: 'דוח רכבים',
  drivers: 'דוח נהגים',
  vehicleUsage: 'דוח שימוש ברכבים',
  profitability: 'דוח רווחיות',
};

const tripStatusLabels: Record<Trip['status'], string> = {
  planned: 'מתוכננת',
  confirmed: 'מאושרת',
  in_progress: 'בביצוע',
  completed: 'הושלמה',
  cancelled: 'בוטלה',
};

const tripColumns: ReportColumn[] = [
  { key: 'date', label: 'תאריך' },
  { key: 'title', label: 'נסיעה' },
  { key: 'customer', label: 'לקוח' },
  { key: 'driver', label: 'נהג' },
  { key: 'vehicle', label: 'רכב' },
  { key: 'origin', label: 'מוצא' },
  { key: 'destination', label: 'יעד' },
  { key: 'status', label: 'סטטוס' },
  { key: 'source', label: 'סוג ביצוע' },
  ...moneyColumns([
    ['revenue', 'הכנסה לפני מע״מ'],
    ['vat', 'מע״מ'],
    ['total', 'הכנסה כולל מע״מ'],
    ['expense', 'הוצאה'],
    ['customerBalance', 'יתרה לגבייה'],
    ['driverBalance', 'יתרה לתשלום'],
    ['profit', 'רווח גולמי לפני מע״מ'],
  ]),
];

export const buildReport = (
  type: ReportType,
  trips: Trip[],
  drivers: Driver[],
  vehicles: Vehicle[],
  customers: Customer[] = [],
): { columns: ReportColumn[]; rows: ReportRow[] } => {
  const driverNames = new Map(drivers.map((item) => [item.id, item.fullName]));
  const vehicleNames = new Map(
    vehicles.map((item) => [item.id, `${item.name} (${item.registrationNumber})`]),
  );
  const customerNames = new Map(customers.map((item) => [item.id, item.name]));
  if (type === 'vehicles' || type === 'vehicleUsage') {
    const groups = new Map<
      string,
      { name: string; count: number; minutes: number; revenue: number; expense: number }
    >();
    for (const trip of trips) {
      if (trip.status === 'cancelled' || !trip.vehicleId) continue;
      const current = groups.get(trip.vehicleId) ?? {
        name: vehicleNames.get(trip.vehicleId) ?? 'רכב לא ידוע',
        count: 0,
        minutes: 0,
        revenue: 0,
        expense: 0,
      };
      current.count += 1;
      current.minutes += Math.max(
        0,
        Math.round((trip.endAt.getTime() - trip.startAt.getTime()) / 60_000),
      );
      current.revenue += trip.customerPriceAgorot;
      current.expense += trip.driverId ? trip.driverCostAgorot : 0;
      groups.set(trip.vehicleId, current);
    }
    const rows = [...groups.values()]
      .sort((a, b) => a.name.localeCompare(b.name, 'he'))
      .map((item) => ({
        vehicle: item.name,
        trips: item.count,
        hours: Math.round((item.minutes / 60) * 100) / 100,
        revenue: item.revenue,
        expense: item.expense,
      }));
    return {
      columns:
        type === 'vehicleUsage'
          ? [
              { key: 'vehicle', label: 'רכב' },
              { key: 'trips', label: 'מספר נסיעות' },
              { key: 'hours', label: 'שעות משובצות' },
            ]
          : [
              { key: 'vehicle', label: 'רכב' },
              { key: 'trips', label: 'מספר נסיעות' },
              ...moneyColumns([
                ['revenue', 'הכנסות לפני מע״מ'],
                ['expense', 'הוצאות'],
              ]),
            ],
      rows:
        type === 'vehicleUsage'
          ? rows.map(({ vehicle, trips: count, hours }) => ({ vehicle, trips: count, hours }))
          : rows,
    };
  }
  if (type === 'drivers') {
    const groups = new Map<
      string,
      { name: string; count: number; cost: number; paid: number; balance: number }
    >();
    for (const trip of trips) {
      if (trip.status === 'cancelled' || !trip.driverId) continue;
      const current = groups.get(trip.driverId) ?? {
        name: driverNames.get(trip.driverId) ?? 'נהג לא ידוע',
        count: 0,
        cost: 0,
        paid: 0,
        balance: 0,
      };
      current.count += 1;
      current.cost += trip.driverCostAgorot;
      current.paid += paidToDriver(trip);
      current.balance += dueToDriver(trip);
      groups.set(trip.driverId, current);
    }
    return {
      columns: [
        { key: 'driver', label: 'נהג' },
        { key: 'trips', label: 'מספר נסיעות' },
        ...moneyColumns([
          ['cost', 'עלויות'],
          ['paid', 'שולם'],
          ['balance', 'יתרה לתשלום'],
        ]),
      ],
      rows: [...groups.values()]
        .sort((a, b) => a.name.localeCompare(b.name, 'he'))
        .map((item) => ({
          driver: item.name,
          trips: item.count,
          cost: item.cost,
          paid: item.paid,
          balance: item.balance,
        })),
    };
  }

  const selected = trips.filter((trip) => {
    if (type === 'revenue') return trip.status !== 'cancelled' && trip.customerPriceAgorot > 0;
    if (type === 'expenses')
      return trip.status !== 'cancelled' && Boolean(trip.driverId) && trip.driverCostAgorot > 0;
    if (type === 'debts')
      return trip.status !== 'cancelled' && (dueFromCustomer(trip) > 0 || dueToDriver(trip) > 0);
    if (type === 'profitability') return trip.status !== 'cancelled';
    return true;
  });
  const rows: ReportRow[] = selected.map((trip) => ({
    date: dateLabel(trip.startAt),
    title: trip.title,
    customer: customerNames.get(trip.customerId) ?? trip.customerName ?? 'לקוח לא ידוע',
    driver: trip.driverId ? (driverNames.get(trip.driverId) ?? 'נהג לא ידוע') : '',
    vehicle: trip.vehicleId ? (vehicleNames.get(trip.vehicleId) ?? 'רכב לא ידוע') : '',
    origin: trip.origin ?? '',
    destination: trip.destination ?? '',
    status: tripStatusLabels[trip.status],
    source: trip.seriesId ? 'חוזרת' : 'ידנית',
    revenue: trip.customerPriceAgorot,
    vat: tripVatAgorot(trip),
    total: tripReceivableAgorot(trip),
    expense: trip.driverId ? trip.driverCostAgorot : 0,
    customerBalance: dueFromCustomer(trip),
    driverBalance: trip.driverId ? dueToDriver(trip) : 0,
    profit: trip.customerPriceAgorot - (trip.driverId ? trip.driverCostAgorot : 0),
  }));
  const columns =
    type === 'revenue'
      ? tripColumns.filter((column) =>
          ['date', 'title', 'customer', 'revenue', 'vat', 'total', 'customerBalance'].includes(
            column.key,
          ),
        )
      : type === 'expenses'
        ? tripColumns.filter((column) =>
            ['date', 'title', 'driver', 'vehicle', 'expense', 'driverBalance'].includes(column.key),
          )
        : type === 'debts'
          ? tripColumns.filter((column) =>
              ['date', 'title', 'customer', 'driver', 'customerBalance', 'driverBalance'].includes(
                column.key,
              ),
            )
          : type === 'profitability'
            ? tripColumns.filter((column) =>
                ['date', 'title', 'customer', 'driver', 'revenue', 'expense', 'profit'].includes(
                  column.key,
                ),
              )
            : tripColumns;
  return {
    columns,
    rows: rows.map((row) => Object.fromEntries(columns.map(({ key }) => [key, row[key]]))),
  };
};
