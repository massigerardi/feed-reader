// Where a connection's requests go. A saved key is bound to this origin, so a key saved for one
// provider is never sent to another.
import type { Connection } from '../../core';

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

// A connection to a cloud provider always needs a key; a compatible server only when one was saved.
export function needsKey(connection: Connection): boolean {
  return connection.hasKey || connection.kind !== 'compatible';
}
