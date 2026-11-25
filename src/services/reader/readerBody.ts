// What the reader shows as an article's body, and whether it should extract the article's page
// first (D-10). The fallback chain: complete feed content, else the extracted page, else the feed's
// own text with a notice. Pure: no DOM.
import { isCompleteFeedContent } from '../../core';
import type { ContentSource } from '../../data/repos/articles';

// The reader's extraction for the article it shows: not started, in flight, or failed (a call that
// threw).
export type ExtractionState = 'idle' | 'running' | 'failed';

export type ReaderNotice = 'extracting' | 'failed' | 'offline';

export type ReaderBodyInput = {
  contentSource: ContentSource | null;
  contentHtml: string | null;
  summary: string | null;
  link: string | null;
  online: boolean;
  extraction: ExtractionState;
};

export type ReaderBody = {
  // Untrusted raw HTML, null when there is nothing to show.
  html: string | null;
  // summary is any fallback text from the feed: its content when it has some, else its summary.
  from: 'feed' | 'extracted' | 'summary' | 'none';
  notice: ReaderNotice | null;
  shouldExtract: boolean;
};

function nonEmpty(html: string | null): string | null {
  return html !== null && html.trim() !== '' ? html : null;
}

export function resolveReaderBody({
  contentSource,
  contentHtml,
  summary,
  link,
  online,
  extraction,
}: ReaderBodyInput): ReaderBody {
  if (contentSource === 'extracted' && nonEmpty(contentHtml) !== null) {
    return { html: contentHtml, from: 'extracted', notice: null, shouldExtract: false };
  }
  if (contentSource === 'feed' && isCompleteFeedContent(contentHtml)) {
    return { html: contentHtml, from: 'feed', notice: null, shouldExtract: false };
  }
  // The feed's own text: short content (a teaser) is usually richer than the summary.
  const fallback = nonEmpty(contentHtml) ?? nonEmpty(summary);
  const show = (notice: ReaderNotice | null, shouldExtract = false): ReaderBody => ({
    html: fallback,
    from: fallback === null ? 'none' : 'summary',
    notice,
    shouldExtract,
  });
  if (contentSource === 'failed' || extraction === 'failed') {
    return show('failed');
  }
  if (link === null) {
    return show(null);
  }
  if (!online) {
    return show('offline');
  }
  return show('extracting', extraction === 'idle');
}
