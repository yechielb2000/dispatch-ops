import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as XLSX from 'xlsx';
import i18n from '../../i18n';
import type { ReportColumn, ReportRow } from './reportData';
import { formatIlsAgorot } from '../finance/money';

const escapeCsv = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
const escapeHtml = (value: string | number) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
const safeName = (value: string) =>
  value.replace(/[^\w\u0590-\u05FF-]+/g, '-').replace(/^-|-$/g, '') || 'report';

const downloadWeb = (content: BlobPart, mimeType: string, fileName: string) => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
};

const shareNativeFile = async (
  name: string,
  content: string,
  encoding: FileSystem.EncodingType,
) => {
  if (!FileSystem.documentDirectory) throw new Error(i18n.t('reportExportUi.cannotCreateFile'));
  const uri = `${FileSystem.documentDirectory}${name}`;
  await FileSystem.writeAsStringAsync(uri, content, { encoding });
  if (!(await Sharing.isAvailableAsync()))
    throw new Error(i18n.t('reportExportUi.sharingUnavailable'));
  await Sharing.shareAsync(uri);
};

export const exportCsv = async (title: string, columns: ReportColumn[], rows: ReportRow[]) => {
  const csv = `\uFEFF${[
    columns.map((column) => escapeCsv(column.label)).join(','),
    ...rows.map((row) => columns.map((column) => escapeCsv(row[column.key] ?? '')).join(',')),
  ].join('\r\n')}`;
  const fileName = `${safeName(title)}.csv`;
  if (Platform.OS === 'web') {
    downloadWeb(csv, 'text/csv;charset=utf-8', fileName);
    return;
  }
  await shareNativeFile(fileName, csv, FileSystem.EncodingType.UTF8);
};

export const exportXlsx = async (
  title: string,
  businessName: string,
  periodLabel: string,
  columns: ReportColumn[],
  rows: ReportRow[],
) => {
  const sheet = XLSX.utils.aoa_to_sheet([
    [businessName || i18n.t('reportExportUi.businessReport')],
    [title],
    [periodLabel],
    columns.map((column) => column.label),
    ...rows.map((row) => columns.map((column) => row[column.key] ?? '')),
  ]);
  sheet['!cols'] = columns.map((column) => ({
    wch: Math.max(14, Math.min(34, column.label.length + 4)),
  }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, i18n.t('reportExportUi.sheetName'));
  const fileName = `${safeName(title)}.xlsx`;
  if (Platform.OS === 'web') {
    const output = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    downloadWeb(
      output,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileName,
    );
    return;
  }
  const output = XLSX.write(workbook, { bookType: 'xlsx', type: 'base64' });
  await shareNativeFile(fileName, output, FileSystem.EncodingType.Base64);
};

export const exportPdf = async (
  title: string,
  businessName: string,
  periodLabel: string,
  columns: ReportColumn[],
  rows: ReportRow[],
  logoDataUrl?: string,
) => {
  const header = columns
    .map(
      (column) =>
        `<th>${escapeHtml(column.label.replace(i18n.t('reportExportUi.agorotSuffix'), ''))}</th>`,
    )
    .join('');
  const body = rows
    .map(
      (row) =>
        `<tr>${columns
          .map((column) => {
            const value = row[column.key] ?? '';
            const displayValue =
              column.moneyAgorot && typeof value === 'number' ? formatIlsAgorot(value) : value;
            return `<td>${escapeHtml(displayValue)}</td>`;
          })
          .join('')}</tr>`,
    )
    .join('');
  const logo = logoDataUrl
    ? `<img class="logo" src="${escapeHtml(logoDataUrl)}" alt="business logo">`
    : '';
  const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    @page{size:A4 landscape;margin:18mm 14mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#343A40;background:#fff;margin:0;direction:rtl}
    .report-header{display:flex;align-items:center;justify-content:space-between;gap:24px;margin-bottom:20px;padding-bottom:12px;border-bottom:2px solid #DEE2E6}
    .heading{flex:1;text-align:right}h1{font-size:22px;margin:0 0 6px;color:#212529}p{color:#6C757D;margin:0;font-size:12px}.logo{width:110px;height:76px;object-fit:contain;object-position:right center;flex:none;order:-1}
    table{width:100%;border-collapse:collapse;font-size:11px;table-layout:auto}th,td{border:1px solid #CED4DA;padding:7px;text-align:right;vertical-align:top;overflow-wrap:anywhere}th{background:#E9ECEF;color:#212529}tr:nth-child(even){background:#F8F9FA}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}
    @media screen{body{padding:24px;max-width:1200px;margin:auto}.report-header{margin-bottom:24px}}
  </style></head><body><header class="report-header"><div class="heading"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(businessName)}${businessName ? ' · ' : ''}${escapeHtml(periodLabel)}</p></div>${logo}</header>
    <table><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table></body></html>`;
  if (Platform.OS === 'web') {
    const printWindow = window.open('', '_blank');
    if (!printWindow) throw new Error(i18n.t('reportExportUi.printWindowFailed'));
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.addEventListener('load', () => printWindow.print(), { once: true });
    return;
  }
  const file = await Print.printToFileAsync({ html });
  if (!(await Sharing.isAvailableAsync()))
    throw new Error(i18n.t('reportExportUi.sharingUnavailable'));
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: '.pdf' });
};
