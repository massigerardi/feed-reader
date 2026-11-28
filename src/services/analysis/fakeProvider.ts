// The browser dev mode's analysis provider: deterministic, and it never touches the network. Each
// call appends the articles it received, as one array, to localStorage key fake.ai.calls, so tests
// can check exactly what would have been sent. Its reply goes through validateItems like a real one.
// localStorage key fake.ai.mode, read on every call, makes it fail as a real provider would, with
// the billed flag that provider would report (D-27).
import {
  type AnalysisProvider,
  type BatchOutcome,
  CLOUD_LIMITS,
  type Connection,
  CUSTOM_LIMITS,
  type FailureKind,
  type PromptArticle,
  validateItems,
} from '../../core';

export const FAKE_CALLS_KEY = 'fake.ai.calls';
export const FAKE_MODE_KEY = 'fake.ai.mode';

// The failure each mode answers with, and whether it was billed: a request the provider refused
// before running the model (401, 402, 400, 429, 5xx, a redirect, no connection) is not; a timeout
// may have been, and a refusal or an unusable reply was.
const FAILURES = {
  auth: { kind: 'auth', billed: false },
  quota: { kind: 'quota', billed: false },
  'rate-limit': { kind: 'rate-limit', billed: false, retryAfterMs: 120_000 },
  'bad-request': { kind: 'bad-request', billed: false },
  redirect: { kind: 'redirect', billed: false },
  network: { kind: 'network', billed: false },
  timeout: { kind: 'timeout', billed: true },
  server: { kind: 'server', billed: false },
  refused: { kind: 'refused', billed: true },
} satisfies Record<string, { kind: FailureKind; billed: boolean; retryAfterMs?: number }>;

// ok answers every article; unusable answers none; slow answers after SLOW_MS; expensive answers
// with a large token count.
const MODES = ['ok', 'unusable', 'slow', 'expensive', ...Object.keys(FAILURES)] as const;
export type FakeMode = 'ok' | 'unusable' | 'slow' | 'expensive' | keyof typeof FAILURES;

export const SLOW_MS = 1500;

export function fakeMode(): FakeMode {
  const stored = localStorage.getItem(FAKE_MODE_KEY);
  return (MODES as readonly (string | null)[]).includes(stored) ? (stored as FakeMode) : 'ok';
}

// The first rule whose word is in the title gives the category; else other.
const RULES: [category: string, words: string[]][] = [
  ['sport', ['cup', 'match', 'football']],
  ['politics', ['council', 'election', 'government', 'parliament']],
  ['tech', ['chip', 'software', 'phone', 'app']],
];

function categoryOf(title: string): string {
  const words = new Set(title.toLowerCase().split(/[^\p{L}\p{N}]+/u));
  return RULES.find(([, keys]) => keys.some((word) => words.has(word)))?.[0] ?? 'other';
}

function record(articles: readonly PromptArticle[]): void {
  let calls: unknown[] = [];
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(FAKE_CALLS_KEY) ?? '[]');
    calls = Array.isArray(stored) ? stored : [];
  } catch {
    // A malformed record starts over.
  }
  calls.push(articles);
  localStorage.setItem(FAKE_CALLS_KEY, JSON.stringify(calls));
}

export function createFakeProvider(connection: Connection): AnalysisProvider {
  return {
    id: connection.kind,
    modelId: connection.model,
    limits: connection.kind === 'compatible' ? CUSTOM_LIMITS : CLOUD_LIMITS,
    outputHeadroom: 0,
    async analyze(articles): Promise<BatchOutcome> {
      const mode = fakeMode();
      record(articles);
      const n = articles.length;
      if (mode in FAILURES) {
        const failure: { kind: FailureKind; billed: boolean; retryAfterMs?: number } =
          FAILURES[mode as keyof typeof FAILURES];
        return {
          ok: false,
          ...failure,
          // A billed refusal reports its count; a timed-out request never gets one back, so its
          // booking stays counted as an estimate.
          usage: failure.billed && mode !== 'timeout' ? { input: 100 + 50 * n, output: 0 } : null,
        };
      }
      if (mode === 'slow') {
        await new Promise((resolve) => setTimeout(resolve, SLOW_MS));
      }
      const reply =
        mode === 'unusable'
          ? []
          : articles.map(({ ref, title }) => ({ ref, category: categoryOf(title), lang: 'en' }));
      return {
        ok: true,
        ...validateItems(
          reply,
          articles.map((article) => article.ref),
        ),
        usage:
          mode === 'expensive'
            ? { input: 100_000 * n, output: 20_000 * n }
            : { input: 100 + 50 * n, output: 20 * n },
      };
    },
  };
}
