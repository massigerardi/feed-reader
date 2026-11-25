// Removes a feed the user follows: its unsaved articles go, its saved ones stay in Saved under its
// name (D-19). Returns 'missing' when no followed feed has the id.
import type { FeedRepo } from '../../data/repos/feeds';

export type RemoveFeedDeps = {
  feeds: FeedRepo;
  now: () => number;
};

export function removeFeed(id: number, deps: RemoveFeedDeps): Promise<'removed' | 'missing'> {
  return deps.feeds.removeFeed(id, deps.now());
}
