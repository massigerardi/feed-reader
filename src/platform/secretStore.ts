// Secrets and this phone's consent record, in secure storage: the Android Keystore on a device,
// localStorage (prefix capacitor-storage_) in the browser dev mode. The only importer of
// @aparajita/capacitor-secure-storage. Both backup rule files leave its storage out, so nothing kept
// here reaches another phone (D-32). Values are never logged.
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { CONSENT_VERSION } from '../core';

const CONSENT_KEY = 'ai.consent';
// The API key of the saved connection, written by the connect step (SET-02).
const API_KEY_KEY = 'ai.apiKey';

// Records that the user agreed to the current disclosure on this phone.
export async function recordDeviceConsent(): Promise<void> {
  await SecureStorage.set(CONSENT_KEY, CONSENT_VERSION, false);
}

// Whether an API key is kept on this phone; false when it cannot be read. The key itself is not
// read.
export async function hasApiKey(): Promise<boolean> {
  try {
    return (await SecureStorage.get(API_KEY_KEY, false)) !== null;
  } catch {
    return false;
  }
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
