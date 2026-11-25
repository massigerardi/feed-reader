// Format-independent shape of a parsed feed. URLs are absolute http(s); titles and authors are plain text.
export type FeedFormat = 'rss' | 'rdf' | 'atom';

export type NormalizedItem = {
  guid: string | null;
  link: string | null;
  title: string;
  author: string | null;
  // Raw, unsanitized HTML from the feed.
  summary: string | null;
  content: string | null;
  // Epoch milliseconds UTC.
  publishedAt: number | null;
  // The article's image: a media thumbnail, media image, image enclosure or the first content image.
  imageUrl: string | null;
};

export type NormalizedFeed = {
  format: FeedFormat;
  title: string | null;
  siteUrl: string | null;
  language: string | null;
  imageUrl: string | null;
  items: NormalizedItem[];
};
