// Exports the followed feeds as an OPML file (D-22): each feed's display name, feed URL and site
// URL, nothing else. The stored values go to generateOpml unchanged, which removes any user name and
// password from the text only. Reads the feed list once; writes nothing and fetches nothing.
import { generateOpml } from '../../core';
import type { FeedRepo } from '../../data/repos/feeds';

export type ExportOpmlDeps = {
  feeds: FeedRepo;
  now: () => number;
};

export type ExportedOpml = { fileName: string; text: string };

const pad = (value: number) => String(value).padStart(2, '0');

// feed-reader-feeds-YYYY-MM-DD.opml, from the local date.
function exportFileName(now: number): string {
  const date = new Date(now);
  return `feed-reader-feeds-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.opml`;
}

// A database error is thrown.
export async function exportOpml(deps: ExportOpmlDeps): Promise<ExportedOpml> {
  const feeds = await deps.feeds.list();
  const now = deps.now();
  const text = generateOpml(
    feeds.map((feed) => ({
      title: feed.customTitle ?? feed.title,
      xmlUrl: feed.url,
      htmlUrl: feed.siteUrl,
    })),
    now,
  );
  return { fileName: exportFileName(now), text };
}
