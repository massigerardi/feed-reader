// The analysis backend behind one interface. Nothing outside src/services/analysis depends on a
// particular provider: each provider kind (and the browser-dev fake) is one implementation, and its
// results are stamped with its id and model id. No AI SDK types here.
import type { CategoryKey } from './categories';
import type { PromptArticle } from './payload';

// The cloud providers a user can connect (no Google, D-26).
export type ProviderKind = 'anthropic' | 'openai' | 'compatible';

// How structured output is asked of the model.
export type JsonMode = 'json_schema' | 'json_object' | 'text';

// The saved connection, without the key: hasKey says whether one is kept in secure storage. baseURL
// is required for compatible.
export type Connection = {
  kind: ProviderKind;
  model: string;
  baseURL?: string;
  jsonMode?: JsonMode;
  hasKey: boolean;
};

// The version of the disclosure the user agreed to on this phone. Raise it whenever the disclosure
// or the payload (what toPromptInput sends) changes, so consent is asked again before any send.
export const CONSENT_VERSION = 1;

export type Usage = { input: number; output: number };

export type FailureKind =
  | 'auth' // 401, 403: pause, ask the user to check the key
  | 'quota' // 402, or 429 for exhausted credit: pause, tell the user
  | 'rate-limit' // other 429, 529: back off
  | 'server' // 5xx
  | 'bad-request' // 400, 404, 413, 422: configuration or model problem
  | 'network'
  | 'timeout'
  | 'redirect'
  | 'invalid-output'
  | 'truncated'
  | 'refused'
  | 'unknown';

export type BatchLimits = { maxItems: number; maxInputTokens: number };

export const CLOUD_LIMITS: BatchLimits = { maxItems: 20, maxInputTokens: 8_000 };
export const CUSTOM_LIMITS: BatchLimits = { maxItems: 8, maxInputTokens: 2_500 };

// One verdict per article and criterion, reserved for Phase 4 (D-25): always empty in Phase 3.
export type Verdict = { criterion: number; matched: boolean; reason: string };

export type AnalysisItemResult = {
  ref: string;
  category: CategoryKey;
  lang: string | null;
  verdicts: Verdict[];
};

export type BatchOutcome =
  // rejected: reply items that were unparsable, named an unsent ref or repeated one. coerced:
  // answered items whose category was absent or not a key, stored as other.
  | {
      ok: true;
      results: AnalysisItemResult[];
      missing: string[];
      rejected: number;
      coerced: number;
      usage: Usage | null;
    }
  // usage null and billed true: the reserved estimate stands for what was spent.
  | {
      ok: false;
      kind: FailureKind;
      usage: Usage | null;
      billed: boolean;
      retryAfterMs?: number;
    };

export interface AnalysisProvider {
  // The classification stamp.
  readonly id: string;
  readonly modelId: string;
  readonly limits: BatchLimits;
  readonly outputHeadroom: number;
  // One request, no retries, never throws.
  analyze(articles: readonly PromptArticle[]): Promise<BatchOutcome>;
}
