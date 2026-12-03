// Where a connection's requests go. A saved key is bound to this origin, so a key saved for one
// provider is never sent to another.
import type { Connection, ProviderKind } from '../../core';
import { checkBaseUrl } from './baseUrl';

// The cloud providers' API origins (no Google, D-26).
export const PROVIDER_ORIGINS = {
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com',
} as const;

// The model a cloud provider connects with (SET-04 adds choosing another).
export const DEFAULT_MODELS = {
  anthropic: 'claude-haiku-5-5',
  openai: 'gpt-6-luna',
} as const;

// The origin a connection sends to: the provider's for a cloud provider, the base URL's for a
// compatible server, or null when that base URL does not parse to an origin.
export function connectionOrigin(connection: Connection): string | null {
  if (connection.kind !== 'compatible') {
    return PROVIDER_ORIGINS[connection.kind];
  }
  try {
    const { origin } = new URL(connection.baseURL ?? '');
    return origin === 'null' ? null : origin;
  } catch {
    return null;
  }
}

// A compatible server's base URL must pass the base URL policy (D-18), also when it was restored or
// edited by hand.
export function isValidConnection(connection: Connection): boolean {
  return connection.kind !== 'compatible' || checkBaseUrl(connection.baseURL ?? '').ok;
}

// A connection to a cloud provider always needs a key; a compatible server only when one was saved.
export function needsKey(connection: Connection): boolean {
  return connection.hasKey || connection.kind !== 'compatible';
}

// What the connect form gives: the trimmed key ('' for none), and for a compatible server the base
// URL as typed and the trimmed model.
export type ConnectInput =
  | { kind: Exclude<ProviderKind, 'compatible'>; key: string }
  | { kind: 'compatible'; key: string; baseURL: string; model: string };

// The connection the form's values describe: the default model for Anthropic and OpenAI, the checked
// base URL and the typed model for a compatible server. Null for input the form should have refused:
// no key for a cloud provider, a disallowed base URL or no model.
export function draftConnection(input: ConnectInput): Connection | null {
  if (input.kind === 'compatible') {
    const address = checkBaseUrl(input.baseURL);
    if (!address.ok || input.model === '') {
      return null;
    }
    return {
      kind: 'compatible',
      model: input.model,
      baseURL: address.baseURL,
      hasKey: input.key !== '',
    };
  }
  if (input.key === '') {
    return null;
  }
  return { kind: input.kind, model: DEFAULT_MODELS[input.kind], hasKey: true };
}

// Whether two connections send to the same server and model with the same key need; the JSON mode
// may differ.
export function sameConnection(a: Connection, b: Connection): boolean {
  return (
    a.kind === b.kind && a.baseURL === b.baseURL && a.model === b.model && a.hasKey === b.hasKey
  );
}
