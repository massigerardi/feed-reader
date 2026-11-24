// Small non-secret settings through @capacitor/preferences: SharedPreferences on a device,
// localStorage in the browser dev mode. Secrets never go here.
import { Preferences } from '@capacitor/preferences';
import type { ReadingOrder } from '../data/repos/articles';

const READING_ORDER_KEY = 'readingList.order';

// Newest first when unset or unrecognised.
export async function getReadingOrder(): Promise<ReadingOrder> {
  const { value } = await Preferences.get({ key: READING_ORDER_KEY });
  return value === 'oldest' ? 'oldest' : 'newest';
}

export async function setReadingOrder(order: ReadingOrder): Promise<void> {
  await Preferences.set({ key: READING_ORDER_KEY, value: order });
}

const UNREAD_ONLY_KEY = 'readingList.unreadOnly';

// Off unless the stored value is exactly 'true'.
export async function getUnreadOnly(): Promise<boolean> {
  const { value } = await Preferences.get({ key: UNREAD_ONLY_KEY });
  return value === 'true';
}

export async function setUnreadOnly(on: boolean): Promise<void> {
  await Preferences.set({ key: UNREAD_ONLY_KEY, value: on ? 'true' : 'false' });
}

const LAST_REFRESH_KEY = 'refresh.lastSuccessAt';

// When the last all-feeds refresh completed, in ms since the epoch; null when unset or malformed.
export async function getLastRefreshAt(): Promise<number | null> {
  const { value } = await Preferences.get({ key: LAST_REFRESH_KEY });
  const at = value === null ? Number.NaN : Number(value);
  return Number.isFinite(at) ? at : null;
}

export async function setLastRefreshAt(at: number): Promise<void> {
  await Preferences.set({ key: LAST_REFRESH_KEY, value: String(at) });
}
