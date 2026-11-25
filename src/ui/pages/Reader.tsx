import {
  type AnimationBuilder,
  createAnimation,
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonPage,
  IonSkeletonText,
  IonToolbar,
  useIonRouter,
} from '@ionic/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { logoRss, mailUnreadOutline } from 'ionicons/icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { shareLink } from '../../platform/share';
import {
  type ArticleView,
  findNeighbor,
  markArticleUnread,
  type NeighborDirection,
  openArticle,
  type ReaderArticle,
  setArticleSaved,
} from '../../services/articles';
import { sanitizeArticleHtml } from '../../services/reader/sanitize';
import { ARTICLE_QUERY_KEY, useReaderArticle } from '../articleQuery';
import { useSwipePaging } from '../gestures/swipePaging';
import { ArticleBody } from '../reader/ArticleBody';
import { type PageButton, READER_FOOTER_ID, ReaderFooter } from '../reader/ReaderFooter';
import {
  getReaderContext,
  isSameView,
  type ReaderContext,
  setReaderContext,
} from '../readerContext';
import { patchArticleInLists } from '../readingListCache';
import { useReadingOrder, useUnreadOnly } from '../readingListQuery';
import { format, strings } from '../strings';
import { listPath, parseFeedId, readerPath, TAB_PATHS } from '../tabBar';
import { useAppToast } from '../useAppToast';
import './Reader.css';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

// Six body lines, keyed by their number.
const SKELETON_BODY_LINES = [1, 2, 3, 4, 5, 6];

function ReaderSkeleton() {
  return (
    <div className="reader-column" aria-hidden="true">
      <IonSkeletonText animated className="reader-skeleton-source" />
      <IonSkeletonText animated className="reader-skeleton-title" />
      <IonSkeletonText animated className="reader-skeleton-title reader-skeleton-title-end" />
      <div className="reader-skeleton-body">
        {SKELETON_BODY_LINES.map((line) => (
          <IonSkeletonText key={line} animated />
        ))}
      </div>
    </div>
  );
}

// Next and Previous slide the new article in from the end and the start edge (UI-SPEC I-2).
const PAGING_DURATION_MS = 200;

function slideIn(from: 'end' | 'start'): AnimationBuilder {
  const offset = from === 'end' ? 100 : -100;
  return (_baseEl, opts) => {
    const entering = createAnimation()
      .addElement(opts.enteringEl)
      .beforeRemoveClass('ion-page-invisible')
      .fromTo('transform', `translateX(${offset}%)`, 'translateX(0)');
    const leaving = createAnimation()
      .addElement(opts.leavingEl)
      .fromTo('transform', 'translateX(0)', `translateX(${-offset}%)`);
    return createAnimation()
      .duration(PAGING_DURATION_MS)
      .easing('cubic-bezier(0.4, 0, 0.2, 1)')
      .fill('both')
      .addAnimation([entering, leaving]);
  };
}

const PAGING_ANIMATIONS: Record<NeighborDirection, AnimationBuilder> = {
  next: slideIn('end'),
  prev: slideIn('start'),
};

// The list the reader walks: the one it was opened from when that list is this route's view (the
// same feed, for a feed's list). Otherwise (after a reload or a deep link) the route's view in the
// stored order and Unread only, loaded from when this reader opened, which then stays the context
// while it pages. Null until the stored settings are read.
function useReaderContext(view: ArticleView): ReaderContext | null {
  // Before the article is marked read, so it stays in its own list under Unread only.
  const [openedAt] = useState(Date.now);
  const { data: order } = useReadingOrder();
  const { data: unreadOnly } = useUnreadOnly();
  const stored = getReaderContext();
  const fallback = useMemo(
    () =>
      order === undefined || unreadOnly === undefined
        ? null
        : { view, order, unreadOnly: view.kind === 'saved' ? false : unreadOnly, since: openedAt },
    [view, order, unreadOnly, openedAt],
  );
  const matches = stored !== null && isSameView(stored.view, view);
  useEffect(() => {
    if (!matches && fallback !== null) {
      setReaderContext(fallback);
    }
  }, [matches, fallback]);
  return matches ? stored : fallback;
}

// The article next to this one in the context's list, in one direction: its id, or null at the end.
function useNeighbor(
  article: ReaderArticle | undefined,
  context: ReaderContext | null,
  direction: NeighborDirection,
) {
  return useQuery({
    queryKey: [
      'neighbor',
      article?.id,
      direction,
      context?.view,
      context?.order,
      context?.unreadOnly,
      context?.since,
    ],
    queryFn: () =>
      // enabled guarantees both.
      findNeighbor(
        context as ReaderContext,
        { sortKey: (article as ReaderArticle).sortKey, id: (article as ReaderArticle).id },
        direction,
      ),
    enabled: article !== undefined && context !== null,
    // A tap on the button is the retry (requirement: refetch, then a toast).
    retry: false,
  });
}

function ReaderArticleView({ article }: { article: ReaderArticle }) {
  const nodes = useMemo(
    () =>
      sanitizeArticleHtml(
        article.contentHtml ?? article.summary ?? '',
        article.link ?? article.feedUrl,
      ),
    [article],
  );
  const time = article.publishedAt ?? article.fetchedAt;
  return (
    <article className="reader-column">
      <p className="reader-source">
        {article.feedFavicon?.startsWith('data:image/') ? (
          // Decorative next to the source name, so hidden from screen readers.
          <img
            className="reader-favicon"
            src={article.feedFavicon}
            alt={article.feedTitle}
            aria-hidden="true"
          />
        ) : (
          <IonIcon className="reader-favicon" icon={logoRss} color="medium" aria-hidden="true" />
        )}
        <span className="reader-source-name">{article.feedTitle}</span>
      </p>
      <h1 className="reader-title">{article.title}</h1>
      <p className="reader-byline">
        {article.author !== null && (
          <span className="reader-author">
            {format(strings.reader.byline, { author: article.author })}
          </span>
        )}
        <time className="reader-date" dateTime={new Date(time).toISOString()}>
          {dateFormat.format(time)}
        </time>
      </p>
      {nodes.length > 0 ? (
        <ArticleBody nodes={nodes} />
      ) : (
        <p className="reader-message">{strings.reader.noText}</p>
      )}
    </article>
  );
}

// The reader: one article's source, title, byline and sanitized body. Full screen, no tab bar.
// Opening it marks the article read; the header's Mark as unread undoes that. The footer's Share
// opens the share sheet with the article's title and link, its Save toggles the saved state, and
// its Previous and Next (or a swipe) page through the list the reader was opened from, replacing
// the reader in history so Back returns to that list. `view` is the list its route is pushed over
// (All, Saved or one feed's), which Back returns to when the reader was opened directly. It must be
// a stable object.
export function Reader({ view }: { view: ArticleView }) {
  const { articleId } = useParams();
  const id = Number(articleId);
  const { data: article, isError } = useReaderArticle(id);
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const router = useIonRouter();
  const contentRef = useRef<HTMLIonContentElement>(null);
  const context = useReaderContext(view);
  const current = article !== null && !isError ? article : undefined;
  const neighbors = {
    prev: useNeighbor(current, context, 'prev'),
    next: useNeighbor(current, context, 'next'),
  };
  // The article a page was started from, so a second tap during the transition does nothing.
  const pagedFrom = useRef<number | null>(null);

  // Keyed on the id alone, so a Mark as unread during this visit is not undone. Paging reuses this
  // page for the next article, which starts at its top.
  useEffect(() => {
    void contentRef.current?.scrollToTop(0);
    void openArticle(id).then(() => patchArticleInLists(queryClient, id, { isRead: true }));
  }, [id, queryClient]);

  const markUnread = async () => {
    await markArticleUnread(id);
    patchArticleInLists(queryClient, id, { isRead: false });
    await toast({ message: strings.reader.markedUnread, anchor: READER_FOOTER_ID });
  };

  // Opens the neighbour in its place. While the neighbour is still unknown, or at the end, nothing
  // happens; after a failed query, it is asked again, and a second failure shows a toast.
  const page = async (direction: NeighborDirection) => {
    const neighbor = neighbors[direction];
    let target = neighbor.data;
    if (neighbor.isError) {
      const result = await neighbor.refetch();
      if (result.isError) {
        await toast({ message: strings.reader.nextFailed, anchor: READER_FOOTER_ID });
        return;
      }
      target = result.data;
    }
    if (target === undefined || target === null || pagedFrom.current === id) {
      return;
    }
    pagedFrom.current = id;
    // An instant swap with reduced motion (UI-SPEC I-14).
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      router.push(readerPath(view, target), 'none', 'replace');
    } else {
      router.push(
        readerPath(view, target),
        direction === 'next' ? 'forward' : 'back',
        'replace',
        undefined,
        PAGING_ANIMATIONS[direction],
      );
    }
  };
  const pageButton = (direction: NeighborDirection): PageButton => {
    const neighbor = neighbors[direction];
    return {
      state:
        neighbor.isPending || (neighbor.isError && neighbor.isFetching)
          ? 'loading'
          : neighbor.data === null && !neighbor.isError
            ? 'none'
            : 'ready',
      onClick: () => void page(direction),
    };
  };
  useSwipePaging(contentRef, (direction) => void page(direction));

  // Shows the new state at once in the reader and every cached list, then writes it. A failed write
  // puts both back, silently.
  const setSaved = async (saved: boolean) => {
    const patch = (isStarred: boolean) => {
      queryClient.setQueryData<ReaderArticle | null>([...ARTICLE_QUERY_KEY, id], (current) =>
        current ? { ...current, isStarred } : current,
      );
      patchArticleInLists(queryClient, id, { isStarred });
    };
    patch(saved);
    try {
      await setArticleSaved(id, saved);
    } catch {
      patch(!saved);
    }
  };
  // Shares only the title and the link (T-02-13) and changes no article state. A cancel is silent
  // in shareLink; any other failure is dropped too, since share has no error state (UI-SPEC E11).
  const share = async (article: ReaderArticle) => {
    if (article.link === null) {
      return;
    }
    try {
      await shareLink({
        title: article.title,
        url: article.link,
        dialogTitle: strings.reader.shareTitle,
      });
    } catch {
      // Nothing to show.
    }
  };
  const loaded = article !== undefined && article !== null && !isError;

  return (
    <IonPage className="reader-page">
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text={strings.common.back} defaultHref={listPath(view)} />
          </IonButtons>
          {loaded && (
            <IonButtons slot="end">
              <IonButton aria-label={strings.reader.markUnread} onClick={() => void markUnread()}>
                <IonIcon slot="icon-only" icon={mailUnreadOutline} aria-hidden="true" />
              </IonButton>
            </IonButtons>
          )}
        </IonToolbar>
      </IonHeader>
      <IonContent ref={contentRef}>
        {article === undefined && !isError && <ReaderSkeleton />}
        {(article === null || isError) && (
          <div className="reader-column">
            <p className="reader-message">{strings.reader.notAvailable}</p>
          </div>
        )}
        {article !== undefined && article !== null && <ReaderArticleView article={article} />}
      </IonContent>
      {loaded && (
        <ReaderFooter
          canShare={article.link !== null}
          onShare={() => void share(article)}
          saved={article.isStarred}
          onToggleSaved={() => void setSaved(!article.isStarred)}
          previous={pageButton('prev')}
          next={pageButton('next')}
        />
      )}
    </IonPage>
  );
}

// The reader over one feed's list (/feeds/:feedId/article/:articleId). A feed id that is not a
// positive integer goes to that feed's page, which says the feed was not found.
export function FeedReader() {
  const { feedId: param } = useParams();
  const feedId = parseFeedId(param);
  const view = useMemo<ArticleView | null>(
    () => (feedId === null ? null : { kind: 'feed', feedId }),
    [feedId],
  );
  return view === null ? (
    <Navigate to={`${TAB_PATHS.feeds}/${param}`} replace />
  ) : (
    <Reader view={view} />
  );
}
