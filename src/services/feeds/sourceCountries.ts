// Brings the suggested source country of every followed feed the user has not chosen one for up to
// date with its stored addresses and language, such as a feed saved before countries existed or one
// whose language a refresh filled in. Idempotent, and it makes no network call. A chosen country,
// including no country, is never touched.
import { suggestCountry } from '../../core';
import type { FeedRepo } from '../../data/repos/feeds';

export async function applySuggestedCountries(feeds: FeedRepo): Promise<void> {
  for (const feed of await feeds.list()) {
    if (feed.sourceCountryChosen) {
      continue;
    }
    const suggested = suggestCountry(feed);
    if (suggested !== feed.sourceCountry) {
      await feeds.setSuggestedCountry(feed.id, suggested);
    }
  }
}
