import { describe, expect, it } from 'vitest';
import {
  CLOUD_LIMITS,
  CUSTOM_LIMITS,
  estimateTokens,
  MAX_TITLE_CHARS,
  maxOutputTokensFor,
  type PromptArticle,
  planBatches,
  requestEstimate,
  SYSTEM_PROMPT,
  toPromptInput,
  userPrompt,
} from '../../../src/core';

const utf8Bytes = (text: string) => Buffer.byteLength(text, 'utf8');

const item = (ref: string, title: string, link?: string): PromptArticle => ({
  ref,
  title,
  ...(link !== undefined && { link }),
});

const cost = (article: PromptArticle) => estimateTokens(JSON.stringify(article));

describe('estimateTokens', () => {
  it.each([
    ['Latin', 'Local team wins the cup after extra time'],
    ['CJK', '東京で新しい鉄道路線が開業した'],
    ['Arabic', 'افتتاح خط سكة حديد جديد في المدينة'],
    ['Devanagari', 'शहर में नई रेल लाइन का उद्घाटन हुआ'],
    ['empty', ''],
  ])('is the UTF-8 byte length divided by 3, rounded up, for %s text', (_, text) => {
    expect(estimateTokens(text)).toBe(Math.ceil(utf8Bytes(text) / 3));
  });

  it('counts a CJK character as one token and Latin as a third', () => {
    expect(estimateTokens('東京')).toBe(2);
    expect(estimateTokens('abcd')).toBe(2);
  });
});

describe('planBatches', () => {
  it('closes a batch at the item limit', () => {
    const articles = Array.from({ length: 45 }, (_, i) => item(`r${i}`, `Title ${i}`));
    const batches = planBatches(articles, CLOUD_LIMITS);
    expect(batches.map((batch) => batch.length)).toEqual([20, 20, 5]);
  });

  it('closes a batch before the item that would pass the input-token limit', () => {
    const articles = ['a', 'b', 'c', 'd'].map((ref) => item(ref, 'x'.repeat(30)));
    const each = cost(articles[0]);
    const batches = planBatches(articles, { maxItems: 20, maxInputTokens: each * 2 + 1 });
    expect(batches.map((batch) => batch.map((article) => article.ref))).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    // Exactly at the limit still fits.
    expect(planBatches(articles, { maxItems: 20, maxInputTokens: each * 2 })).toHaveLength(2);
  });

  it.each([
    ['Latin', 'Local team wins the cup after extra time, fans '],
    ['Arabic', 'افتتاح خط سكة حديد جديد في المدينة '],
    ['Devanagari', 'शहर में नई रेल लाइन का उद्घाटन हुआ '],
  ])('keeps every %s batch within both limits under CUSTOM_LIMITS', (_, words) => {
    const articles = Array.from({ length: 30 }, (_, i) => ({
      ref: `r${i}`,
      ...toPromptInput({
        title: words.repeat(10),
        link: `https://example.com/${i}`,
        country: 'IN',
      }),
    }));
    const batches = planBatches(articles, CUSTOM_LIMITS);
    for (const batch of batches) {
      expect(batch.length).toBeLessThanOrEqual(CUSTOM_LIMITS.maxItems);
      expect(batch.reduce((sum, article) => sum + cost(article), 0)).toBeLessThanOrEqual(
        CUSTOM_LIMITS.maxInputTokens,
      );
    }
    expect(batches.flat()).toEqual(articles);
  });

  it('gives batches smaller than 20 for full-length CJK titles under CLOUD_LIMITS', () => {
    const title = '東京で新しい鉄道路線が開業した'.repeat(30).slice(0, MAX_TITLE_CHARS);
    const articles = Array.from({ length: 40 }, (_, i) => ({
      ref: `r${i}`,
      ...toPromptInput({
        title,
        // promptLink sends the slug decoded, 3 bytes per character.
        link: `https://news.example.jp/${i}/${encodeURIComponent(title.slice(0, 120))}`,
        country: 'JP',
      }),
    }));
    expect(Array.from(articles[0].title)).toHaveLength(MAX_TITLE_CHARS);
    const batches = planBatches(articles, CLOUD_LIMITS);
    expect(batches.length).toBeGreaterThan(2);
    for (const batch of batches) {
      expect(batch.length).toBeLessThan(CLOUD_LIMITS.maxItems);
      expect(batch.reduce((sum, article) => sum + cost(article), 0)).toBeLessThanOrEqual(
        CLOUD_LIMITS.maxInputTokens,
      );
    }
    expect(batches.flat()).toEqual(articles);
  });

  it('puts an item above the token limit alone in its own batch', () => {
    const limits = { maxItems: 20, maxInputTokens: 100 };
    const huge = item('huge', 'x'.repeat(1_000));
    const articles = [item('a', 'small'), huge, item('b', 'small'), item('c', 'small')];
    expect(cost(huge)).toBeGreaterThan(limits.maxInputTokens);
    expect(planBatches(articles, limits).map((batch) => batch.map((a) => a.ref))).toEqual([
      ['a'],
      ['huge'],
      ['b', 'c'],
    ]);
    expect(planBatches([huge], limits)).toEqual([[huge]]);
  });

  it('never drops or reorders an item, and makes no batch from nothing', () => {
    const articles = Array.from({ length: 57 }, (_, i) =>
      item(
        `r${i}`,
        'word '.repeat(i % 9 === 0 ? 400 : i),
        i % 2 === 0 ? `https://e.com/${i}` : undefined,
      ),
    );
    for (const limits of [CLOUD_LIMITS, CUSTOM_LIMITS, { maxItems: 1, maxInputTokens: 1 }]) {
      const batches = planBatches(articles, limits);
      expect(batches.flat()).toEqual(articles);
      expect(batches.every((batch) => batch.length > 0)).toBe(true);
    }
    expect(planBatches([], CLOUD_LIMITS)).toEqual([]);
  });
});

describe('maxOutputTokensFor', () => {
  it('allows 200 tokens for the envelope and 60 per article', () => {
    expect(maxOutputTokensFor(1)).toBe(260);
    expect(maxOutputTokensFor(CLOUD_LIMITS.maxItems)).toBe(1_400);
    expect(maxOutputTokensFor(CUSTOM_LIMITS.maxItems)).toBe(680);
  });
});

describe('requestEstimate', () => {
  it('books the whole prompt, the most the reply may take and the headroom', () => {
    const prompts = [
      item('r1', 'Local team wins the cup'),
      item('r2', '東京で新しい鉄道路線', 'https://e.com/2'),
    ];
    const prompt = estimateTokens(SYSTEM_PROMPT + userPrompt(prompts));
    expect(requestEstimate(prompts, 0)).toBe(prompt + maxOutputTokensFor(2));
    expect(requestEstimate(prompts, 4_000)).toBe(prompt + maxOutputTokensFor(2) + 4_000);
    expect(Number.isInteger(requestEstimate(prompts, 0))).toBe(true);
  });

  it('is the system prompt and the envelope for one made-up article', () => {
    const prompts = [item('ab12cd34', 'Connection test')];
    expect(requestEstimate(prompts, 0)).toBe(
      Math.ceil(utf8Bytes(SYSTEM_PROMPT + userPrompt(prompts)) / 3) + 260,
    );
  });
});
