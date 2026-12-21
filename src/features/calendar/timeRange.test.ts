import { describe, expect, it } from 'vitest';
import { durationBetweenTimes } from './timeRange';

describe('durationBetweenTimes', () => {
  it('calculates a same-day duration', () => {
    expect(durationBetweenTimes('09:15', '10:45')).toBe(90);
  });

  it('calculates a duration across midnight', () => {
    expect(durationBetweenTimes('23:30', '01:00')).toBe(90);
  });

  it('treats matching times as a full day', () => {
    expect(durationBetweenTimes('09:00', '09:00')).toBe(1440);
  });

  it('rejects invalid time values', () => {
    expect(() => durationBetweenTimes('9:00', '10:00')).toThrow('יש להזין שעות תקינות');
  });
});
