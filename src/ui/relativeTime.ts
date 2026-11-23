// "3 hours ago" from Intl.RelativeTimeFormat, in the largest unit that fits.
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

export function formatRelativeTime(time: number, now: number): string {
  const elapsed = time - now;
  for (const [unit, size] of UNITS) {
    if (Math.abs(elapsed) >= size) {
      return relativeTimeFormat.format(Math.trunc(elapsed / size), unit);
    }
  }
  return relativeTimeFormat.format(Math.trunc(elapsed / SECOND), 'second');
}
