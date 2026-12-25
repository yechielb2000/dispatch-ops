import { describe, expect, it } from 'vitest';
import { compareDataTableValues } from './dataTableSorting';

describe('data table sorting', () => {
  it('sorts numeric values numerically', () => {
    expect([100, 2, 20].sort(compareDataTableValues)).toEqual([2, 20, 100]);
  });

  it('sorts text using Hebrew locale rules', () => {
    expect(compareDataTableValues('אב', 'גד')).toBeLessThan(0);
  });
});
