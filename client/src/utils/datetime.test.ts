import { afterEach, describe, expect, test, vi } from 'vitest';
import { defaultDeadlineInput, formatDeadline, formatLocalDate, formatRelative, formatShortDate, isoToLocalInput, localInputToIso } from './datetime';

afterEach(() => {
  vi.useRealTimers();
});

describe('local time <-> ISO', () => {
  test('form value converts to a zoned ISO string and back to the same value', () => {
    const iso = localInputToIso('2026-12-20T23:59');
    expect(iso).toMatch(/Z$/);
    expect(isoToLocalInput(iso)).toBe('2026-12-20T23:59');
  });

  test('ISO is shown in local time: short English month, 24-hour clock', () => {
    const iso = new Date(2026, 0, 5, 7, 3).toISOString();
    expect(formatDeadline(iso)).toBe('5 Jan 2026, 07:03');
  });

  test('September is abbreviated to three letters; 24-hour clock just after midnight and past noon', () => {
    expect(formatDeadline(new Date(2026, 8, 5, 7, 3).toISOString())).toBe('5 Sep 2026, 07:03');
    expect(formatDeadline(new Date(2026, 11, 20, 0, 5).toISOString())).toBe('20 Dec 2026, 00:05');
    expect(formatDeadline(new Date(2026, 11, 20, 14, 30).toISOString())).toBe('20 Dec 2026, 14:30');
  });

  test('date is written with the weekday', () => {
    expect(formatLocalDate('2026-12-11')).toBe('Friday, 11 December 2026');
    expect(formatLocalDate('2026-12-13')).toBe('Sunday, 13 December 2026');
  });

  test('the short date has a 3-letter weekday and month', () => {
    expect(formatShortDate('2026-12-26')).toBe('Sat, 26 Dec 2026');
    expect(formatShortDate('2026-09-30')).toBe('Wed, 30 Sep 2026');
  });
});

describe('defaultDeadlineInput', () => {
  test('tomorrow 23:59; rolls over into the next month', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 31, 10, 0));
    expect(defaultDeadlineInput()).toBe('2027-01-01T23:59');
  });
});

describe('formatRelative', () => {
  const now = new Date(2026, 11, 10, 12, 0).getTime();
  const ago = (min: number) => new Date(now - min * 60_000).toISOString();

  test('minutes, hours, days; older than a week falls back to the full date', () => {
    expect(formatRelative(ago(0), now)).toBe('just now');
    expect(formatRelative(ago(5), now)).toBe('5 min ago');
    expect(formatRelative(ago(180), now)).toBe('3 h ago');
    expect(formatRelative(ago(2 * 24 * 60), now)).toBe('2 days ago');
    expect(formatRelative(ago(8 * 24 * 60), now)).toBe('2 Dec 2026, 12:00');
  });
});
