// The browser dev mode's analysis provider: deterministic, and it never touches the network. Each
// call appends the articles it received, as one array, to localStorage key fake.ai.calls, so tests
// can check exactly what would have been sent. Its reply goes through validateItems like a real one.
import {
  type AnalysisProvider,
  CLOUD_LIMITS,
  type Connection,
  CUSTOM_LIMITS,
  type PromptArticle,
  validateItems,
} from '../../core';

export const FAKE_CALLS_KEY = 'fake.ai.calls';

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
    async analyze(articles) {
      record(articles);
      const reply = articles.map(({ ref, title }) => ({
        ref,
        category: categoryOf(title),
        lang: 'en',
      }));
      const n = articles.length;
      return {
        ok: true,
        ...validateItems(
          reply,
          articles.map((article) => article.ref),
        ),
        usage: { input: 100 + 50 * n, output: 20 * n },
      };
    },
  };
}
