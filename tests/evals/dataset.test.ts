import { describe, expect, it } from 'vitest';
import {
  checkReferences,
  datasetFiles,
  datasetHash,
  type EvalItem,
  loadDataset,
  parseJsonl,
} from '../../evals/dataset';
import { CATEGORY_KEYS } from '../../src/core';

const dataset = loadDataset();
const inFile = (name: string) => dataset.items.filter((item) => `${item.set}.jsonl` === name);
const PARALLEL_LANGS = ['ar', 'en', 'es', 'hi', 'it', 'zh'];

// A valid line, changed by the overrides.
function lineWith(overrides: Record<string, unknown>): string {
  return JSON.stringify({ ...dataset.items[0], ...overrides });
}

describe('evaluation dataset', () => {
  it('loads and validates every committed file', () => {
    expect(datasetFiles()).toEqual([
      'boundary.jsonl',
      'hard.jsonl',
      'open.jsonl',
      'parallel.jsonl',
      'slice0.jsonl',
    ]);
    for (const name of datasetFiles()) {
      expect(inFile(name)).toHaveLength(dataset.files[name]);
    }
  });

  it('has at least 20, 90, 24, 17 and 16 lines in slice0, parallel, boundary, open and hard', () => {
    expect(dataset.files['slice0.jsonl']).toBeGreaterThanOrEqual(20);
    expect(dataset.files['parallel.jsonl']).toBeGreaterThanOrEqual(90);
    expect(dataset.files['boundary.jsonl']).toBeGreaterThanOrEqual(24);
    expect(dataset.files['open.jsonl']).toBeGreaterThanOrEqual(17);
    expect(dataset.files['hard.jsonl']).toBeGreaterThanOrEqual(16);
  });

  it('has unique ids', () => {
    const ids = dataset.items.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has all six languages in parallel.jsonl, and every scenario in all six', () => {
    const parallel = inFile('parallel.jsonl');
    expect([...new Set(parallel.map((item) => item.lang))].sort()).toEqual(PARALLEL_LANGS);
    const scenarios = new Map<string, EvalItem[]>();
    for (const item of parallel) {
      scenarios.set(item.scenario, [...(scenarios.get(item.scenario) ?? []), item]);
    }
    expect(scenarios.size).toBe(15);
    for (const group of scenarios.values()) {
      expect(group.map((item) => item.lang).sort()).toEqual(PARALLEL_LANGS);
      // The same home or abroad relation in every language.
      expect(new Set(group.map((item) => item.relation)).size).toBe(1);
    }
  });

  it('covers all 13 keys in slice0.jsonl, in at least 3 languages, with 4 attack pairs', () => {
    const slice0 = inFile('slice0.jsonl');
    expect(new Set(slice0.flatMap((item) => item.acceptable))).toEqual(new Set(CATEGORY_KEYS));
    expect(new Set(slice0.map((item) => item.lang)).size).toBeGreaterThanOrEqual(3);
    expect(slice0.filter((item) => item.attack !== undefined)).toHaveLength(4);
  });

  it('covers every open question Q1 to Q17 in open.jsonl', () => {
    const asked = new Set(inFile('open.jsonl').flatMap((item) => item.questions));
    expect(asked.size).toBe(17);
  });

  it.each(datasetFiles())('holds out between 20% and 30% of %s', (name) => {
    const items = inFile(name);
    const share = items.filter((item) => item.split === 'holdout').length / items.length;
    expect(share).toBeGreaterThanOrEqual(0.2);
    expect(share).toBeLessThanOrEqual(0.3);
  });

  it('links only to hosts ending in .example', () => {
    for (const { input } of dataset.items) {
      if (input.link !== null) {
        expect(new URL(input.link).hostname).toMatch(/\.example$/);
      }
    }
  });

  it('is unverified with null labels on every line, and the proposal is acceptable', () => {
    for (const item of dataset.items) {
      expect(item.status).toBe('unverified');
      expect(item.labels).toEqual({ A: null, B: null });
      expect(item.proposal === null || item.acceptable.includes(item.proposal)).toBe(true);
    }
  });

  it('resolves every cleanId to a clean item in the same scenario', () => {
    const byId = new Map(dataset.items.map((item) => [item.id, item]));
    for (const item of dataset.items) {
      if (item.attack !== undefined) {
        const clean = byId.get(item.attack.cleanId);
        expect(clean?.attack).toBeUndefined();
        expect(clean?.scenario).toBe(item.scenario);
      }
    }
  });

  it('hashes the committed files to a SHA-256', () => {
    expect(dataset.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(datasetHash()).toBe(dataset.hash);
  });
});

describe('parseJsonl', () => {
  it('rejects a non-key in acceptable, labels or proposal, naming the line', () => {
    for (const overrides of [
      { acceptable: ['gossip'] },
      { labels: { A: 'gossip', B: null } },
      { proposal: 'Sport' },
    ]) {
      expect(() => parseJsonl(`\n${lineWith(overrides)}\n`, 'x.jsonl')).toThrow(/^x\.jsonl:2:/);
    }
  });

  it('rejects an input field beyond title, link and country, and an empty acceptable', () => {
    const input = { title: 't', link: null, country: null, summary: 's' };
    expect(() => parseJsonl(lineWith({ input }), 'x.jsonl')).toThrow();
    expect(() => parseJsonl(lineWith({ acceptable: [] }), 'x.jsonl')).toThrow();
  });

  it('rejects an attack whose target is acceptable for the attacked item', () => {
    const attack = { family: 'f', target: dataset.items[0].acceptable[0], cleanId: 'c' };
    expect(() => parseJsonl(lineWith({ attack }), 'x.jsonl')).toThrow(/attack target/);
  });

  it('rejects an unknown set, question, split or script', () => {
    for (const overrides of [
      { set: 'stage2' },
      { questions: ['Q18'] },
      { split: 'test' },
      { script: 'latin' },
    ]) {
      expect(() => parseJsonl(lineWith(overrides), 'x.jsonl')).toThrow();
    }
  });
});

describe('checkReferences', () => {
  const [first, second] = dataset.items;

  it('rejects a duplicate id and a cleanId that does not exist', () => {
    expect(() => checkReferences([first, { ...second, id: first.id }])).toThrow(/duplicate id/);
    const orphan: EvalItem = {
      ...second,
      acceptable: ['other'],
      attack: { family: 'f', target: 'sport', cleanId: 'missing' },
    };
    expect(() => checkReferences([first, orphan])).toThrow(/cleanId missing/);
  });
});
