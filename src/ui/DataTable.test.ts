import { describe, expect, it } from 'vitest';
import { DATA_TABLE_PAGE_SIZE, paginateRows } from './dataTablePagination';

describe('data table pagination', () => {
  it('shows no more than 20 rows per page without repeating rows', () => {
    const rows = Array.from({ length: 45 }, (_, index) => index);
    const pages = [paginateRows(rows, 0), paginateRows(rows, 1), paginateRows(rows, 2)];

    expect(pages.map((page) => page.length)).toEqual([DATA_TABLE_PAGE_SIZE, DATA_TABLE_PAGE_SIZE, 5]);
    expect(pages.flat()).toEqual(rows);
  });
});
