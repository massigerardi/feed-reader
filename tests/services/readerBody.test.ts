import { describe, expect, it } from 'vitest';
import type { ContentSource } from '../../src/data/repos/articles';
import {
  type ExtractionState,
  type ReaderBody,
  resolveReaderBody,
} from '../../src/services/reader/readerBody';

const SUMMARY = '<p>The summary from the feed.</p>';
const LINK = 'https://example.com/post';
// 2,000 plain characters with no truncation marker at the end.
const COMPLETE = `<p>${'Complete feed text. '.repeat(100).trim()}x</p>`;
const TEASER = '<p>The first two sentences. Read more</p>';
const EXTRACTED = '<p>The extracted article.</p>';

type Source = {
  name: string;
  contentSource: ContentSource | null;
  contentHtml: string | null;
  // What the reader falls back to: the feed's content when it has some, else the summary.
  fallback: string;
};

const SOURCES: Source[] = [
  { name: 'no row', contentSource: null, contentHtml: null, fallback: SUMMARY },
  { name: 'complete feed', contentSource: 'feed', contentHtml: COMPLETE, fallback: COMPLETE },
  { name: 'teaser feed', contentSource: 'feed', contentHtml: TEASER, fallback: TEASER },
  { name: 'empty feed', contentSource: 'feed', contentHtml: ' ', fallback: SUMMARY },
  { name: 'extracted', contentSource: 'extracted', contentHtml: EXTRACTED, fallback: EXTRACTED },
  { name: 'failed with feed html', contentSource: 'failed', contentHtml: TEASER, fallback: TEASER },
  { name: 'failed without html', contentSource: 'failed', contentHtml: null, fallback: SUMMARY },
];
const EXTRACTIONS: ExtractionState[] = ['idle', 'running', 'failed'];

// The rules of the fallback chain, in order.
function expected(
  source: Source,
  online: boolean,
  link: string | null,
  extraction: ExtractionState,
): ReaderBody {
  if (source.contentSource === 'extracted') {
    return { html: EXTRACTED, from: 'extracted', notice: null, shouldExtract: false };
  }
  if (source.contentHtml === COMPLETE) {
    return { html: COMPLETE, from: 'feed', notice: null, shouldExtract: false };
  }
  const fallback = { html: source.fallback, from: 'summary' as const };
  if (source.contentSource === 'failed' || extraction === 'failed') {
    return { ...fallback, notice: 'failed', shouldExtract: false };
  }
  if (link === null) {
    return { ...fallback, notice: null, shouldExtract: false };
  }
  if (!online) {
    return { ...fallback, notice: 'offline', shouldExtract: false };
  }
  return { ...fallback, notice: 'extracting', shouldExtract: extraction === 'idle' };
}

const CASES = SOURCES.flatMap((source) =>
  [true, false].flatMap((online) =>
    [LINK, null].flatMap((link) =>
      EXTRACTIONS.map((extraction) => ({
        title: `${source.name}, ${online ? 'online' : 'offline'}, ${link === null ? 'no link' : 'link'}, ${extraction}`,
        source,
        online,
        link,
        extraction,
      })),
    ),
  ),
);

describe('resolveReaderBody', () => {
  it('covers every source, connectivity, link and extraction state', () => {
    expect(CASES).toHaveLength(SOURCES.length * 2 * 2 * 3);
  });

  it.each(CASES)('$title', ({ source, online, link, extraction }) => {
    expect(
      resolveReaderBody({
        contentSource: source.contentSource,
        contentHtml: source.contentHtml,
        summary: SUMMARY,
        link,
        online,
        extraction,
      }),
    ).toEqual(expected(source, online, link, extraction));
  });

  it('shows complete feed content of 1,500+ characters without extracting', () => {
    expect(
      resolveReaderBody({
        contentSource: 'feed',
        contentHtml: `<p>${'a'.repeat(1500)}</p>`,
        summary: SUMMARY,
        link: LINK,
        online: true,
        extraction: 'idle',
      }),
    ).toEqual({
      html: `<p>${'a'.repeat(1500)}</p>`,
      from: 'feed',
      notice: null,
      shouldExtract: false,
    });
  });

  it('extracts when complete-length feed content ends in a truncation marker', () => {
    const html = `<p>${'a '.repeat(1000)}Continue reading</p>`;
    expect(
      resolveReaderBody({
        contentSource: 'feed',
        contentHtml: html,
        summary: SUMMARY,
        link: LINK,
        online: true,
        extraction: 'idle',
      }),
    ).toEqual({ html, from: 'summary', notice: 'extracting', shouldExtract: true });
  });

  it("falls through an extracted row with empty html to the feed's text", () => {
    expect(
      resolveReaderBody({
        contentSource: 'extracted',
        contentHtml: '',
        summary: SUMMARY,
        link: LINK,
        online: true,
        extraction: 'idle',
      }),
    ).toEqual({ html: SUMMARY, from: 'summary', notice: 'extracting', shouldExtract: true });
  });

  it('gives null html from none when there is no content and no summary', () => {
    for (const notice of ['failed', 'offline', 'extracting', null] as const) {
      const body = resolveReaderBody({
        contentSource: notice === 'failed' ? 'failed' : null,
        contentHtml: null,
        summary: notice === null ? null : '  ',
        link: notice === null ? null : LINK,
        online: notice !== 'offline',
        extraction: 'running',
      });
      expect(body).toEqual({ html: null, from: 'none', notice, shouldExtract: false });
    }
  });
});
