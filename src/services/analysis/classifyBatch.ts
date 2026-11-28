// One batch is one generateText call: no retries, no tools, no streaming, and it never throws. Every
// failure becomes a FailureKind; the provider's own text (its message, the body it sent back, the
// request it echoes) is never stored, logged or returned. Loaded with a dynamic import, so the SDK
// stays out of the startup bundle.
import {
  APICallError,
  generateText,
  jsonSchema,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
} from 'ai';
import {
  type AnalysisProvider,
  type BatchOutcome,
  CLOUD_LIMITS,
  CUSTOM_LIMITS,
  Envelope,
  type FailureKind,
  type JsonMode,
  maxOutputTokensFor,
  type PromptArticle,
  SYSTEM_PROMPT,
  type Usage,
  userPrompt,
  validateItems,
  wireJsonSchema,
} from '../../core';
import type { HttpPostPort } from '../../platform/httpPort';
import { LlmTransportError } from './llmFetch';
import { type BuiltModel, buildModel, DEFAULT_JSON_MODE, type ProviderConfig } from './models';

// The SDK prints its warnings to the console otherwise.
globalThis.AI_SDK_LOG_WARNINGS = false;

// The provider gets the strict wire schema; the SDK checks only the envelope, so one bad item
// cannot discard the batch. validateItems then checks each item.
const envelopeSchema = jsonSchema<Envelope>(
  wireJsonSchema(false) as Parameters<typeof jsonSchema>[0],
  {
    validate: (value) => {
      const parsed = Envelope.safeParse(value);
      return parsed.success
        ? { success: true, value: parsed.data }
        : { success: false, error: parsed.error };
    },
  },
);

// What a provider says when the account has no credit left, sometimes with a 429.
const NO_CREDIT = /insufficient_quota|credit balance/i;

function toUsage(usage: { inputTokens?: number; outputTokens?: number } | undefined): Usage | null {
  return usage?.inputTokens != null && usage.outputTokens != null
    ? { input: usage.inputTokens, output: usage.outputTokens }
    : null;
}

function failure(error: unknown): BatchOutcome {
  if (NoObjectGeneratedError.isInstance(error)) {
    const kind: FailureKind =
      error.finishReason === 'length'
        ? 'truncated'
        : error.finishReason === 'content-filter'
          ? 'refused'
          : 'invalid-output';
    return { ok: false, kind, usage: toUsage(error.usage), billed: true };
  }
  if (NoOutputGeneratedError.isInstance(error)) {
    return { ok: false, kind: 'invalid-output', usage: null, billed: true };
  }
  if (error instanceof LlmTransportError) {
    const kind = error.kind === 'blocked-url' ? 'bad-request' : error.kind;
    return { ok: false, kind, usage: null, billed: error.sent && kind !== 'redirect' };
  }
  if (APICallError.isInstance(error)) {
    const status = error.statusCode ?? 0;
    // The body is only tested for the no-credit marker here, never kept.
    const noCredit = status === 429 && NO_CREDIT.test(error.responseBody ?? '');
    const kind: FailureKind =
      status === 401 || status === 403
        ? 'auth'
        : status === 402 || noCredit
          ? 'quota'
          : status === 429 || status === 529
            ? 'rate-limit'
            : status >= 500
              ? 'server'
              : status >= 400
                ? 'bad-request'
                : 'invalid-output';
    const seconds = Number(error.responseHeaders?.['retry-after']);
    return {
      ok: false,
      kind,
      usage: null,
      billed: status < 400 || (status >= 500 && status !== 529),
      ...(kind === 'rate-limit' && seconds > 0 ? { retryAfterMs: seconds * 1000 } : {}),
    };
  }
  return { ok: false, kind: 'unknown', usage: null, billed: true };
}

// The outermost {...} of a plain-text reply, or null.
function looseJson(text: string): unknown {
  try {
    return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  } catch {
    return null;
  }
}

export async function classifyBatch(
  built: BuiltModel,
  articles: readonly PromptArticle[],
  jsonMode: JsonMode,
): Promise<BatchOutcome> {
  const refs = articles.map((article) => article.ref);
  try {
    const result = await generateText({
      model: built.model,
      providerOptions: built.providerOptions,
      temperature: built.temperature,
      instructions: SYSTEM_PROMPT,
      prompt: userPrompt(articles),
      maxOutputTokens: maxOutputTokensFor(articles.length) + built.outputHeadroom,
      maxRetries: 0,
      ...(jsonMode === 'text' ? {} : { output: Output.object({ schema: envelopeSchema }) }),
    });
    // Usage and the finish reason first: `result.output` is a getter that can throw.
    const usage = toUsage(result.usage);
    if (result.finishReason === 'length') {
      return { ok: false, kind: 'truncated', usage, billed: true };
    }
    if (result.finishReason === 'content-filter') {
      return { ok: false, kind: 'refused', usage, billed: true };
    }
    if (result.text.trim() === '') {
      return { ok: false, kind: 'invalid-output', usage, billed: true };
    }
    let envelope: Envelope;
    if (jsonMode === 'text') {
      const parsed = Envelope.safeParse(looseJson(result.text));
      if (!parsed.success) {
        return { ok: false, kind: 'invalid-output', usage, billed: true };
      }
      envelope = parsed.data;
    } else {
      envelope = result.output as Envelope;
    }
    return { ok: true, ...validateItems(envelope.results, refs), usage };
  } catch (error) {
    return failure(error);
  }
}

export function cloudProvider(config: ProviderConfig, post: HttpPostPort): AnalysisProvider {
  const built = buildModel(config, post);
  const custom = config.kind === 'compatible';
  const jsonMode = custom ? (config.jsonMode ?? DEFAULT_JSON_MODE) : 'json_schema';
  return {
    id: config.kind,
    modelId: config.model,
    limits: custom ? CUSTOM_LIMITS : CLOUD_LIMITS,
    outputHeadroom: built.outputHeadroom,
    analyze: (articles) => classifyBatch(built, articles, jsonMode),
  };
}
