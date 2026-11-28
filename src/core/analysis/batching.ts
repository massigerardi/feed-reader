// How pending articles are cut into requests: by the provider's item limit and its input-token limit,
// with a deliberately pessimistic token estimate. Nothing is dropped or reordered.
import type { PromptArticle } from './payload';
import { SYSTEM_PROMPT, userPrompt } from './prompts';
import type { BatchLimits } from './provider';

// UTF-8 bytes / 3, rounded up: high for Latin text, close to 1 token per character for CJK.
export function estimateTokens(text: string): number {
  return Math.ceil(new TextEncoder().encode(text).length / 3);
}

// The output tokens a reply for `items` articles may take: one short JSON entry each, plus the
// envelope. Models that reason get their headroom on top.
export function maxOutputTokensFor(items: number): number {
  return 200 + 60 * items;
}

// The tokens one request is booked at before it is sent (SET-05): the whole prompt by the estimate,
// plus the most its reply may take and the model's headroom.
export function requestEstimate(prompts: readonly PromptArticle[], outputHeadroom: number): number {
  return (
    estimateTokens(SYSTEM_PROMPT + userPrompt(prompts)) +
    maxOutputTokensFor(prompts.length) +
    outputHeadroom
  );
}

// Walks the articles in order. A batch closes at maxItems, or before the item that would take it past
// maxInputTokens; an item over the limit by itself forms its own batch.
export function planBatches(
  articles: readonly PromptArticle[],
  limits: BatchLimits,
): PromptArticle[][] {
  const batches: PromptArticle[][] = [];
  let current: PromptArticle[] = [];
  let tokens = 0;
  for (const article of articles) {
    const cost = estimateTokens(JSON.stringify(article));
    if (
      current.length > 0 &&
      (current.length >= limits.maxItems || tokens + cost > limits.maxInputTokens)
    ) {
      batches.push(current);
      current = [];
      tokens = 0;
    }
    current.push(article);
    tokens += cost;
  }
  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}
