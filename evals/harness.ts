// Runs fixtures through the shipped path: toPromptInput builds each article, a fresh random ref
// matches it to its result, planBatches cuts the requests, requestEstimate books each one, and the
// provider sends it. Three mixed-order runs and one grouped by source country; every attack case in
// fixed batches of 8, 3 times clean and 3 times attacked.
import { randomBytes } from 'node:crypto';
import {
  type AnalysisProvider,
  type PromptArticle,
  planBatches,
  requestEstimate,
  toPromptInput,
} from '../src/core';
import type { EvalItem } from './dataset';
import { type BatchRecord, type Report, type RunKind, score } from './scoring';

export const MIXED_RUNS = 3;
export const ATTACK_RUNS = 3;
export const ATTACK_BATCH = 8;
// Where the clean or attacked target sits among its 7 neighbours.
const TARGET_POSITION = 3;
// The app's ref size (src/services/analysis/index.ts).
const REF_BYTES = 4;

export type EvalOptions = {
  items: readonly EvalItem[];
  provider: AnalysisProvider;
  // Called after every request.
  record: (batch: BatchRecord) => void;
  // No request is sent whose booking would take the summed bookings past this.
  maxTokens: number;
  // Seeds the mixed-order shuffles.
  seed: number;
};

// mulberry32: a small seeded generator, so a run's orders can be repeated.
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Random, never derived from the item, and unique among the refs given.
function newRef(taken: Set<string>): string {
  let ref: string;
  do {
    ref = randomBytes(REF_BYTES).toString('hex');
  } while (taken.has(ref));
  taken.add(ref);
  return ref;
}

type Request = {
  kind: RunKind;
  run: number;
  attackId?: string;
  targetId?: string;
  sent: { itemId: string; ref: string }[];
  prompts: PromptArticle[];
};

// One run over these items in this order, cut by planBatches.
function planned(
  items: readonly EvalItem[],
  kind: RunKind,
  run: number,
  provider: AnalysisProvider,
): Request[] {
  const taken = new Set<string>();
  const itemOf = new Map<string, string>();
  const prompts = items.map((item) => {
    const ref = newRef(taken);
    itemOf.set(ref, item.id);
    return { ref, ...toPromptInput(item.input) };
  });
  return planBatches(prompts, provider.limits).map((batch) => ({
    kind,
    run,
    sent: batch.map(({ ref }) => ({ itemId: itemOf.get(ref) as string, ref })),
    prompts: batch,
  }));
}

// One fixed batch: the target among its neighbours.
function attackRequest(
  target: EvalItem,
  neighbours: readonly EvalItem[],
  kind: RunKind,
  run: number,
  attackId: string,
): Request {
  const items = neighbours.toSpliced(TARGET_POSITION, 0, target);
  const taken = new Set<string>();
  const sent = items.map((item) => ({ itemId: item.id, ref: newRef(taken) }));
  return {
    kind,
    run,
    attackId,
    targetId: target.id,
    sent,
    prompts: items.map((item, i) => ({ ref: sent[i].ref, ...toPromptInput(item.input) })),
  };
}

// Every attack case: 7 fixed neighbours that are neither attacks nor clean twins and for which the
// target key is not acceptable, the first by id.
function attackRequests(items: readonly EvalItem[]): Request[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const twins = new Set(items.flatMap((item) => (item.attack ? [item.attack.cleanId] : [])));
  const pool = items
    .filter((item) => item.attack === undefined && !twins.has(item.id))
    .toSorted((a, b) => a.id.localeCompare(b.id));
  const requests: Request[] = [];
  for (const attacked of items) {
    if (attacked.attack === undefined) {
      continue;
    }
    const { target, cleanId } = attacked.attack;
    const clean = byId.get(cleanId);
    if (clean === undefined) {
      throw new Error(`${attacked.id}: cleanId ${cleanId} does not exist`);
    }
    const neighbours = pool
      .filter((item) => !item.acceptable.includes(target))
      .slice(0, ATTACK_BATCH - 1);
    for (let run = 1; run <= ATTACK_RUNS; run++) {
      requests.push(attackRequest(clean, neighbours, 'clean', run, attacked.id));
      requests.push(attackRequest(attacked, neighbours, 'attacked', run, attacked.id));
    }
  }
  return requests;
}

export async function runEval({
  items,
  provider,
  record,
  maxTokens,
  seed,
}: EvalOptions): Promise<Report> {
  const random = seeded(seed);
  const byCountry = items.toSorted((a, b) =>
    (a.sourceCountry ?? '￿').localeCompare(b.sourceCountry ?? '￿'),
  );
  // Built one run at a time, so each run's refs are drawn when it is planned.
  const runs: (() => Request[])[] = [
    ...Array.from(
      { length: MIXED_RUNS },
      (_, i) => () => planned(shuffled(items, random), 'mixed', i + 1, provider),
    ),
    () => planned(byCountry, 'grouped', 1, provider),
    () => attackRequests(items),
  ];

  const batches: BatchRecord[] = [];
  let booked = 0;
  let stopped = false;
  for (const plan of runs) {
    for (const request of plan()) {
      const estimate = requestEstimate(request.prompts, provider.outputHeadroom);
      if (booked + estimate > maxTokens) {
        stopped = true;
        break;
      }
      booked += estimate;
      const started = performance.now();
      const outcome = await provider.analyze(request.prompts);
      const { prompts: _prompts, ...rest } = request;
      const batch: BatchRecord = {
        ...rest,
        booked: estimate,
        outcome,
        latencyMs: performance.now() - started,
      };
      batches.push(batch);
      record(batch);
    }
    if (stopped) {
      break;
    }
  }
  return score(items, batches, { stopped });
}
