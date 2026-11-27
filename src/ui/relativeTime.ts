// "3 hours ago" (or "3h ago" in the narrow form) from Intl.RelativeTimeFormat, in the largest unit
// that fits.
import { locale } from './strings';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', YEAR],
  ['month', MONTH],
  ['week', WEEK],
  ['day', DAY],
  ['hour', HOUR],
  ['minute', MINUTE],
];

const relativeTimeFormat = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
const narrowRelativeTimeFormat = new Intl.RelativeTimeFormat(locale, {
  numeric: 'auto',
  style: 'narrow',
});

function formatWith(format: Intl.RelativeTimeFormat, time: number, now: number): string {
  const elapsed = time - now;
  for (const [unit, size] of UNITS) {
    if (Math.abs(elapsed) >= size) {
      return format.format(Math.trunc(elapsed / size), unit);
    }
  }
  return format.format(Math.trunc(elapsed / SECOND), 'second');
}

export function formatRelativeTime(time: number, now: number): string {
  return formatWith(relativeTimeFormat, time, now);
}

// The narrow form, for the reading-list row, where the category tag needs the room.
export function formatShortRelativeTime(time: number, now: number): string {
  return formatWith(narrowRelativeTimeFormat, time, now);
}
