/**
 * Forms hold the deadline as local time without a time zone ("2026-12-05T14:00", DeadlineField).
 * We always send the server a zoned ISO string, otherwise the time drifts.
 */
export const localInputToIso = (value: string): string => new Date(value).toISOString();

/** Converts an ISO time from the server to the LOCAL time format used by the form */
export const isoToLocalInput = (iso: string): string => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', options);
const dayFmt = fmt({ day: 'numeric' });
const yearFmt = fmt({ year: 'numeric' });
const timeFmt = fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const weekdayFmt = fmt({ weekday: 'long' });
const longMonthFmt = fmt({ month: 'long' });
// Fixed 3-letter abbreviation: en-GB 'short' renders September as "Sept"
const shortMonth = (d: Date) => longMonthFmt.format(d).slice(0, 3);

/** Full English month names, January first (used by the deadline calendar) */
export const MONTHS = Array.from({ length: 12 }, (_, i) => longMonthFmt.format(new Date(2026, i, 1)));

/** Full English weekday names, Sunday first (matches Date#getDay) */
export const WEEKDAYS = Array.from({ length: 7 }, (_, i) => weekdayFmt.format(new Date(2026, 10, 1 + i)));

/** E.g. "20 Dec 2026, 14:30" (in the user's local time) */
export const formatDeadline = (iso: string): string => {
  const d = new Date(iso);
  return `${dayFmt.format(d)} ${shortMonth(d)} ${yearFmt.format(d)}, ${timeFmt.format(d)}`;
};

/** E.g. "Friday, 11 December 2026" (from a local "YYYY-MM-DD" date) */
export const formatLocalDate = (date: string): string => {
  const [y, m, d] = date.split('-').map(Number);
  const local = new Date(y, m - 1, d);
  return `${weekdayFmt.format(local)}, ${dayFmt.format(local)} ${longMonthFmt.format(local)} ${yearFmt.format(local)}`;
};

/** E.g. "Fri, 11 Dec 2026", for narrow fields (from a local "YYYY-MM-DD" date) */
export const formatShortDate = (date: string): string => {
  const [y, m, d] = date.split('-').map(Number);
  const local = new Date(y, m - 1, d);
  return `${weekdayFmt.format(local).slice(0, 3)}, ${dayFmt.format(local)} ${shortMonth(local)} ${yearFmt.format(local)}`;
};

/** Default deadline for a new task: tomorrow 23:59 (local time, form format) */
export const defaultDeadlineInput = (): string => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(23, 59, 0, 0);
  return isoToLocalInput(d.toISOString());
};

/** E.g. "just now", "5 min ago", "3 h ago", "2 days ago"; older than a week uses the full date */
export const formatRelative = (iso: string, now: number): string => {
  const diffMin = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} days ago`;
  return formatDeadline(iso);
};
