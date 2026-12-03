import { describe, expect, it } from 'vitest';
import type { Connection } from '../../../src/core';
import {
  connectionOrigin,
  DEFAULT_MODELS,
  draftConnection,
  needsKey,
  PROVIDER_ORIGINS,
} from '../../../src/services/analysis/connection';

const compatible = (baseURL?: string): Connection => ({
  kind: 'compatible',
  model: 'local-model',
  baseURL,
  hasKey: true,
});

describe('connectionOrigin', () => {
  it("gives each cloud provider's API origin, and no Google entry", () => {
    expect(PROVIDER_ORIGINS).toEqual({
      anthropic: 'https://api.anthropic.com',
      openai: 'https://api.openai.com',
    });
    expect(connectionOrigin({ kind: 'anthropic', model: 'm', hasKey: true })).toBe(
      'https://api.anthropic.com',
    );
    expect(connectionOrigin({ kind: 'openai', model: 'm', hasKey: true })).toBe(
      'https://api.openai.com',
    );
  });

  it("gives a compatible server its base URL's origin", () => {
    expect(connectionOrigin(compatible('https://openrouter.ai/api/v1'))).toBe(
      'https://openrouter.ai',
    );
    expect(connectionOrigin(compatible('http://localhost:1234/v1'))).toBe('http://localhost:1234');
    expect(connectionOrigin(compatible('HTTPS://Example.COM:443/v1/'))).toBe('https://example.com');
  });

  it('gives null for a base URL with no origin', () => {
    for (const baseURL of [undefined, '', 'not a url', 'file:///v1', 'data:text/plain,x']) {
      expect(connectionOrigin(compatible(baseURL))).toBeNull();
    }
  });
});

describe('needsKey', () => {
  it('is true for a cloud provider and for a compatible server with a key', () => {
    expect(needsKey({ kind: 'anthropic', model: 'm', hasKey: false })).toBe(true);
    expect(needsKey(compatible('http://localhost:1234/v1'))).toBe(true);
    expect(needsKey({ ...compatible('http://localhost:1234/v1'), hasKey: false })).toBe(false);
  });
});

describe('draftConnection', () => {
  it("keeps a cloud provider's typed model", () => {
    expect(draftConnection({ kind: 'openai', key: 'k', model: 'gpt-x' })).toEqual({
      kind: 'openai',
      model: 'gpt-x',
      hasKey: true,
    });
    expect(draftConnection({ kind: 'anthropic', key: 'k', model: 'claude-other-model' })).toEqual({
      kind: 'anthropic',
      model: 'claude-other-model',
      hasKey: true,
    });
  });

  it('gives the default model when the default is typed', () => {
    for (const kind of ['anthropic', 'openai'] as const) {
      expect(draftConnection({ kind, key: 'k', model: DEFAULT_MODELS[kind] })?.model).toBe(
        DEFAULT_MODELS[kind],
      );
    }
  });

  it('gives null for an empty model, whatever the provider', () => {
    expect(draftConnection({ kind: 'openai', key: 'k', model: '' })).toBeNull();
    expect(draftConnection({ kind: 'anthropic', key: 'k', model: '' })).toBeNull();
    expect(
      draftConnection({
        kind: 'compatible',
        key: '',
        baseURL: 'https://example.com/v1',
        model: '',
      }),
    ).toBeNull();
  });
});
