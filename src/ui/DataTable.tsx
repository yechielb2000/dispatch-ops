import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView } from 'react-native';
import { Paragraph, XStack, YStack } from 'tamagui';
import { Button } from './Button';
import { DATA_TABLE_PAGE_SIZE, paginateRows } from './dataTablePagination';

export interface DataTableColumn<Row> {
  key: keyof Row & string;
  label: string;
}

export interface DataTableProps<Row, Column extends DataTableColumn<Row> = DataTableColumn<Row>> {
  columns: readonly Column[];
  rows: readonly Row[];
  formatCell?: (value: unknown, column: Column) => string;
  getRowKey?: (row: Row, index: number) => string;
  sortKey?: string;
  sortDirection?: 'asc' | 'desc';
  onSort?: (key: string) => void;
}

export function DataTable<Row, Column extends DataTableColumn<Row>>({
  columns,
  rows,
  formatCell = (value) => String(value ?? ''),
  getRowKey = (_row, index) => String(index),
  sortKey,
  sortDirection = 'asc',
  onSort,
}: DataTableProps<Row, Column>) {
  const [pageIndex, setPageIndex] = useState(0);
  const pageCount = Math.ceil(rows.length / DATA_TABLE_PAGE_SIZE);
  const currentPage = Math.min(pageIndex, Math.max(0, pageCount - 1));
  const pageRows = useMemo(() => paginateRows(rows, currentPage), [currentPage, rows]);
  const columnWidths = useMemo(
    () => columns.map((column) => {
      const longestValue = rows.reduce(
        (longest, row) => Math.max(longest, formatCell(row[column.key], column).length),
        column.label.length,
      );
      return Math.max(88, Math.min(220, longestValue * 8 + 24));
    }),
    [columns, formatCell, rows],
  );
  const tableWidth = columnWidths.reduce((total, width) => total + width, 0);

  useEffect(() => {
    setPageIndex(0);
  }, [rows]);

  return (
    <YStack width="100%" gap="$2">
      <ScrollView horizontal style={{ width: '100%' }} showsHorizontalScrollIndicator>
        <YStack width={tableWidth} borderWidth={1} borderColor="$gray4" borderRadius="$3" overflow="hidden" direction="rtl">
          <XStack backgroundColor="$gray3" borderBottomWidth={1} borderColor="$gray4" direction="rtl">
            {columns.map((column, columnIndex) => (
              <Pressable
                key={column.key}
                accessibilityRole={onSort ? 'button' : undefined}
                accessibilityLabel={onSort ? `מיון לפי ${column.label}` : column.label}
                disabled={!onSort}
                onPress={() => onSort?.(column.key)}
                style={{ width: columnWidths[columnIndex], minHeight: 48, justifyContent: 'center', paddingHorizontal: 10, borderLeftWidth: 1, borderLeftColor: '#E5E7EB' }}
              >
                <Paragraph fontWeight="700" textAlign="right">
                  {column.label}{sortKey === column.key ? (sortDirection === 'asc' ? ' ▲' : ' ▼') : ''}
                </Paragraph>
              </Pressable>
            ))}
          </XStack>
          {pageRows.map((row, pageRowIndex) => {
            const rowIndex = currentPage * DATA_TABLE_PAGE_SIZE + pageRowIndex;
            return (
              <XStack
                key={getRowKey(row, rowIndex)}
                backgroundColor={rowIndex % 2 === 0 ? '$gray1' : '$gray2'}
                borderBottomWidth={pageRowIndex === pageRows.length - 1 ? 0 : 1}
                borderColor="$gray4"
                direction="rtl"
              >
                {columns.map((column, columnIndex) => (
                  <YStack key={column.key} width={columnWidths[columnIndex]} minHeight={48} justifyContent="center" paddingHorizontal="$2" borderLeftWidth={1} borderColor="$gray4">
                    <Paragraph selectable textAlign="right">{formatCell(row[column.key], column)}</Paragraph>
                  </YStack>
                ))}
              </XStack>
            );
          })}
        </YStack>
      </ScrollView>
      <XStack alignItems="center" justifyContent="space-between" gap="$2" flexWrap="wrap" direction="rtl">
        <Paragraph color="$gray10" textAlign="right">
          {rows.length === 0
            ? 'אין רשומות'
            : `מציג ${currentPage * DATA_TABLE_PAGE_SIZE + 1}–${Math.min((currentPage + 1) * DATA_TABLE_PAGE_SIZE, rows.length)} מתוך ${rows.length} · עמוד ${currentPage + 1} מתוך ${pageCount}`}
        </Paragraph>
        <XStack gap="$2" direction="rtl">
          <Button size="$2" disabled={rows.length === 0 || currentPage === 0} onPress={() => setPageIndex(currentPage - 1)}>הקודם</Button>
          <Button size="$2" disabled={rows.length === 0 || currentPage >= pageCount - 1} onPress={() => setPageIndex(currentPage + 1)}>הבא</Button>
        </XStack>
      </XStack>
    </YStack>
  );
}
