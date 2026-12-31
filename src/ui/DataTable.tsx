import { useMemo } from 'react';
import { Pressable, ScrollView } from 'react-native';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  flexRender,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table';
import { Paragraph, XStack, YStack } from 'tamagui';
import { Button } from './Button';
import { compareDataTableValues } from './dataTableSorting';
import { useTranslation } from 'react-i18next';

const DATA_TABLE_PAGE_SIZE = 20;

export interface DataTableColumn<Row> {
  key: keyof Row & string;
  label: string;
}

export interface DataTableProps<Row, Column extends DataTableColumn<Row> = DataTableColumn<Row>> {
  columns: readonly Column[];
  rows: readonly Row[];
  formatCell?: (value: unknown, column: Column) => string;
  getRowKey?: (row: Row, index: number) => string;
}

export function DataTable<Row, Column extends DataTableColumn<Row>>({
  columns,
  rows,
  formatCell = (value) => String(value ?? ''),
  getRowKey = (_row, index) => String(index),
}: DataTableProps<Row, Column>) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language !== 'en';
  const data = useMemo(() => [...rows], [rows]);
  const tableColumns = useMemo<ColumnDef<Row, unknown>[]>(
    () =>
      columns.map((column) => ({
        id: column.key,
        accessorFn: (row) => row[column.key],
        header: column.label,
        sortingFn: (rowA, rowB, columnId) =>
          compareDataTableValues(rowA.getValue(columnId), rowB.getValue(columnId)),
        cell: (context) => formatCell(context.getValue(), column),
      })),
    [columns, formatCell],
  );
  const table = useReactTable({
    data,
    columns: tableColumns,
    getRowId: (row, index) => getRowKey(row, index),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    enableSortingRemoval: false,
    initialState: { pagination: { pageSize: DATA_TABLE_PAGE_SIZE } },
  });
  const columnWidths = useMemo(
    () =>
      columns.map((column) => {
        const longestValue = rows.reduce(
          (longest, row) => Math.max(longest, formatCell(row[column.key], column).length),
          column.label.length,
        );
        return Math.max(88, Math.min(220, longestValue * 8 + 24));
      }),
    [columns, formatCell, rows],
  );
  const tableWidth = columnWidths.reduce((total, width) => total + width, 0);
  const { pageIndex, pageSize } = table.getState().pagination;
  const visibleRows = table.getRowModel().rows;
  const pageCount = table.getPageCount();

  return (
    <YStack width="100%" gap="$2">
      <ScrollView horizontal style={{ width: '100%' }} showsHorizontalScrollIndicator>
        <YStack
          width={tableWidth}
          borderWidth={1}
          borderColor="$gray4"
          borderRadius="$3"
          overflow="hidden"
          direction="rtl"
        >
          {table.getHeaderGroups().map((headerGroup) => (
            <XStack
              key={headerGroup.id}
              backgroundColor="$gray3"
              borderBottomWidth={1}
              borderColor="$gray4"
              direction="rtl"
            >
              {headerGroup.headers.map((header) => {
                const columnIndex = columns.findIndex((column) => column.key === header.column.id);
                const columnLabel = columns[columnIndex]?.label ?? '';
                const sortDirection = header.column.getIsSorted();
                return (
                  <Pressable
                    key={header.id}
                    accessibilityRole={header.column.getCanSort() ? 'button' : undefined}
                    accessibilityLabel={
                      header.column.getCanSort()
                        ? t('common.sortBy', { label: columnLabel })
                        : columnLabel
                    }
                    disabled={!header.column.getCanSort()}
                    onPress={() => header.column.toggleSorting()}
                    style={{
                      width: columnWidths[columnIndex],
                      minHeight: 48,
                      justifyContent: 'center',
                      paddingHorizontal: 10,
                      borderLeftWidth: 1,
                      borderLeftColor: '#E5E7EB',
                    }}
                  >
                    <Paragraph fontWeight="700" textAlign="right">
                      {flexRender(header.column.columnDef.header, header.getContext())}
                      {sortDirection === 'asc' ? ' ▲' : sortDirection === 'desc' ? ' ▼' : ''}
                    </Paragraph>
                  </Pressable>
                );
              })}
            </XStack>
          ))}
          {visibleRows.map((row, pageRowIndex) => {
            const rowIndex = pageIndex * pageSize + pageRowIndex;
            return (
              <XStack
                key={row.id}
                backgroundColor={rowIndex % 2 === 0 ? '$gray1' : '$gray2'}
                borderBottomWidth={pageRowIndex === visibleRows.length - 1 ? 0 : 1}
                borderColor="$gray4"
                direction="rtl"
              >
                {row.getVisibleCells().map((cell) => {
                  const columnIndex = columns.findIndex((column) => column.key === cell.column.id);
                  return (
                    <YStack
                      key={cell.id}
                      width={columnWidths[columnIndex]}
                      minHeight={48}
                      justifyContent="center"
                      paddingHorizontal="$2"
                      borderLeftWidth={1}
                      borderColor="$gray4"
                    >
                      <Paragraph selectable textAlign="right">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </Paragraph>
                    </YStack>
                  );
                })}
              </XStack>
            );
          })}
        </YStack>
      </ScrollView>
      <XStack
        alignItems="center"
        justifyContent="space-between"
        gap="$2"
        flexWrap="wrap"
        direction={isRtl ? 'rtl' : 'ltr'}
      >
        <Paragraph color="$gray10" textAlign={isRtl ? 'right' : 'left'}>
          {rows.length === 0
            ? t('common.noRecords')
            : t('common.showing', {
                start: pageIndex * pageSize + 1,
                end: Math.min((pageIndex + 1) * pageSize, rows.length),
                total: rows.length,
                page: pageIndex + 1,
                pages: pageCount,
              })}
        </Paragraph>
        <XStack gap="$2" direction={isRtl ? 'rtl' : 'ltr'}>
          <Button
            size="$2"
            disabled={!table.getCanPreviousPage()}
            onPress={() => table.previousPage()}
          >
            {t('common.previous')}
          </Button>
          <Button size="$2" disabled={!table.getCanNextPage()} onPress={() => table.nextPage()}>
            {t('common.next')}
          </Button>
        </XStack>
      </XStack>
    </YStack>
  );
}
