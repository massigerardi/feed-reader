// The per-feed dedupe key of an article: guid, else link, else title and date.
import type { NormalizedItem } from '../model/feed';

export function articleIdentityKey(item: NormalizedItem): string {
  if (item.guid !== null) {
    return `guid:${item.guid}`;
  }
  if (item.link !== null) {
    return `link:${item.link}`;
  }
  return `title:${item.title}|${item.publishedAt ?? ''}`;
}
