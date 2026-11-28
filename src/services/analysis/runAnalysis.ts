// One analysis run: batch after batch of pending articles, newest first, until nothing is pending,
// a failure pauses or holds analysis, or the caller stops it. Before each batch, stored results are
// copied to pending articles with the same link and country (reuseByLink, no request). Pending
// articles that share a link and country, in the window or anywhere in the queue, go as one request
// item, sent as the newest of them. Each item gets a fresh random ref, the attempts are committed
// before the request, and the reply is mapped back by ref. A batch is the first that planBatches makes
// within the provider's item and input-token limits. A failure is settled by the policy in
// policy.ts: an article fails for good after MAX_ATTEMPTS counted attempts (D-16), and its retries
// wait 5 minutes, then 2 hours. Every request reserves its estimate in the usage ledger before it is
// sent, within the daily cap read just then, and settles it on that same day once it ends; copies by
// link count there as articles too. A refused reservation ends the run before anything is marked or
// sent; no share of the cap is held back for newer articles (D-29).
import {
  type AnalysisProvider,
  type BatchOutcome,
  judge,
  PROMPT_VERSION,
  type PromptArticle,
  planBatches,
  requestEstimate,
  TAXONOMY_VERSION,
  toPromptInput,
  validateItems,
} from '../../core';
import {
  type AnalysisRepo,
  type AttemptOutcome,
  MAX_ATTEMPTS,
  type PendingArticle,
  REJECTED,
  REUSE_LIMIT,
} from '../../data/repos/analysis';
import { localDay, type Settlement, type UsageRepo } from '../../data/repos/usage';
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
  usage: UsageRepo;
  // The daily token cap, read before every booking, so a lowered cap applies to the next batch.
  dailyCap: () => Promise<number>;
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
  // The next booking, `needed` tokens, did not fit under the daily cap.
  | { kind: 'cap'; needed: number; streaks: RunStreaks }
  | { kind: 'stopped'; streaks: RunStreaks };

// One request item: the articles that share its link and country, newest first. The first is sent,
// and the reply's result is saved for every member.
type Group = PendingArticle[];
type BatchItem = { members: Group; prompt: PromptArticle };

function toBatch(groups: Group[], newRef: () => string): BatchItem[] {
  const used = new Set<string>();
  return groups.map((members) => {
    let ref = newRef();
    while (used.has(ref)) {
      ref = newRef();
    }
    used.add(ref);
    const { title, link, country } = members[0];
    return { members, prompt: { ref, ...toPromptInput({ title, link, country }) } };
  });
}

// Newest first by the queue order: sort key, then id.
const newestFirst = (a: PendingArticle, b: PendingArticle) => b.sortKey - a.sortKey || b.id - a.id;

const linkKey = (link: string, country: string | null) => JSON.stringify([link, country]);

// Groups the window's articles by link and country, each group widened with its twins anywhere in
// the queue, in the window's order. An article with no link, or whose link another article of its
// feed has, stays on its own.
async function groupWindow(
  repo: AnalysisRepo,
  window: PendingArticle[],
  now: number,
): Promise<Group[]> {
  const groups: Group[] = [];
  const byKey = new Map<string, Group>();
  for (const article of window) {
    if (article.link === null || article.linkSharedInFeed) {
      groups.push([article]);
      continue;
    }
    const key = linkKey(article.link, article.country);
    const group = byKey.get(key);
    if (group === undefined) {
      const fresh = [article];
      byKey.set(key, fresh);
      groups.push(fresh);
    } else {
      group.push(article);
    }
  }
  if (byKey.size === 0) {
    return groups;
  }
  const twins = await repo.pendingTwins(
    [...byKey.values()].map(([{ link, country }]) => ({ link: link as string, country })),
    now,
  );
  for (const twin of twins) {
    const group = twin.link === null ? undefined : byKey.get(linkKey(twin.link, twin.country));
    if (group !== undefined && !group.some((member) => member.id === twin.id)) {
      group.push(twin);
    }
  }
  for (const group of byKey.values()) {
    group.sort(newestFirst);
  }
  return groups;
}

// An article on its last attempt, or one a rejected request isolated, is sent alone, so no other
// article shares its failure. An item goes alone when any of its members must.
function goesAlone(group: Group): boolean {
  return group.some(
    (article) =>
      article.attempts >= MAX_ATTEMPTS - 1 ||
      article.lastError === ISOLATE ||
      article.lastError === REJECTED,
  );
}

// The error to record for an article: an article rejected alone keeps that mark whatever happens
// to it next, so it is still remembered when it is rejected again.
function remembered(article: PendingArticle, error: string): string {
  return article.lastError === REJECTED ? REJECTED : error;
}

// The first item alone when it must go alone, else every item that need not.
function chooseBatch(groups: Group[]): Group[] {
  return goesAlone(groups[0]) ? [groups[0]] : groups.filter((group) => !goesAlone(group));
}

// Copies stored results to pending articles with the same link and country until none is left, and
// counts the copies as articles analyzed, with no request.
async function reuseStored({ provider, repo, usage, now, onSaved }: RunDeps): Promise<void> {
  for (;;) {
    const copied = await repo.reuseByLink({
      promptVersion: PROMPT_VERSION,
      taxonomyVersion: TAXONOMY_VERSION,
    });
    if (copied.length > 0) {
      await usage.addArticles({
        day: localDay(now()),
        providerId: provider.id,
        articles: copied.length,
      });
      onSaved(copied);
    }
    if (copied.length < REUSE_LIMIT) {
      return;
    }
  }
}

export async function runAnalysis(deps: RunDeps): Promise<RunResult> {
  const {
    provider,
    repo,
    usage,
    dailyCap,
    now,
    newRef,
    onBatch,
    shouldContinue = () => true,
  } = deps;
  let streaks: RunStreaks = { ...(deps.streaks ?? NO_STREAKS) };

  await repo.sweepStuck();
  for (;;) {
    if (!shouldContinue()) {
      return { kind: 'stopped', streaks };
    }
    // A copy is not a stored reply, so it leaves the streaks as they are.
    await reuseStored(deps);
    const pending = await repo.pending(provider.limits.maxItems * 2, now());
    if (pending.length === 0) {
      return { kind: 'done', streaks };
    }
    const chosen = toBatch(chooseBatch(await groupWindow(repo, pending, now())), newRef);
    const [planned] = planBatches(
      chosen.map((item) => item.prompt),
      provider.limits,
    );
    const items = chosen.slice(0, planned.length);
    const members = items.flatMap((item) => item.members);
    const ids = members.map((article) => article.id);
    const prompts = items.map((item) => item.prompt);
    const booking = {
      day: localDay(now()),
      providerId: provider.id,
      reserved: requestEstimate(prompts, provider.outputHeadroom),
    };
    const reserved = await usage.reserve({
      day: booking.day,
      providerId: booking.providerId,
      tokens: booking.reserved,
      dailyCap: await dailyCap(),
    });
    if (!reserved) {
      // Nothing is marked or sent, so no attempt counts.
      return { kind: 'cap', needed: booking.reserved, streaks };
    }
    await repo.markStarted(ids);
    const outcome = judge(
      revalidate(
        await provider.analyze(prompts),
        prompts.map((prompt) => prompt.ref),
      ),
      items.length,
    );

    // Each article's error, waiting for its next attempt (it has made one more now).
    const outcomes = (error: string, wait = true): AttemptOutcome[] =>
      members.map((article) => ({
        id: article.id,
        error: remembered(article, error),
        nextAt: wait ? nextAttemptAt(article.attempts + 1, now()) : null,
      }));
    // A billed failure keeps the attempt; one certainly not billed gives it back (D-27).
    const settle = (failure: BatchOutcome & { ok: false }, rows: AttemptOutcome[]) =>
      failure.billed ? repo.fail(rows) : repo.refund(rows);

    if (outcome.ok) {
      const saved = await saveReply(deps, items, outcome);
      await usage.settle({ ...booking, articles: saved.size }, settlementOf(outcome));
      const missing = members.filter((article) => !saved.has(article.id));
      await repo.fail(
        missing.map((article) => ({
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

    await usage.settle({ ...booking, articles: 0 }, settlementOf(outcome));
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
        const step = rejectionStep(
          streaks,
          items.map((item) => item.members.map((article) => article.id)),
          alone && items[0].members.some((article) => article.lastError === REJECTED),
        );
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

// What a request's booking becomes: the reported counts, else nothing for a failure certainly not
// billed, else the estimate stands (D-27).
export function settlementOf(outcome: BatchOutcome): Settlement {
  if (outcome.usage !== null) {
    return { kind: 'actual', input: outcome.usage.input, output: outcome.usage.output };
  }
  return !outcome.ok && !outcome.billed ? { kind: 'release' } : { kind: 'keep' };
}

// Checks a reply against the strict schema whatever the provider did (AI-07): only refs that were
// sent once are kept, and each category and lang as validateItems reads it. Its counts add to the
// provider's own.
function revalidate(outcome: BatchOutcome, sentRefs: string[]): BatchOutcome {
  if (!outcome.ok) {
    return outcome;
  }
  const checked = validateItems(outcome.results, sentRefs);
  return {
    ...outcome,
    results: checked.results,
    missing: checked.missing,
    rejected: outcome.rejected + checked.rejected,
    coerced: outcome.coerced + checked.coerced,
  };
}

// Stores the results the reply gave for the sent articles, and returns the ids it stored.
async function saveReply(
  { provider, repo, now, onSaved }: RunDeps,
  items: BatchItem[],
  outcome: BatchOutcome & { ok: true },
): Promise<Set<number>> {
  const byRef = new Map(items.map((item) => [item.prompt.ref, item.members]));
  const rows = outcome.results.flatMap((result) =>
    (byRef.get(result.ref) ?? []).map((article) => ({
      id: article.id,
      categoryKey: result.category,
      detectedLang: result.lang,
      sourceCountry: article.country,
    })),
  );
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
