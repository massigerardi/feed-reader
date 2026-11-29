import { MIN_DAILY_CAP } from '../core';

// The daily token limit as typed: ASCII digits only, surrounding spaces ignored, from MIN_DAILY_CAP
// to the largest safe integer. Null for anything else, separators, signs and decimals included.
export function parseDailyLimit(text: string): number | null {
  const trimmed = text.trim();
  if (!/^[0-9]+$/.test(trimmed)) {
    return null;
  }
  const limit = Number(trimmed);
  return limit >= MIN_DAILY_CAP && limit <= Number.MAX_SAFE_INTEGER ? limit : null;
}
