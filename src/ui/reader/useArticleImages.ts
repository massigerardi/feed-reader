// The state of each image of the article the reader shows, by URL. On open the cache says which are
// loaded or failed; the rest are idle until the user taps the bar or a placeholder (D-01, D-04), or
// load at once with Load images automatically on (D-02).
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { cachedArticleImages, loadArticleImages } from '../../services/images';
import type { ReaderNode } from '../../services/reader/sanitize';

export type ImageState =
  | { status: 'idle' | 'loading' | 'failed' }
  | { status: 'loaded'; dataUri: string };

export type ArticleImages = {
  // An image without a state is still being looked up in the cache.
  states: ReadonlyMap<string, ImageState>;
  // True while at least one image waits for a tap.
  hasIdle: boolean;
  // Loads every idle image.
  loadAll: () => void;
  // Loads one image again, also when its failure is cached.
  retry: (url: string) => void;
};

const NO_STATES: ReadonlyMap<string, ImageState> = new Map();

// The image URLs of the body, each once, in reading order.
export function imageUrls(nodes: ReaderNode[]): string[] {
  const urls = new Set<string>();
  const walk = (list: ReaderNode[]) => {
    for (const node of list) {
      if (node.type === 'image') {
        urls.add(node.src);
      } else if (node.type === 'element') {
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return [...urls];
}

// Only a data:image/ URI is ever put on an img; anything else counts as failed.
function loadedOrFailed(dataUri: string | null | undefined): ImageState {
  return dataUri?.startsWith('data:image/') ? { status: 'loaded', dataUri } : { status: 'failed' };
}

// URLs travel through effects as one string; a URL never holds a line break.
const SEPARATOR = '\n';

function splitUrls(key: string): string[] {
  return key === '' ? [] : key.split(SEPARATOR);
}

// The states are held per URL, so the extracted text replacing the feed's keeps the images both
// show, and start over when the reader shows another article.
export function useArticleImages(
  articleId: number,
  urls: string[],
  autoLoad: boolean,
): ArticleImages {
  const [held, setHeld] = useState<{ id: number; states: Map<string, ImageState> }>(() => ({
    id: articleId,
    states: new Map(),
  }));
  const states = held.id === articleId ? held.states : NO_STATES;
  const currentId = useRef(articleId);
  currentId.current = articleId;

  // Applies states for the article they were asked for; an answer for another article is dropped.
  // With onlyNew, a URL that already has a state keeps it.
  const apply = useCallback(
    (id: number, changes: [string, ImageState][], onlyNew = false) =>
      setHeld((previous) => {
        if (id !== currentId.current) {
          return previous;
        }
        const next = new Map(previous.id === id ? previous.states : undefined);
        for (const [url, state] of changes) {
          if (!onlyNew || !next.has(url)) {
            next.set(url, state);
          }
        }
        return { id, states: next };
      }),
    [],
  );

  const load = useCallback(
    (id: number, targets: string[], retry: boolean) => {
      apply(
        id,
        targets.map((url) => [url, { status: 'loading' }]),
      );
      loadArticleImages(targets, { retry }).then(
        (results) =>
          apply(
            id,
            targets.map((url) => [url, loadedOrFailed(results.get(url))]),
          ),
        () =>
          apply(
            id,
            targets.map((url) => [url, { status: 'failed' }]),
          ),
      );
    },
    [apply],
  );

  // A failed lookup leaves the images idle, so a tap can still load them.
  const lookUp = useEffectEvent((id: number, key: string) => {
    const missing = splitUrls(key).filter((url) => !states.has(url));
    if (missing.length === 0) {
      return;
    }
    cachedArticleImages(missing).then(
      (found) =>
        apply(
          id,
          missing.map((url) => {
            const cached = found.get(url);
            return [
              url,
              cached === undefined ? { status: 'idle' } : loadedOrFailed(cached.dataUri),
            ];
          }),
          true,
        ),
      () =>
        apply(
          id,
          missing.map((url) => [url, { status: 'idle' }]),
          true,
        ),
    );
  });
  const urlsKey = urls.join(SEPARATOR);
  useEffect(() => {
    lookUp(articleId, urlsKey);
  }, [articleId, urlsKey]);

  const idle = urls.filter((url) => states.get(url)?.status === 'idle');
  const idleKey = idle.join(SEPARATOR);
  // Also once the setting is read as on after the lookup.
  const loadIdle = useEffectEvent((id: number, key: string) => {
    if (key !== '') {
      load(id, splitUrls(key), false);
    }
  });
  useEffect(() => {
    if (autoLoad) {
      loadIdle(articleId, idleKey);
    }
  }, [autoLoad, articleId, idleKey]);

  return {
    states,
    hasIdle: idle.length > 0,
    loadAll: () => {
      if (idle.length > 0) {
        load(articleId, idle, false);
      }
    },
    retry: (url) => load(articleId, [url], true),
  };
}
