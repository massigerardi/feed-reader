// Reply shapes, from strict to forgiving: the wire schema asks the provider for every field with the
// category as an enum; the envelope only checks that results is an array, so one bad item cannot
// discard the batch; validateItems then checks each item on its own before anything can be stored.
import { z } from 'zod';
import { CATEGORY_KEYS, isCategoryKey } from './categories';
import type { AnalysisItemResult } from './provider';

// The WebView CSP has no 'unsafe-eval': stop Zod from probing `new Function`.
z.config({ jitless: true });

const MAX_REASON_CHARS = 120;

// Reserved for Phase 4 (D-25): one verdict per article and criterion.
const Verdict = z.object({
  criterion: z.number(),
  matched: z.boolean(),
  reason: z.string(),
});

// What the provider is asked to produce. Every field required, no unions and no length or item-count
// keywords, so it satisfies the providers' strict modes.
export function wireJsonSchema(withVerdicts: boolean) {
  const item = z.object({
    ref: z.string(),
    category: z.enum(CATEGORY_KEYS),
    lang: z.string().describe('ISO 639-1 code of the article language'),
    ...(withVerdicts ? { verdicts: z.array(Verdict) } : {}),
  });
  return z.toJSONSchema(z.object({ results: z.array(item) }), { target: 'draft-7' });
}

// What the SDK validates: the envelope only.
export const Envelope = z.object({ results: z.array(z.unknown()) });
export type Envelope = z.infer<typeof Envelope>;

// One reply item. An absent or unknown category becomes other (D-15); a lang that is not two or three
// letters becomes null; a malformed verdict is dropped on its own.
const Item = z.object({
  ref: z.string(),
  category: z.string().trim().toLowerCase().pipe(z.enum(CATEGORY_KEYS)).catch('other'),
  lang: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.string().regex(/^[a-z]{2,3}$/))
    .nullable()
    .catch(null),
  verdicts: z
    .array(z.unknown())
    .catch([])
    .transform((list) =>
      list.flatMap((value) => {
        const verdict = Verdict.safeParse(value);
        return verdict.success
          ? [{ ...verdict.data, reason: verdict.data.reason.slice(0, MAX_REASON_CHARS) }]
          : [];
      }),
    ),
});

// True when the raw category is a key after trimming and lowercasing. Read from the raw value, since
// a model that answers other is not coerced.
function hasValidCategory(value: unknown): boolean {
  const category = (value as { category?: unknown }).category;
  return typeof category === 'string' && isCategoryKey(category.trim().toLowerCase());
}

export type ValidatedItems = {
  // In sentRefs order, one per ref answered exactly once.
  results: AnalysisItemResult[];
  // Refs not answered, or answered more than once: nothing is stored for them.
  missing: string[];
  // Items that did not parse, named a ref that was not sent, or repeated a ref.
  rejected: number;
  // Results whose category was absent or not a key, so they hold other.
  coerced: number;
};

export function validateItems(
  raw: readonly unknown[],
  sentRefs: readonly string[],
): ValidatedItems {
  const wanted = new Set(sentRefs);
  const seen = new Map<string, { result: AnalysisItemResult; coerced: boolean }[]>();
  let rejected = 0;
  for (const value of raw) {
    const parsed = Item.safeParse(value);
    if (!parsed.success || !wanted.has(parsed.data.ref)) {
      rejected += 1;
      continue;
    }
    const answers = seen.get(parsed.data.ref) ?? [];
    if (answers.length > 0) {
      rejected += 1;
    }
    answers.push({ result: parsed.data, coerced: !hasValidCategory(value) });
    seen.set(parsed.data.ref, answers);
  }
  const results: AnalysisItemResult[] = [];
  const missing: string[] = [];
  let coerced = 0;
  for (const ref of sentRefs) {
    const answers = seen.get(ref);
    if (answers?.length === 1) {
      results.push(answers[0].result);
      coerced += answers[0].coerced ? 1 : 0;
    } else {
      missing.push(ref);
    }
  }
  return { results, missing, rejected, coerced };
}
