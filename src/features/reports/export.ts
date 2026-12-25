import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as XLSX from 'xlsx';
import type { ReportColumn, ReportRow } from './reportData';
import { formatIlsAgorot } from '../finance/money';

const escapeCsv = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
const escapeHtml = (value: string | number) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');
const safeName = (value: string) => value.replace(/[^\w\u0590-\u05FF-]+/g, '-').replace(/^-|-$/g, '') || 'report';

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

const shareNativeFile = async (name: string, content: string, encoding: FileSystem.EncodingType) => {
  if (!FileSystem.documentDirectory) throw new Error('לא ניתן ליצור קובץ במכשיר זה');
  const uri = `${FileSystem.documentDirectory}${name}`;
  await FileSystem.writeAsStringAsync(uri, content, { encoding });
  if (!await Sharing.isAvailableAsync()) throw new Error('שיתוף קבצים אינו זמין במכשיר זה');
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
    [businessName || 'דוח עסקי'],
    [title],
    [periodLabel],
    columns.map((column) => column.label),
    ...rows.map((row) => columns.map((column) => row[column.key] ?? '')),
  ]);
  sheet['!cols'] = columns.map((column) => ({ wch: Math.max(14, Math.min(34, column.label.length + 4)) }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'דוח');
  const fileName = `${safeName(title)}.xlsx`;
  if (Platform.OS === 'web') {
    const output = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    downloadWeb(output, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', fileName);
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
  const header = columns.map((column) => `<th>${escapeHtml(column.label.replace(' (אגורות)', ''))}</th>`).join('');
  const body = rows.map((row) => `<tr>${columns.map((column) => {
    const value = row[column.key] ?? '';
    const displayValue = column.moneyAgorot && typeof value === 'number' ? formatIlsAgorot(value) : value;
    return `<td>${escapeHtml(displayValue)}</td>`;
  }).join('')}</tr>`).join('');
  const logo = logoDataUrl ? `<img class="logo" src="${escapeHtml(logoDataUrl)}" alt="business logo">` : '';
  const html = `<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><style>
    body{font-family:Heebo,sans-serif;color:#495057;background:#F8F9FA;padding:24px}h1{font-size:22px;color:#343A40;margin:0 110px 4px 0}.logo{position:absolute;top:24px;right:24px;width:96px;height:72px;object-fit:contain;object-position:right center}
    p{color:#6C757D;margin:4px 0 18px}table{width:100%;border-collapse:collapse;font-size:11px}
    table{background:#DEE2E6}th,td{border:1px solid #CED4DA;padding:7px;text-align:right}th{background:#E9ECEF}
    tr:nth-child(even){background:#F8F9FA}
  </style><body>${logo}<h1>${escapeHtml(businessName || title)}</h1><p>${escapeHtml(title)} · ${escapeHtml(periodLabel)}</p>
    <table><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table></body></html>`;
  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return;
  }
  const file = await Print.printToFileAsync({ html });
  if (!await Sharing.isAvailableAsync()) throw new Error('שיתוף קבצים אינו זמין במכשיר זה');
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: '.pdf' });
};
