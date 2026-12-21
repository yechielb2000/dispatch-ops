export const DATA_TABLE_PAGE_SIZE = 20;

export const paginateRows = <Row,>(rows: readonly Row[], pageIndex: number): readonly Row[] => {
  const start = Math.max(0, pageIndex) * DATA_TABLE_PAGE_SIZE;
  return rows.slice(start, start + DATA_TABLE_PAGE_SIZE);
};
