import { useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Input } from '../src/ui/Input';
import { Card, Paragraph, XStack, YStack } from 'tamagui';
import { Button } from '../src/ui/Button';
import { H2 } from '../src/ui/Headings';
import { useSession } from '../src/features/auth/useSession';
import { listenTrips } from '../src/features/calendar/repository';
import type { Trip, TripStatus } from '../src/features/calendar/trip';
import { listenCustomers } from '../src/features/customers/repository';
import type { Customer } from '../src/features/customers/repository';
import { listenDrivers, listenVehicles } from '../src/features/fleet/repository';
import type { Driver, Vehicle } from '../src/features/fleet/repository';
import { listenBusinessSettings } from '../src/features/settings/repository';
import type { BusinessSettings } from '../src/features/settings/repository';
import { exportCsv, exportPdf, exportXlsx } from '../src/features/reports/export';
import { buildReport, reportTypeLabels } from '../src/features/reports/reportData';
import type { ReportColumn, ReportType } from '../src/features/reports/reportData';
import { firebaseConfigured } from '../src/lib/firebase';
import { PageHeader } from '../src/ui/PageHeader';
import { parseJerusalemDateTime } from '../src/lib/dateTime';
import { DateRangePicker } from '../src/ui/DateRangePicker';
import { DataTable } from '../src/ui/DataTable';
import {
  DRIVE_FILE_SCOPE,
  requestGoogleAccessToken,
} from '../src/features/integrations/googleAuthorization';
import { getDriveImageDataUrl } from '../src/features/integrations/googleDrive';
import { formatIlsAgorot as ils } from '../src/features/finance/money';
import ReportPdfPreview from '../src/features/reports/ReportPdfPreview.web';
import { useTranslation } from 'react-i18next';

type ExecutionFilter = 'all' | 'manual' | 'recurring';
type StatusFilter = TripStatus | 'all';
const todayIsrael = () => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const value = (type: 'year' | 'month' | 'day') =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
};
const addDays = (date: string, days: number) => {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const defaultStart = () => `${todayIsrael().slice(0, 7)}-01`;
const formatReportCell = (value: unknown, column: ReportColumn) =>
  column.moneyAgorot && typeof value === 'number' ? ils(value) : String(value ?? '');

export default function ReportsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, loading } = useSession();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [settings, setSettings] = useState<BusinessSettings>({
    name: '',
    defaultCalendarView: 'month',
    calendarSyncEnabled: false,
  });
  const [trips, setTrips] = useState<Trip[]>([]);
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(todayIsrael);
  const [appliedRange, setAppliedRange] = useState<{ start: string; end: string }>(() => ({
    start: defaultStart(),
    end: todayIsrael(),
  }));
  const [customerFilter, setCustomerFilter] = useState('');
  const [driverFilter, setDriverFilter] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [executionFilter, setExecutionFilter] = useState<ExecutionFilter>('all');
  const [reportType, setReportType] = useState<ReportType>('trips');
  const [loadingData, setLoadingData] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [pdfPreview, setPdfPreview] = useState<null | { title: string; logoDataUrl?: string }>(
    null,
  );
  const [error, setError] = useState('');
  const { width } = useWindowDimensions();

  const range = useMemo(() => {
    const start = parseJerusalemDateTime(appliedRange.start, '00:00');
    const end = parseJerusalemDateTime(addDays(appliedRange.end, 1), '00:00');
    return start && end ? { start, end } : null;
  }, [appliedRange]);

  useEffect(() => {
    if (!user) return;
    const stopCustomers = listenCustomers(setCustomers, (cause) => setError(cause.message));
    const stopDrivers = listenDrivers(setDrivers, (cause) => setError(cause.message));
    const stopVehicles = listenVehicles(setVehicles, (cause) => setError(cause.message));
    const stopSettings = listenBusinessSettings(setSettings, (cause) => setError(cause.message));
    return () => {
      stopCustomers();
      stopDrivers();
      stopVehicles();
      stopSettings();
    };
  }, [user]);

  useEffect(() => {
    if (!user || !range) {
      setTrips([]);
      setLoadingData(false);
      return;
    }
    setLoadingData(true);
    setError('');
    return listenTrips(
      range.start,
      range.end,
      (items) => {
        setTrips(items);
        setLoadingData(false);
      },
      (cause) => {
        setError(cause.message);
        setLoadingData(false);
      },
    );
  }, [range, user]);

  useEffect(() => {
    if (!loading && !user) router.replace('/');
  }, [loading, router, user]);

  const filteredTrips = useMemo(
    () =>
      trips.filter((trip) => {
        const includes = (value: string, query: string) =>
          !query.trim() ||
          value.toLocaleLowerCase('he-IL').includes(query.trim().toLocaleLowerCase('he-IL'));
        const driverName = drivers.find((item) => item.id === trip.driverId)?.fullName ?? '';
        const vehicle = vehicles.find((item) => item.id === trip.vehicleId);
        const vehicleName = vehicle ? `${vehicle.name} ${vehicle.registrationNumber}` : '';
        const customerName =
          customers.find((item) => item.id === trip.customerId)?.name ?? trip.customerName ?? '';
        const executionMatches =
          executionFilter === 'all' ||
          (executionFilter === 'recurring' ? Boolean(trip.seriesId) : !trip.seriesId);
        return (
          includes(customerName, customerFilter) &&
          includes(driverName, driverFilter) &&
          includes(vehicleName, vehicleFilter) &&
          (statusFilter === 'all' || trip.status === statusFilter) &&
          executionMatches
        );
      }),
    [
      trips,
      drivers,
      vehicles,
      customers,
      customerFilter,
      driverFilter,
      vehicleFilter,
      statusFilter,
      executionFilter,
    ],
  );
  const report = useMemo(
    () => buildReport(reportType, filteredTrips, drivers, vehicles, customers),
    [customers, drivers, filteredTrips, reportType, vehicles],
  );
  const periodLabel = `${appliedRange.start} – ${appliedRange.end}`;
  const tableColumns = useMemo(
    () =>
      report.columns.map((column) => ({ ...column, label: column.label.replace(' (אגורות)', '') })),
    [report.columns],
  );
  const applyFilters = () => {
    const start = parseJerusalemDateTime(startDate, '00:00');
    const end = parseJerusalemDateTime(endDate, '00:00');
    if (!start || !end || end < start) {
      setError(t('reportUi.invalidRange'));
      return;
    }
    setError('');
    setAppliedRange({ start: startDate, end: endDate });
  };

  const runExport = async (format: 'csv' | 'xlsx' | 'pdf') => {
    setExporting(true);
    setError('');
    try {
      const title = reportTypeLabels[reportType];
      if (format === 'csv') await exportCsv(title, report.columns, report.rows);
      else if (format === 'xlsx')
        await exportXlsx(title, settings.name, periodLabel, report.columns, report.rows);
      else {
        const logoDataUrl = settings.logoDriveFileId
          ? await getDriveImageDataUrl(
              await requestGoogleAccessToken(DRIVE_FILE_SCOPE),
              settings.logoDriveFileId,
            )
          : undefined;
        if (Platform.OS === 'web') {
          setPdfPreview({ title, logoDataUrl });
        } else {
          await exportPdf(
            title,
            settings.name,
            periodLabel,
            report.columns,
            report.rows,
            logoDataUrl,
          );
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('reportUi.exportFailed'));
    } finally {
      setExporting(false);
    }
  };

  if (pdfPreview)
    return (
      <ReportPdfPreview
        title={pdfPreview.title}
        businessName={settings.name}
        periodLabel={periodLabel}
        columns={report.columns}
        rows={report.rows}
        logoDataUrl={pdfPreview.logoDataUrl}
        onClose={() => setPdfPreview(null)}
      />
    );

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
      <PageHeader title="דוחות" description="דוחות תפעוליים וכספיים לייצוא" />
      <ScrollView contentContainerStyle={{ padding: width < 720 ? 12 : 24, alignItems: 'center' }}>
        <YStack width="100%" maxWidth={1600} gap="$4" direction="rtl">
          <Card elevate padding="$4" gap="$3" direction="rtl">
            <H2>{t('reportUi.filter')}</H2>
            <XStack
              flexWrap="wrap"
              alignItems="flex-end"
              justifyContent="flex-start"
              width="100%"
              gap="$2"
              direction="rtl"
              alignSelf="stretch"
            >
              <DateRangePicker
                startDate={startDate}
                endDate={endDate}
                onChange={(start, end) => {
                  setStartDate(start);
                  setEndDate(end);
                }}
              />
              <Button theme="blue" onPress={applyFilters}>
                {t('reportUi.show')}
              </Button>
            </XStack>
            <XStack flexWrap="wrap" gap="$2" direction="rtl">
              <Input
                flex={1}
                minWidth={170}
                value={customerFilter}
                onChangeText={setCustomerFilter}
                placeholder={t('reportUi.customer')}
              />
              <Input
                flex={1}
                minWidth={170}
                value={driverFilter}
                onChangeText={setDriverFilter}
                placeholder={t('reportUi.driver')}
              />
              <Input
                flex={1}
                minWidth={170}
                value={vehicleFilter}
                onChangeText={setVehicleFilter}
                placeholder={t('reportUi.vehicle')}
              />
            </XStack>
            <XStack flexWrap="wrap" justifyContent="flex-start" gap="$2" direction="rtl">
              {(
                [
                  'all',
                  'planned',
                  'confirmed',
                  'in_progress',
                  'completed',
                  'cancelled',
                ] as StatusFilter[]
              ).map((value) => (
                <Button
                  key={value}
                  size="$2"
                  theme={statusFilter === value ? 'blue' : 'alt1'}
                  onPress={() => setStatusFilter(value)}
                >
                  {value === 'all'
                    ? t('reportUi.allStatuses')
                    : t(
                        `common.status${value === 'in_progress' ? 'InProgress' : value.charAt(0).toUpperCase() + value.slice(1)}`,
                      )}
                </Button>
              ))}
            </XStack>
            <XStack flexWrap="wrap" justifyContent="flex-start" gap="$2" direction="rtl">
              {(['all', 'manual', 'recurring'] as ExecutionFilter[]).map((value) => (
                <Button
                  key={value}
                  size="$2"
                  theme={executionFilter === value ? 'blue' : 'alt1'}
                  onPress={() => setExecutionFilter(value)}
                >
                  {value === 'all'
                    ? t('reportUi.allExecution')
                    : value === 'manual'
                      ? t('reportUi.manual')
                      : t('reportUi.recurring')}
                </Button>
              ))}
            </XStack>
          </Card>

          <Card elevate padding="$4" gap="$3" direction="rtl">
            <H2>{t('reportUi.type')}</H2>
            <XStack flexWrap="wrap" justifyContent="flex-start" gap="$2" direction="rtl">
              {(Object.keys(reportTypeLabels) as ReportType[]).map((value) => (
                <Button
                  key={value}
                  size="$2"
                  theme={reportType === value ? 'blue' : 'alt1'}
                  onPress={() => setReportType(value)}
                >
                  {t(`reportUi.types.${value}`)}
                </Button>
              ))}
            </XStack>
            <XStack flexWrap="wrap" justifyContent="flex-start" gap="$2" direction="rtl">
              <Button
                size="$2"
                onPress={() => runExport('csv')}
                disabled={exporting || loadingData}
              >
                CSV
              </Button>
              <Button
                size="$2"
                onPress={() => runExport('xlsx')}
                disabled={exporting || loadingData}
              >
                Excel
              </Button>
              <Button
                size="$2"
                onPress={() => runExport('pdf')}
                disabled={exporting || loadingData}
              >
                PDF
              </Button>
            </XStack>
            {error ? (
              <Paragraph color="$red10" textAlign="right">
                {error}
              </Paragraph>
            ) : null}
            {loadingData ? (
              <Paragraph textAlign="right">{t('reportUi.loadingData')}</Paragraph>
            ) : null}
            <Paragraph color="$gray10" textAlign="right">
              {t('reportUi.rows', { count: report.rows.length, period: periodLabel })}
            </Paragraph>
            {report.rows.length === 0 ? (
              <Paragraph color="$gray10" textAlign="right">
                {t('reportUi.noData')}
              </Paragraph>
            ) : (
              <DataTable
                columns={tableColumns}
                rows={report.rows}
                formatCell={formatReportCell}
                getRowKey={(row, index) =>
                  `${String(row.date ?? row.vehicle ?? row.driver ?? row.title ?? 'row')}-${index}`
                }
              />
            )}
          </Card>
        </YStack>
      </ScrollView>
    </YStack>
  );
}
