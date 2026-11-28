// The provider factories, each bound to the user's key and a fetch pinned to the connection's origin.
// With classifyBatch.ts, the only importer of the AI SDK. Never the pre-built `anthropic` / `openai`
// exports (they read environment variables and the global fetch) and never `gateway`.
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { extractJsonMiddleware, type generateText, wrapLanguageModel } from 'ai';
import type { JsonMode } from '../../core';
import type { HttpPostPort } from '../../platform/httpPort';
import { DEFAULT_MODELS, PROVIDER_ORIGINS } from './connection';
import { createLlmFetch } from './llmFetch';

type CallOptions = Parameters<typeof generateText>[0];

// A compatible connection with no stored mode is asked for a JSON schema.
export const DEFAULT_JSON_MODE: JsonMode = 'json_schema';

export type ProviderConfig =
  | { kind: 'anthropic' | 'openai'; apiKey: string; model: string }
  | {
      kind: 'compatible';
      // Null for a keyless server.
      apiKey: string | null;
      model: string;
      // Already passed checkBaseUrl.
      baseURL: string;
      jsonMode?: JsonMode;
    };

export type BuiltModel = {
  // Never a string: a string model id is routed through AI Gateway.
  model: Exclude<CallOptions['model'], string>;
  providerOptions?: CallOptions['providerOptions'];
  temperature?: number;
  // Extra output tokens for models whose reasoning counts against maxOutputTokens.
  outputHeadroom: number;
};

const OTHER_MODEL_HEADROOM = 4_000;
const NAMED_READ_TIMEOUT_MS = 60_000;
// Local models can take minutes on the first call.
const COMPATIBLE_READ_TIMEOUT_MS = 180_000;

export function buildModel(config: ProviderConfig, post: HttpPostPort): BuiltModel {
  const isDefault = config.kind !== 'compatible' && config.model === DEFAULT_MODELS[config.kind];
  const outputHeadroom = isDefault ? 0 : OTHER_MODEL_HEADROOM;
  switch (config.kind) {
    case 'anthropic': {
      const provider = createAnthropic({
        apiKey: config.apiKey,
        fetch: createLlmFetch(PROVIDER_ORIGINS.anthropic, NAMED_READ_TIMEOUT_MS, post),
      });
      return {
        model: provider(config.model),
        providerOptions: isDefault
          ? { anthropic: { thinking: { type: 'disabled' }, effort: 'low' } }
          : undefined,
        outputHeadroom,
      };
    }
    case 'openai': {
      const provider = createOpenAI({
        apiKey: config.apiKey,
        fetch: createLlmFetch(PROVIDER_ORIGINS.openai, NAMED_READ_TIMEOUT_MS, post),
      });
      return {
        model: provider.responses(config.model),
        // Allowed on the default model only, because its reasoning effort is none.
        temperature: isDefault ? 0 : undefined,
        providerOptions: {
          openai: {
            // Otherwise OpenAI keeps the response, article titles included.
            store: false,
            ...(isDefault ? { reasoningEffort: 'none' } : {}),
          },
        },
        outputHeadroom,
      };
    }
    case 'compatible': {
      const provider = createOpenAICompatible({
        name: 'custom',
        baseURL: config.baseURL,
        apiKey: config.apiKey ?? undefined,
        fetch: createLlmFetch(new URL(config.baseURL).origin, COMPATIBLE_READ_TIMEOUT_MS, post),
        supportsStructuredOutputs: (config.jsonMode ?? DEFAULT_JSON_MODE) === 'json_schema',
      });
      return {
        // Strips the ```json fences many open models add.
        model: wrapLanguageModel({
          model: provider.chatModel(config.model),
          middleware: extractJsonMiddleware(),
        }),
        temperature: 0,
        outputHeadroom,
      };
    }
  }
}
