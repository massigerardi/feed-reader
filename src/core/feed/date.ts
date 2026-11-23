// Feed date strings → epoch ms UTC. Hand-parsed so results never depend on the device zone or engine.

const RFC822 =
  /^(?:[a-z]+,?\s*)?(\d{1,2})\s+([a-z]{3})\s+(\d{4}|\d{2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([+-]\d{4}|[a-z]+))?$/i;
const ISO8601 =
  /^(\d{4})-(\d{2})-(\d{2})(?:[t ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?\s*(z|[+-]\d{2}(?::?\d{2})?)?)?$/i;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// Offsets in minutes east of UTC.
const ZONES: Record<string, number> = {
  gmt: 0,
  ut: 0,
  utc: 0,
  z: 0,
  est: -300,
  edt: -240,
  cst: -360,
  cdt: -300,
  mst: -420,
  mdt: -360,
  pst: -480,
  pdt: -420,
};

// Parses "+0200", "+02:00" or "+02" into minutes east of UTC.
function numericOffset(value: string): number {
  const sign = value.startsWith('-') ? -1 : 1;
  const digits = value.slice(1).replace(':', '');
  const hours = Number(digits.slice(0, 2));
  const minutes = digits.length > 2 ? Number(digits.slice(2, 4)) : 0;
  return sign * (hours * 60 + minutes);
}

function zoneOffset(zone: string | undefined): number | null {
  if (!zone) {
    return 0;
  }
  if (zone.startsWith('+') || zone.startsWith('-')) {
    return numericOffset(zone);
  }
  return ZONES[zone.toLowerCase()] ?? null;
}

// Builds the UTC timestamp, rejecting out-of-range fields such as 31 Feb or 25:00.
function toEpoch(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  millisecond: number,
  offsetMinutes: number,
): number | null {
  if (hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const date = new Date(Date.UTC(year, month, day, hour, minute, second, millisecond));
  if (date.getUTCMonth() !== month || date.getUTCDate() !== day) {
    return null;
  }
  return date.getTime() - offsetMinutes * 60_000;
}

function parseRfc822(value: string): number | null {
  const match = RFC822.exec(value);
  if (!match) {
    return null;
  }
  const [, day, monthName, yearText, hour, minute, second, zone] = match;
  const month = MONTHS.indexOf(monthName.toLowerCase());
  const offset = zoneOffset(zone);
  if (month < 0 || offset === null) {
    return null;
  }
  let year = Number(yearText);
  if (yearText.length === 2) {
    year += year < 50 ? 2000 : 1900;
  }
  return toEpoch(
    year,
    month,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second ?? 0),
    0,
    offset,
  );
}

function parseIso8601(value: string): number | null {
  const match = ISO8601.exec(value);
  if (!match) {
    return null;
  }
  const [, year, month, day, hour, minute, second, fraction, zone] = match;
  const offset = zoneOffset(zone);
  if (offset === null) {
    return null;
  }
  return toEpoch(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour ?? 0),
    Number(minute ?? 0),
    Number(second ?? 0),
    Number((fraction ?? '').slice(0, 3).padEnd(3, '0')),
    offset,
  );
}

export function parseFeedDate(value: string | null | undefined): number | null {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }
  return parseIso8601(trimmed) ?? parseRfc822(trimmed);
}
