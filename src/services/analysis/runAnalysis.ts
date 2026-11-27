// One analysis run: sends pending articles to the provider a batch at a time, newest first, and saves
// each validated, judged result, until nothing is pending or a batch saves nothing. The attempt is
// committed before each request, and no network call is ever awaited inside the write queue.
import {
  type AnalysisProvider,
  type FailureKind,
  judge,
  PROMPT_VERSION,
  type PromptArticle,
  TAXONOMY_VERSION,
  toPromptInput,
} from '../../core';
import type { AnalysisRepo, PendingArticle } from '../../data/repos/analysis';

// A saved result, for patching the lists in place.
export type SavedCategory = { id: number; categoryKey: string };

export type RunDeps = {
  provider: AnalysisProvider;
  repo: AnalysisRepo;
  now: () => number;
  // A fresh random ref, never derived from the article's id.
  newRef: () => string;
  onSaved: (rows: SavedCategory[]) => void;
};

// Why the run stopped: nothing left, a batch that saved nothing, or a failed request (no retry
// policy yet: the attempt counts and the next run tries again, up to MAX_ATTEMPTS).
export type RunResult =
  | { kind: 'done' }
  | { kind: 'stalled' }
  | { kind: 'failed'; failure: FailureKind };

type BatchItem = { article: PendingArticle; prompt: PromptArticle };

// The pending articles with a distinct ref each.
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

export async function runAnalysis({
  provider,
  repo,
  now,
  newRef,
  onSaved,
}: RunDeps): Promise<RunResult> {
  for (;;) {
    const pending = await repo.pending(provider.limits.maxItems, now());
    if (pending.length === 0) {
      return { kind: 'done' };
    }
    const batch = toBatch(pending, newRef);
    await repo.markStarted(pending.map((article) => article.id));
    const outcome = judge(await provider.analyze(batch.map((item) => item.prompt)), batch.length);
    if (!outcome.ok) {
      return { kind: 'failed', failure: outcome.kind };
    }

    // A ref that was not sent is ignored.
    const byRef = new Map(batch.map((item) => [item.prompt.ref, item.article]));
    const rows = outcome.results.flatMap((result) => {
      const article = byRef.get(result.ref);
      return article === undefined
        ? []
        : [
            {
              id: article.id,
              categoryKey: result.category,
              detectedLang: result.lang,
              // The country that was sent, even if the feed's changed while the request was out.
              sourceCountry: article.country,
            },
          ];
    });
    const saved =
      rows.length === 0
        ? []
        : await repo.saveResults(rows, {
            providerId: provider.id,
            modelId: provider.modelId,
            promptVersion: PROMPT_VERSION,
            taxonomyVersion: TAXONOMY_VERSION,
            analyzedAt: now(),
          });
    if (saved.length === 0) {
      return { kind: 'stalled' };
    }
    const savedIds = new Set(saved);
    onSaved(
      rows
        .filter((row) => savedIds.has(row.id))
        .map(({ id, categoryKey }) => ({ id, categoryKey })),
    );
  }
}
