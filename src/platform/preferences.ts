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
