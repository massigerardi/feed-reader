// Feed settings changes: the feed's name, and its URL, validated by fetching like a new feed.
// Returns result codes; the UI maps them to catalog strings.
import { type FeedCandidate, feedUrlKey, normalizeFeedInput } from '../../core';
import type { FeedRepo, FetchOutcome } from '../../data/repos/feeds';
import {
  type AddFeedDeps,
  type AddFeedError,
  type AddFeedOptions,
  validateFeedUrl,
} from './addFeed';
import { toNewArticles } from './fetchFeed';

export type ChangeFeedUrlResult =
  | { kind: 'updated' }
  // The URL is the feed's own (the same key); nothing was fetched or saved.
  | { kind: 'unchanged' }
  | { kind: 'already-following'; feedId: number }
  // Several feeds were found on a web page; nothing is saved until the user picks one.
  | { kind: 'candidates'; site: string; feeds: FeedCandidate[] }
  | { kind: 'http-error'; status: number }
  | { kind: AddFeedError };

// Stores the user's name for the feed, trimmed. An empty name clears it, so the feed's own title
// shows again.
export async function renameFeed(
  id: number,
  name: string,
  deps: { feeds: FeedRepo },
): Promise<void> {
  const trimmed = name.trim();
  await deps.feeds.setCustomTitle(id, trimmed === '' ? null : trimmed);
}

// Points the feed at a new URL once it is validated as a feed (a web page with one feed counts as
// that feed's URL), taking the new feed's language. Then adds the new URL's articles the feed does
// not have, never touching the ones it has, and records the fetch as its health. On any failure the
// feed is left as it was.
export async function changeFeedUrl(
  id: number,
  input: string,
  deps: AddFeedDeps,
  options: AddFeedOptions = { discover: true },
): Promise<ChangeFeedUrlResult> {
  const url = normalizeFeedInput(input);
  if (url === null) {
    return { kind: 'invalid-url' };
  }
  const feed = await deps.feeds.findById(id);
  if (feed === undefined) {
    return { kind: 'save-failed' };
  }
  const urlKey = feedUrlKey(url);
  if (urlKey === feed.urlKey) {
    return { kind: 'unchanged' };
  }
  const other = await deps.feeds.findByUrlKey(urlKey);
  if (other !== undefined) {
    return { kind: 'already-following', feedId: other.id };
  }

  const validated = await validateFeedUrl(url, deps, options);
  if (validated.kind === 'one-feed') {
    return changeFeedUrl(id, validated.url, deps, { discover: false });
  }
  if (validated.kind !== 'feed') {
    return validated;
  }

  try {
    await deps.feeds.updateFeedUrl(id, { url, urlKey, language: validated.feed.language });
  } catch {
    return { kind: 'save-failed' };
  }
  // The URL is changed from here on. Articles that fail to save now come with the next refresh, and
  // the failure is recorded as the feed's health, as a refresh would record it.
  let outcome: FetchOutcome;
  try {
    const items = toNewArticles(validated.feed.items);
    const added = await deps.feeds.insertNewArticles(id, items, deps.now());
    outcome = { ok: true, added: added ?? 0 };
  } catch {
    outcome = { ok: false, error: 'save-failed', status: null };
  }
  try {
    await deps.feeds.recordFetchResult(id, outcome, deps.now());
  } catch {
    // The health columns are only a hint: a failed write never changes the result.
  }
  return { kind: 'updated' };
}
