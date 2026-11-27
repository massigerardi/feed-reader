// One analysis run: batch after batch of pending articles, newest first, until nothing is pending,
// a failure pauses or holds analysis, or the caller stops it. Each article gets a fresh random ref,
// its attempt is committed before the request, and the reply is mapped back by ref. A failure is
// settled by the policy in policy.ts: an article fails for good after MAX_ATTEMPTS counted attempts
// (D-16), and its retries wait 5 minutes, then 2 hours.
import {
  type AnalysisProvider,
  type BatchOutcome,
  judge,
  PROMPT_VERSION,
  type PromptArticle,
  TAXONOMY_VERSION,
  toPromptInput,
} from '../../core';
import {
  type AnalysisRepo,
  type AttemptOutcome,
  MAX_ATTEMPTS,
  type PendingArticle,
  REJECTED,
} from '../../data/repos/analysis';
import {
  barrenStep,
  failureAction,
  holdDelay,
  nextAttemptAt,
  type RunPause,
  rejectionStep,
  type Streaks,
} from './policy';

export type SavedCategory = { id: number; categoryKey: string };

// The failure streaks a run carries from the last one, and gives back.
export type RunStreaks = Streaks & { strikes: number };

export const NO_STREAKS: RunStreaks = { strikes: 0, barren: 0, barrenIds: [], rejectedInRow: 0 };

// The errors recorded for articles that must be sent alone: a member of a rejected request of
// several (ISOLATE), and an article the provider rejected alone (REJECTED, remembered, D-31).
export const ISOLATE = 'isolate';
export { REJECTED };
// The error of an article a reply left out.
export const MISSING = 'missing';

export type RunDeps = {
  provider: AnalysisProvider;
  repo: AnalysisRepo;
  now: () => number;
  newRef: () => string;
  onSaved: (rows: SavedCategory[]) => void;
  streaks?: RunStreaks;
  // Called after each settled batch, so the caller can count what is left.
  onBatch?: () => void;
  // Checked before each batch: false ends the run there (settings changed, the app went away).
  shouldContinue?: () => boolean;
};

export type RunResult =
  | { kind: 'done'; streaks: RunStreaks }
  | { kind: 'paused'; reason: RunPause; streaks: RunStreaks }
  | { kind: 'hold'; until: number; streaks: RunStreaks }
  | { kind: 'stopped'; streaks: RunStreaks };

type BatchItem = { article: PendingArticle; prompt: PromptArticle };

function toBatch(pending: PendingArticle[], newRef: () => string): BatchItem[] {
  const used = new Set<string>();
  return pending.map((article) => {
    let ref = newRef();
    while (used.has(ref)) {
      ref = newRef();
    }
    used.add(ref);
    const { title, link, country } = article;
    return { article, prompt: { ref, ...toPromptInput({ title, link, country }) } };
  });
}

// An article on its last attempt, or one a rejected request isolated, is sent alone, so no other
// article shares its failure.
function goesAlone(article: PendingArticle): boolean {
  return (
    article.attempts >= MAX_ATTEMPTS - 1 ||
    article.lastError === ISOLATE ||
    article.lastError === REJECTED
  );
}

// The error to record for an article: an article rejected alone keeps that mark whatever happens
// to it next, so it is still remembered when it is rejected again.
function remembered(article: PendingArticle, error: string): string {
  return article.lastError === REJECTED ? REJECTED : error;
}

// The first pending article alone when it must go alone, else every pending one that need not.
function chooseBatch(pending: PendingArticle[]): PendingArticle[] {
  return goesAlone(pending[0]) ? [pending[0]] : pending.filter((article) => !goesAlone(article));
}

export async function runAnalysis(deps: RunDeps): Promise<RunResult> {
  const { provider, repo, now, newRef, onBatch, shouldContinue = () => true } = deps;
  let streaks: RunStreaks = { ...(deps.streaks ?? NO_STREAKS) };

  await repo.sweepStuck();
  for (;;) {
    if (!shouldContinue()) {
      return { kind: 'stopped', streaks };
    }
    const pending = await repo.pending(provider.limits.maxItems, now());
    if (pending.length === 0) {
      return { kind: 'done', streaks };
    }
    const items = toBatch(chooseBatch(pending), newRef);
    const ids = items.map(({ article }) => article.id);
    await repo.markStarted(ids);
    const outcome = judge(await provider.analyze(items.map((item) => item.prompt)), items.length);

    // Each article's error, waiting for its next attempt (it has made one more now).
    const outcomes = (error: string, wait = true): AttemptOutcome[] =>
      items.map(({ article }) => ({
        id: article.id,
        error: remembered(article, error),
        nextAt: wait ? nextAttemptAt(article.attempts + 1, now()) : null,
      }));
    // A billed failure keeps the attempt; one certainly not billed gives it back (D-27).
    const settle = (failure: BatchOutcome & { ok: false }, rows: AttemptOutcome[]) =>
      failure.billed ? repo.fail(rows) : repo.refund(rows);

    if (outcome.ok) {
      const saved = await saveReply(deps, items, outcome);
      const missing = items.filter(({ article }) => !saved.has(article.id));
      await repo.fail(
        missing.map(({ article }) => ({
          id: article.id,
          error: remembered(article, MISSING),
          nextAt: nextAttemptAt(article.attempts + 1, now()),
        })),
      );
      if (saved.size > 0) {
        streaks = { ...NO_STREAKS };
      } else {
        const step = barrenStep(streaks, ids);
        streaks = { ...streaks, ...step.streaks };
        if (step.pause) {
          return { kind: 'paused', reason: 'unusable', streaks };
        }
      }
      onBatch?.();
      continue;
    }

    const action = failureAction(outcome.kind);
    switch (action.step) {
      case 'pause':
        await settle(outcome, outcomes(outcome.kind, outcome.billed));
        return { kind: 'paused', reason: action.reason, streaks };
      case 'hold': {
        await settle(outcome, outcomes(outcome.kind, outcome.billed));
        const strikes = streaks.strikes + 1;
        streaks = { ...streaks, strikes };
        return { kind: 'hold', until: now() + holdDelay(strikes, outcome.retryAfterMs), streaks };
      }
      case 'reject': {
        const alone = items.length === 1;
        const step = rejectionStep(streaks, ids, alone && items[0].article.lastError === REJECTED);
        streaks = { ...streaks, ...step.streaks };
        if (step.isolate) {
          // Sent again one at a time in this run.
          await settle(outcome, outcomes(ISOLATE, false));
        } else {
          // Counted although not billed (D-31).
          await repo.fail(outcomes(REJECTED));
        }
        if (step.pause) {
          return { kind: 'paused', reason: 'bad-request', streaks };
        }
        break;
      }
      case 'barren': {
        await settle(outcome, outcomes(outcome.kind));
        const step = barrenStep(streaks, ids);
        streaks = { ...streaks, ...step.streaks };
        if (step.pause) {
          return { kind: 'paused', reason: 'unusable', streaks };
        }
        break;
      }
      case 'retry':
        await settle(outcome, outcomes(outcome.kind));
        break;
    }
    onBatch?.();
  }
}

// Stores the results the reply gave for the sent articles, and returns the ids it stored.
async function saveReply(
  { provider, repo, now, onSaved }: RunDeps,
  items: BatchItem[],
  outcome: BatchOutcome & { ok: true },
): Promise<Set<number>> {
  const byRef = new Map(items.map((item) => [item.prompt.ref, item.article]));
  const rows = outcome.results.flatMap((result) => {
    const article = byRef.get(result.ref);
    return article === undefined
      ? []
      : [
          {
            id: article.id,
            categoryKey: result.category,
            detectedLang: result.lang,
            sourceCountry: article.country,
          },
        ];
  });
  if (rows.length === 0) {
    return new Set();
  }
  const saved = new Set(
    await repo.saveResults(rows, {
      providerId: provider.id,
      modelId: provider.modelId,
      promptVersion: PROMPT_VERSION,
      taxonomyVersion: TAXONOMY_VERSION,
      analyzedAt: now(),
    }),
  );
  onSaved(
    rows.filter((row) => saved.has(row.id)).map(({ id, categoryKey }) => ({ id, categoryKey })),
  );
  return saved;
}
