import { describe, expect, it } from 'vitest';
import { jerusalemDateTimeFields, parseJerusalemDateTime } from './dateTime';

describe('Jerusalem date-time conversion', () => {
  it('converts local times using winter and summer UTC offsets', () => {
    expect(parseJerusalemDateTime('2026-12-21', '09:00')?.toISOString()).toBe(
      '2026-12-21T07:00:00.000Z',
    );
    expect(parseJerusalemDateTime('2026-06-21', '09:00')?.toISOString()).toBe(
      '2026-06-21T06:00:00.000Z',
    );
  });

  it('rejects invalid local dates and round-trips valid dates', () => {
    expect(parseJerusalemDateTime('2026-02-30', '09:00')).toBeNull();
    const parsed = parseJerusalemDateTime('2026-10-25', '12:30');
    expect(parsed).not.toBeNull();
    expect(jerusalemDateTimeFields(parsed!)).toEqual({ date: '2026-10-25', time: '12:30' });
  });
});
