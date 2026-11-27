// Secrets and this phone's consent record, in secure storage: the Android Keystore on a device,
// localStorage (prefix capacitor-storage_) in the browser dev mode. The only importer of
// @aparajita/capacitor-secure-storage. Both backup rule files leave its storage out, so nothing kept
// here reaches another phone (D-32). Values are never logged.
import { SecureStorage } from '@aparajita/capacitor-secure-storage';

const CONSENT_KEY = 'ai.consent';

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
