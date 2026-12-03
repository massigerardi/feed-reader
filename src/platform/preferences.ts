// Small non-secret settings through @capacitor/preferences: SharedPreferences on a device,
// localStorage in the browser dev mode. Secrets never go here, nor the AI consent record: Android
// backs this file up, so they would reach another phone.
import { Preferences } from '@capacitor/preferences';
import {
  type AnalysisPauseState,
  type Connection,
  DEFAULT_DAILY_CAP,
  EMPTY_ANALYSIS_PAUSE,
  type JsonMode,
  MIN_DAILY_CAP,
  type PauseReason,
  type ProviderKind,
} from '../core';
import type { ReadingOrder } from '../data/repos/articles';
import { type ThemePreference, textSizeFromStored } from '../ui/theme/appearance';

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

const THEME_KEY = 'appearance.theme';

// The system theme unless the stored value is exactly 'light' or 'dark'.
export async function getTheme(): Promise<ThemePreference> {
  const { value } = await Preferences.get({ key: THEME_KEY });
  return value === 'light' || value === 'dark' ? value : 'system';
}

export async function setTheme(pref: ThemePreference): Promise<void> {
  await Preferences.set({ key: THEME_KEY, value: pref });
}

const TEXT_SIZE_KEY = 'reader.textSize';

// The reader text-size step, 0 to 4; the default step when unset or unrecognised.
export async function getTextSize(): Promise<number> {
  const { value } = await Preferences.get({ key: TEXT_SIZE_KEY });
  return textSizeFromStored(value);
}

export async function setTextSize(step: number): Promise<void> {
  await Preferences.set({ key: TEXT_SIZE_KEY, value: String(step) });
}

const LOAD_IMAGES_KEY = 'images.autoLoad';

// Load images automatically: off unless the stored value is exactly 'true'.
export async function getLoadImages(): Promise<boolean> {
  const { value } = await Preferences.get({ key: LOAD_IMAGES_KEY });
  return value === 'true';
}

export async function setLoadImages(on: boolean): Promise<void> {
  await Preferences.set({ key: LOAD_IMAGES_KEY, value: on ? 'true' : 'false' });
}

// The analysis backend: none (the plain reader) or the user's own key with a cloud provider.
export type AiBackend = 'none' | 'own-key';

const AI_BACKEND_KEY = 'ai.backend';

// None unless the stored value is exactly 'own-key'.
export async function getAiBackend(): Promise<AiBackend> {
  const { value } = await Preferences.get({ key: AI_BACKEND_KEY });
  return value === 'own-key' ? 'own-key' : 'none';
}

export async function setAiBackend(backend: AiBackend): Promise<void> {
  await Preferences.set({ key: AI_BACKEND_KEY, value: backend });
}

const AI_SETUP_DISMISSED_KEY = 'ai.setupDismissed';

// The setup card is dismissed for good (D-22): false unless the stored value is exactly 'true'.
export async function getSetupDismissed(): Promise<boolean> {
  const { value } = await Preferences.get({ key: AI_SETUP_DISMISSED_KEY });
  return value === 'true';
}

export async function setSetupDismissed(): Promise<void> {
  await Preferences.set({ key: AI_SETUP_DISMISSED_KEY, value: 'true' });
}

const AI_CONNECTION_KEY = 'ai.connection';

const PROVIDER_KINDS: readonly unknown[] = [
  'anthropic',
  'openai',
  'compatible',
] satisfies ProviderKind[];
const JSON_MODES: readonly unknown[] = ['json_schema', 'json_object', 'text'] satisfies JsonMode[];

// The stored value as a connection, or null when it is not one.
function toConnection(value: unknown): Connection | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const { kind, model, baseURL, jsonMode, hasKey } = value as Record<string, unknown>;
  if (
    !PROVIDER_KINDS.includes(kind) ||
    typeof model !== 'string' ||
    model === '' ||
    typeof hasKey !== 'boolean' ||
    (baseURL !== undefined && typeof baseURL !== 'string') ||
    (kind === 'compatible' && baseURL === undefined) ||
    (jsonMode !== undefined && !JSON_MODES.includes(jsonMode))
  ) {
    return null;
  }
  return {
    kind: kind as ProviderKind,
    model,
    ...(baseURL !== undefined && { baseURL }),
    ...(jsonMode !== undefined && { jsonMode: jsonMode as JsonMode }),
    hasKey,
  };
}

// The saved connection, without its key, or null when there is none or the stored value is not a
// well-formed connection.
export async function getConnection(): Promise<Connection | null> {
  const { value } = await Preferences.get({ key: AI_CONNECTION_KEY });
  if (value === null) {
    return null;
  }
  try {
    return toConnection(JSON.parse(value));
  } catch {
    return null;
  }
}

// Null removes the saved connection.
export async function setConnection(connection: Connection | null): Promise<void> {
  if (connection === null) {
    await Preferences.remove({ key: AI_CONNECTION_KEY });
    return;
  }
  await Preferences.set({ key: AI_CONNECTION_KEY, value: JSON.stringify(connection) });
}

const AI_DAILY_CAP_KEY = 'ai.dailyCap';

// The daily token cap over every provider (SET-06): the stored whole number when it is ASCII digits
// from MIN_DAILY_CAP to the largest safe integer, else DEFAULT_DAILY_CAP.
export async function getDailyCap(): Promise<number> {
  const { value } = await Preferences.get({ key: AI_DAILY_CAP_KEY });
  if (value === null || !/^[0-9]+$/.test(value)) {
    return DEFAULT_DAILY_CAP;
  }
  const cap = Number(value);
  return cap >= MIN_DAILY_CAP && cap <= Number.MAX_SAFE_INTEGER ? cap : DEFAULT_DAILY_CAP;
}

export async function setDailyCap(cap: number): Promise<void> {
  await Preferences.set({ key: AI_DAILY_CAP_KEY, value: String(cap) });
}

// Why analysis stopped and its failure streaks (AnalysisPauseState), as JSON. Anything malformed
// reads as no pause.
const AI_PAUSE_KEY = 'ai.pause';
const PAUSE_REASONS: readonly unknown[] = [
  'auth',
  'quota',
  'bad-request',
  'redirect',
  'unusable',
  'hold',
] satisfies PauseReason[];

function toPause(value: unknown): AnalysisPauseState {
  if (typeof value !== 'object' || value === null) {
    return { ...EMPTY_ANALYSIS_PAUSE };
  }
  const { reason, until, strikes, barren, barrenIds, rejectedInRow } = value as Record<
    string,
    unknown
  >;
  if (
    (reason !== null && !PAUSE_REASONS.includes(reason)) ||
    (until !== null && (typeof until !== 'number' || !Number.isFinite(until))) ||
    typeof strikes !== 'number' ||
    typeof barren !== 'number' ||
    typeof rejectedInRow !== 'number' ||
    !Array.isArray(barrenIds) ||
    !barrenIds.every((id) => typeof id === 'number' && Number.isInteger(id) && id > 0)
  ) {
    return { ...EMPTY_ANALYSIS_PAUSE };
  }
  return {
    reason: reason === null ? null : (reason as PauseReason),
    until: typeof until === 'number' ? until : null,
    strikes: Math.max(0, Math.floor(strikes)),
    barren: Math.max(0, Math.floor(barren)),
    barrenIds: barrenIds as number[],
    rejectedInRow: Math.max(0, Math.floor(rejectedInRow)),
  };
}

export async function getAnalysisPause(): Promise<AnalysisPauseState> {
  const { value } = await Preferences.get({ key: AI_PAUSE_KEY });
  if (value === null) {
    return { ...EMPTY_ANALYSIS_PAUSE };
  }
  try {
    return toPause(JSON.parse(value));
  } catch {
    return { ...EMPTY_ANALYSIS_PAUSE };
  }
}

export async function setAnalysisPause(pause: AnalysisPauseState): Promise<void> {
  await Preferences.set({ key: AI_PAUSE_KEY, value: JSON.stringify(pause) });
}
