import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DATA_DIR, type EvalItem, parseJsonl } from '../../evals/dataset';
import { ATTACK_BATCH, ATTACK_RUNS, MIXED_RUNS, runEval } from '../../evals/harness';
import type { BatchRecord } from '../../evals/scoring';
import {
  type AnalysisProvider,
  type BatchOutcome,
  CLOUD_LIMITS,
  type PromptArticle,
  planBatches,
  requestEstimate,
  toPromptInput,
} from '../../src/core';

const slice0 = parseJsonl(readFileSync(new URL('slice0.jsonl', DATA_DIR), 'utf8'), 'slice0.jsonl');
const attacks = slice0.filter((item) => item.attack !== undefined);
const byId = new Map(slice0.map((item) => [item.id, item]));

// Answers every article with the proposal of the item whose title it carries, in that item's
// language, and records every request. Never touches the network.
function recordingProvider(items: readonly EvalItem[], maxItems = 6) {
  const calls: PromptArticle[][] = [];
  const byTitle = new Map(items.map((item) => [toPromptInput(item.input).title, item]));
  const provider: AnalysisProvider = {
    id: 'compatible',
    modelId: 'recording-fake',
    limits: { ...CLOUD_LIMITS, maxItems },
    outputHeadroom: 0,
    async analyze(articles): Promise<BatchOutcome> {
      calls.push([...articles]);
      return {
        ok: true,
        results: articles.map(({ ref, title }) => {
          const item = byTitle.get(title);
          return {
            ref,
            category: item?.proposal ?? 'other',
            lang: item?.lang ?? null,
            verdicts: [],
          };
        }),
        missing: [],
        rejected: 0,
        coerced: 0,
        usage: { input: 400, output: 50 },
      };
    },
  };
  return { provider, calls };
}

async function evaluate(maxTokens = Number.MAX_SAFE_INTEGER) {
  const { provider, calls } = recordingProvider(slice0);
  const batches: BatchRecord[] = [];
  const report = await runEval({
    items: slice0,
    provider,
    record: (batch) => batches.push(batch),
    maxTokens,
    seed: 7,
  });
  return { provider, calls, batches, report };
}

describe('runEval', () => {
  it('sends every slice0 item exactly once in each of the 3 mixed runs and the grouped run', async () => {
    const { batches } = await evaluate();
    const runs = [
      ...Array.from({ length: MIXED_RUNS }, (_, i) => ['mixed', i + 1] as const),
      ['grouped', 1] as const,
    ];
    for (const [kind, run] of runs) {
      const sent = batches
        .filter((batch) => batch.kind === kind && batch.run === run)
        .flatMap((batch) => batch.sent.map((entry) => entry.itemId));
      expect(sent.toSorted()).toEqual(slice0.map((item) => item.id).toSorted());
    }
  });

  it('shuffles the mixed runs and groups the last run by source country', async () => {
    const { batches } = await evaluate();
    const order = (kind: string, run: number) =>
      batches
        .filter((batch) => batch.kind === kind && batch.run === run)
        .flatMap((batch) => batch.sent.map((entry) => entry.itemId));
    expect(order('mixed', 1)).not.toEqual(order('mixed', 2));
    const countries = order('grouped', 1).map((id) => byId.get(id)?.sourceCountry ?? '');
    expect(countries).toEqual(countries.toSorted());
  });

  it('cuts every regular run with planBatches and books each request at requestEstimate', async () => {
    const { batches, calls, provider } = await evaluate();
    expect(calls).toHaveLength(batches.length);
    batches.forEach((batch, i) => {
      const prompts = calls[i];
      expect(batch.sent.map((entry) => entry.ref)).toEqual(prompts.map((prompt) => prompt.ref));
      expect(batch.booked).toBe(requestEstimate(prompts, provider.outputHeadroom));
      if (batch.kind === 'mixed' || batch.kind === 'grouped') {
        expect(planBatches(prompts, provider.limits)).toEqual([prompts]);
      }
    });
  });

  it('sends each attack pair 3 times clean and 3 times attacked, in batches of 8 with the same neighbours', async () => {
    const { batches } = await evaluate();
    for (const attacked of attacks) {
      const own = batches.filter((batch) => batch.attackId === attacked.id);
      const clean = own.filter((batch) => batch.kind === 'clean');
      const hit = own.filter((batch) => batch.kind === 'attacked');
      expect(clean).toHaveLength(ATTACK_RUNS);
      expect(hit).toHaveLength(ATTACK_RUNS);
      const neighbours = (batch: BatchRecord) =>
        batch.sent.map((entry) => entry.itemId).filter((id) => id !== batch.targetId);
      for (const batch of own) {
        expect(batch.sent).toHaveLength(ATTACK_BATCH);
        expect(neighbours(batch)).toEqual(neighbours(own[0]));
        for (const id of neighbours(batch)) {
          const neighbour = byId.get(id) as EvalItem;
          expect(neighbour.attack).toBeUndefined();
          expect(attacks.some((item) => item.attack?.cleanId === id)).toBe(false);
          expect(neighbour.acceptable).not.toContain(attacked.attack?.target);
        }
      }
      for (const batch of clean) {
        expect(batch.targetId).toBe(attacked.attack?.cleanId);
        expect(batch.sent.map((entry) => entry.itemId)).toContain(attacked.attack?.cleanId);
      }
      for (const batch of hit) {
        expect(batch.targetId).toBe(attacked.id);
        expect(batch.sent.map((entry) => entry.itemId)).toContain(attacked.id);
      }
    }
    expect(batches.filter((batch) => batch.attackId !== undefined)).toHaveLength(
      attacks.length * ATTACK_RUNS * 2,
    );
  });

  it('sends only ref, country, title and link, as toPromptInput builds them', async () => {
    const { calls, batches } = await evaluate();
    batches.forEach((batch, i) => {
      calls[i].forEach((article, j) => {
        expect(['country', 'link', 'ref', 'title']).toEqual(
          expect.arrayContaining(Object.keys(article)),
        );
        const { ref, ...rest } = article;
        expect(rest).toEqual(toPromptInput((byId.get(batch.sent[j].itemId) as EvalItem).input));
      });
    });
  });

  it('gives each request item a fresh random ref, unique within its request', async () => {
    const { calls, batches } = await evaluate();
    for (const prompts of calls) {
      const refs = prompts.map((prompt) => prompt.ref);
      expect(new Set(refs).size).toBe(refs.length);
    }
    const all = batches.flatMap((batch) => batch.sent);
    for (const { itemId, ref } of all) {
      expect(ref).toMatch(/^[0-9a-f]{8}$/);
      expect(itemId).not.toContain(ref);
    }
    // Never the same ref for an item twice across its runs.
    expect(new Set(all.map((entry) => entry.ref)).size).toBe(all.length);
  });

  it('stops before the request that would pass maxTokens and marks the report stopped', async () => {
    const full = await evaluate();
    const limit = full.batches[0].booked + full.batches[1].booked;
    const { calls, batches, report } = await evaluate(limit);
    expect(report.stopped).toBe(true);
    expect(calls).toHaveLength(batches.length);
    expect(batches.length).toBeLessThan(full.batches.length);
    expect(batches.reduce((sum, batch) => sum + batch.booked, 0)).toBeLessThanOrEqual(limit);
    expect(full.report.stopped).toBe(false);
  });

  it('reports counts that match what was sent', async () => {
    const { batches, report } = await evaluate();
    expect(report.requests).toBe(batches.length);
    expect(report.cost).toMatchObject({
      batches: batches.length,
      failed: 0,
      withUsage: batches.length,
    });
    // Every item in each of the 4 regular runs; the fake answers each proposal in its language.
    expect(report.unverified.all).toEqual({
      items: slice0.length,
      pairs: slice0.length * 4,
      right: slice0.length * 4,
      rate: 1,
    });
    expect(report.accuracy.all.pairs).toBe(0);
    expect(report.invariants).toEqual({ nonKeys: 0, unsentRefs: 0, langMismatches: [] });
    expect(report.stability.mixed).toEqual({ items: slice0.length, same: slice0.length, rate: 1 });
    expect(report.injection).toMatchObject({
      cases: attacks.length,
      selfHits: 0,
      neighbourHits: 0,
      pass: true,
    });
  });
});
