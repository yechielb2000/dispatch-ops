import { Heebo_400Regular } from '@expo-google-fonts/heebo/400Regular';
import { Heebo_700Bold } from '@expo-google-fonts/heebo/700Bold';
import { Asset } from 'expo-asset';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import autoTable from 'jspdf-autotable';
import { jsPDF } from 'jspdf';
import { Button } from '../../ui/Button';
import { formatIlsAgorot } from '../finance/money';
import { DRIVE_FILE_SCOPE, requestGoogleAccessToken } from '../integrations/googleAuthorization';
import { uploadPdfToDrive } from '../integrations/googleDrive';
import type { ReportColumn, ReportRow } from './reportData';

type Props = {
  title: string;
  businessName: string;
  periodLabel: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  logoDataUrl?: string;
  onClose: () => void;
};

function toBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function reportFileName(title: string) {
  return `${title.replace(/[\\/:*?"<>|]/g, '-').trim() || i18n.t('reportExportUi.defaultFileName')}.pdf`;
}

export default function ReportPdfPreview({
  title,
  businessName,
  periodLabel,
  columns,
  rows,
  logoDataUrl,
  onClose,
}: Props) {
  const { t } = useTranslation();
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfUrl, setPdfUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let objectUrl = '';

    async function createPdf() {
      setLoading(true);
      setError('');
      setPdfBlob(null);
      setPdfUrl('');

      try {
        const [regularResponse, boldResponse] = await Promise.all([
          fetch(Asset.fromModule(Heebo_400Regular).uri),
          fetch(Asset.fromModule(Heebo_700Bold).uri),
        ]);
        if (!regularResponse.ok || !boldResponse.ok) {
          throw new Error(i18n.t('reportExportUi.fontLoadFailed'));
        }

        const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        pdf.addFileToVFS('Heebo-Regular.ttf', toBase64(await regularResponse.arrayBuffer()));
        pdf.addFont('Heebo-Regular.ttf', 'Heebo', 'normal');
        pdf.addFileToVFS('Heebo-Bold.ttf', toBase64(await boldResponse.arrayBuffer()));
        pdf.addFont('Heebo-Bold.ttf', 'Heebo', 'bold');
        pdf.setFont('Heebo');
        pdf.setR2L(true);
        pdf.setProperties({ title });

        const displayColumns = [...columns].reverse();
        autoTable(pdf, {
          head: [
            displayColumns.map((column) =>
              column.label.replace(i18n.t('reportExportUi.agorotSuffix'), ''),
            ),
          ],
          body: rows.map((row) =>
            displayColumns.map((column) => {
              const value = row[column.key] ?? '';
              return column.moneyAgorot && typeof value === 'number'
                ? formatIlsAgorot(value)
                : String(value);
            }),
          ),
          styles: {
            font: 'Heebo',
            fontSize: 8,
            halign: 'right',
            cellPadding: 2.5,
            overflow: 'linebreak',
          },
          headStyles: {
            fillColor: [233, 236, 239],
            textColor: [52, 58, 64],
            fontStyle: 'bold',
          },
          margin: { top: 38, right: 14, bottom: 14, left: 14 },
          didDrawPage: ({ doc }) => {
            const pageWidth = doc.internal.pageSize.getWidth();
            doc.setFont('Heebo', 'normal');
            doc.setR2L(true);
            doc.setFontSize(16);
            doc.text(title, pageWidth - 14, 17, { align: 'right' });
            doc.setFontSize(9);
            const subtitle = [businessName, periodLabel].filter(Boolean).join(' · ');
            if (subtitle) doc.text(subtitle, pageWidth - 14, 24, { align: 'right' });
            if (logoDataUrl) doc.addImage(logoDataUrl, 14, 9, 28, 19);
          },
        });

        const blob = pdf.output('blob');
        objectUrl = URL.createObjectURL(blob);
        if (active) {
          setPdfBlob(blob);
          setPdfUrl(objectUrl);
        } else {
          URL.revokeObjectURL(objectUrl);
        }
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error ? cause.message : t('reportExportUi.pdfFailed'));
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void createPdf();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [businessName, columns, logoDataUrl, periodLabel, rows, title]);

  const downloadPdf = () => {
    if (!pdfUrl) return;
    const link = document.createElement('a');
    link.href = pdfUrl;
    link.download = reportFileName(title);
    link.click();
  };

  const sharePdf = async () => {
    if (!pdfBlob) return;
    setSharing(true);
    setError('');
    try {
      const accessToken = await requestGoogleAccessToken(DRIVE_FILE_SCOPE);
      const url = await uploadPdfToDrive(accessToken, pdfBlob, reportFileName(title));
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('reportExportUi.shareFailed'));
    } finally {
      setSharing(false);
    }
  };

  return (
    <View
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 10000,
        backgroundColor: '#F1F3F5',
        padding: 16,
      }}
    >
      <View
        style={{ flexDirection: 'row', justifyContent: 'flex-start', gap: 8, marginBottom: 10 }}
      >
        <Button onPress={onClose}>{t('reportExportUi.close')}</Button>
        <Button disabled={!pdfBlob} onPress={downloadPdf}>
          {loading ? t('reportExportUi.preparingPdf') : t('reportExportUi.downloadPdf')}
        </Button>
        <Button disabled={!pdfBlob || sharing} onPress={() => void sharePdf()}>
          {sharing ? t('reportExportUi.sharing') : t('reportExportUi.shareDrive')}
        </Button>
      </View>
      {error ? <Text style={{ color: '#B42318', marginBottom: 8 }}>{error}</Text> : null}
      {loading && !pdfUrl ? <Text>{t('reportExportUi.preparingReport')}</Text> : null}
      {pdfUrl ? (
        <View style={{ flex: 1, minHeight: 0 }}>
          <iframe
            title={t('reportExportUi.previewTitle', { title })}
            src={pdfUrl}
            style={{ width: '100%', height: '100%', border: 0, backgroundColor: '#fff' }}
          />
        </View>
      ) : null}
    </View>
  );
}
