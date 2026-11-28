// Secrets and this phone's consent record, in secure storage: the Android Keystore on a device,
// localStorage (prefix capacitor-storage_) in the browser dev mode. The only importer of
// @aparajita/capacitor-secure-storage. Both backup rule files leave its storage out, so nothing kept
// here reaches another phone (D-32). Values are never logged, and no error carries one.
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { CONSENT_VERSION } from '../core';

const CONSENT_KEY = 'ai.consent';
// The API key of the saved connection with the origin it was saved for, as { origin, key }
// (SET-02).
const API_KEY_KEY = 'ai.apiKey';

// Records that the user agreed to the current disclosure on this phone.
export async function recordDeviceConsent(): Promise<void> {
  await SecureStorage.set(CONSENT_KEY, CONSENT_VERSION, false);
}

// Stores the key for the provider at `origin`, replacing any key kept before. A failed write is
// thrown as the plugin's error, which never holds the value.
export async function writeApiKey(origin: string, key: string): Promise<void> {
  await SecureStorage.set(API_KEY_KEY, { origin, key }, false);
}

// The key saved for `origin`, or null when there is none, it was saved for another origin, the
// entry is malformed or it cannot be read.
export async function readApiKey(origin: string): Promise<string | null> {
  try {
    const value: unknown = await SecureStorage.get(API_KEY_KEY, false);
    if (typeof value !== 'object' || value === null) {
      return null;
    }
    const entry = value as { origin?: unknown; key?: unknown };
    return entry.origin === origin && typeof entry.key === 'string' && entry.key !== ''
      ? entry.key
      : null;
  } catch {
    return null;
  }
}

// Whether a key is kept for `origin`. The key does not leave this file.
export async function hasApiKeyFor(origin: string): Promise<boolean> {
  return (await readApiKey(origin)) !== null;
}

// Deletes the key. A failed delete is thrown.
export async function deleteApiKey(): Promise<void> {
  await SecureStorage.remove(API_KEY_KEY);
}

// The disclosure version the user agreed to on this phone, or null when there is no record, it is
// not a positive integer, or it cannot be read.
export async function readDeviceConsent(): Promise<number | null> {
  try {
    const value = await SecureStorage.get(CONSENT_KEY, false);
    return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}
