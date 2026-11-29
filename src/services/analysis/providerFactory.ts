import type { AnalysisProvider, Connection } from '../../core';
import { isNativeApp } from '../../platform/appLifecycle';
import { httpPost } from '../../platform/http';
import { readApiKey } from '../../platform/secretStore';
import { checkBaseUrl } from './baseUrl';
import { connectionOrigin, needsKey } from './connection';
import { createFakeProvider } from './fakeProvider';
import type { ProviderConfig } from './models';

// The saved connection's own provider, never another one or another model. In the app it reads the
// key saved for the connection's origin; see providerWithKey for the rest.
export async function createProvider(connection: Connection): Promise<AnalysisProvider | null> {
  const origin = connectionOrigin(connection);
  const apiKey =
    isNativeApp() && origin !== null && needsKey(connection) ? await readApiKey(origin) : null;
  return providerWithKey(connection, apiKey);
}

// The connection's own provider with the key given (null for none), such as one typed in the
// connect form. In the app it loads the SDK only then; it gives none when a needed key is missing or
// a compatible base URL is not allowed. The browser dev mode uses the deterministic fake, and a
// production build in a browser has none, so nothing is ever sent from there.
export async function providerWithKey(
  connection: Connection,
  apiKey: string | null,
): Promise<AnalysisProvider | null> {
  if (!isNativeApp()) {
    return import.meta.env.DEV ? createFakeProvider(connection) : null;
  }
  if (needsKey(connection) && apiKey === null) {
    return null;
  }
  let config: ProviderConfig;
  if (connection.kind === 'compatible') {
    const address = checkBaseUrl(connection.baseURL ?? '');
    if (!address.ok) {
      return null;
    }
    config = {
      kind: 'compatible',
      apiKey,
      model: connection.model,
      baseURL: address.baseURL,
      jsonMode: connection.jsonMode,
    };
  } else {
    config = { kind: connection.kind, apiKey: apiKey ?? '', model: connection.model };
  }
  const { cloudProvider } = await import('./classifyBatch');
  return cloudProvider(config, httpPost);
}
