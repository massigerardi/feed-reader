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
  IonSpinner,
  IonToolbar,
  useIonRouter,
} from '@ionic/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  alertCircleOutline,
  cloudOfflineOutline,
  hourglassOutline,
  imageOutline,
  logoRss,
  mailUnreadOutline,
  pricetagOutline,
} from 'ionicons/icons';
import {
  type CSSProperties,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { type CategoryKey, isCategoryKey } from '../../core';
import { shareLink } from '../../platform/share';
import { categoryState } from '../../services/analysis';
import {
  type ArticleView,
  findNeighbor,
  markArticleUnread,
  type NeighborDirection,
  openArticle,
  type ReaderArticle,
  setArticleSaved,
} from '../../services/articles';
import {
  type ExtractionState,
  type ExtractResult,
  extractArticleById,
  isOnline,
  type ReaderBody,
  type ReaderNotice,
  resolveReaderBody,
} from '../../services/reader';
import { sanitizeArticleHtml } from '../../services/reader/sanitize';
import { useAnalysisStatus } from '../analysisStatus';
import { useLoadImages, useTextSize } from '../appearanceQuery';
import { ARTICLE_QUERY_KEY, useReaderArticle } from '../articleQuery';
import { useSwipePaging } from '../gestures/swipePaging';
import { ArticleBody } from '../reader/ArticleBody';
import { type PageButton, READER_FOOTER_ID, ReaderFooter } from '../reader/ReaderFooter';
import { imageUrls, useArticleImages } from '../reader/useArticleImages';
import {
  getReaderContext,
  isSameView,
  type ReaderContext,
  setReaderContext,
} from '../readerContext';
import { patchArticleInLists } from '../readingListCache';
import { refreshCategoryCounts, useReadingOrder, useUnreadOnly } from '../readingListQuery';
import { format, strings } from '../strings';
import { listPath, parseFeedId, readerPath, TAB_PATHS } from '../tabBar';
import { DEFAULT_TEXT_STEP, readerFontSizePx } from '../theme/appTheme';
import { useAppToast } from '../useAppToast';
import './Reader.css';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

// Six body lines, keyed by their number.
const SKELETON_BODY_LINES = [1, 2, 3, 4, 5, 6];

function ReaderSkeleton({ style }: { style: CSSProperties }) {
  return (
    <div className="reader-column" style={style} aria-hidden="true">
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

// Connectivity, read again each time the reader opens, for the extraction and the offline notice.
const ONLINE_QUERY_KEY = ['online'];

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
// same feed, for a feed's list), or a category of the List tab on its All route. Otherwise (after a reload or a deep link) the route's view in the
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
  const matches =
    stored !== null &&
    (isSameView(stored.view, view) || (view.kind === 'all' && stored.view.kind === 'category'));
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

// The article's category, or why it has none (UI-SPEC "Reader category line", D-16, D-24): plain
// text, not tappable, with no retry. With AI off and no category, or for an unanalyzed article too
// old to be sent, there is no line.
function ReaderCategoryLine({ article }: { article: ReaderArticle }) {
  const aiOn = useAnalysisStatus().condition !== 'off';
  const state = categoryState({
    categoryKey: article.categoryKey,
    attempts: article.analysisAttempts,
    lastError: article.analysisError,
    aiOn,
    sortKey: article.sortKey,
    now: Date.now(),
  });
  if (state === null || (state.kind === 'done' && !isCategoryKey(state.categoryKey))) {
    return null;
  }
  const { category } = strings.reader;
  const [icon, text] =
    state.kind === 'done'
      ? [pricetagOutline, strings.categories[state.categoryKey as CategoryKey]]
      : state.kind === 'pending'
        ? [hourglassOutline, category.pending]
        : [alertCircleOutline, category.failed];
  return (
    <p className="reader-category">
      <IonIcon icon={icon} aria-hidden="true" />
      {state.kind === 'done' ? (
        <>
          <span aria-hidden="true">{text}</span>
          <span className="reader-category-hidden">
            {format(category.done, { category: text })}
          </span>
        </>
      ) : (
        text
      )}
    </p>
  );
}

// The status slot under the byline (UI-SPEC Reader item 4): the extraction in progress, or why the
// body is the feed's own text.
function ReaderStatus({ notice, onRetry }: { notice: ReaderNotice; onRetry: () => void }) {
  if (notice === 'extracting') {
    return (
      <p className="reader-status reader-loading" role="status">
        <IonSpinner className="reader-loading-spinner" name="circular" aria-hidden="true" />
        {strings.reader.loadingFull}
      </p>
    );
  }
  return (
    <div className="reader-status reader-notice">
      <IonIcon
        className="reader-notice-icon"
        icon={notice === 'failed' ? alertCircleOutline : cloudOfflineOutline}
        color="medium"
        aria-hidden="true"
      />
      <div className="reader-notice-content">
        <p className="reader-notice-text">
          {notice === 'failed' ? strings.reader.extractionFailed : strings.reader.offlineSummary}
        </p>
        {notice === 'failed' && (
          <IonButton className="reader-notice-button" fill="clear" onClick={onRetry}>
            {strings.common.tryAgain}
          </IonButton>
        )}
      </div>
    </div>
  );
}

// The "Load images" bar (UI-SPEC Reader item 5, D-04): one tap loads every image still idle.
function LoadImagesBar({ onLoad }: { onLoad: () => void }) {
  return (
    <div className="reader-images-bar">
      <IonIcon className="reader-images-bar-icon" icon={imageOutline} aria-hidden="true" />
      <p className="reader-images-bar-text">{strings.reader.images.bar}</p>
      <IonButton className="reader-images-bar-button" fill="clear" onClick={onLoad}>
        {strings.reader.images.load}
      </IonButton>
    </div>
  );
}

function ReaderArticleView({
  article,
  body,
  fadeIn,
  onRetry,
  style,
}: {
  article: ReaderArticle;
  body: ReaderBody;
  // True once the extracted text has replaced the feed's text in this view.
  fadeIn: boolean;
  onRetry: () => void;
  // Sets the column's --reader-font-size.
  style: CSSProperties;
}) {
  const baseUrl = article.link ?? article.feedUrl;
  const nodes = useMemo(() => sanitizeArticleHtml(body.html ?? '', baseUrl), [body.html, baseUrl]);
  const urls = useMemo(() => imageUrls(nodes), [nodes]);
  // Off while the setting is read: nothing loads before it is known to be on.
  const { data: autoLoad } = useLoadImages();
  const images = useArticleImages(article.id, urls, autoLoad === true);
  const time = article.publishedAt ?? article.fetchedAt;
  return (
    <article className="reader-column" style={style}>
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
      <ReaderCategoryLine article={article} />
      {body.notice !== null && <ReaderStatus notice={body.notice} onRetry={onRetry} />}
      {autoLoad !== true && images.hasIdle && <LoadImagesBar onLoad={images.loadAll} />}
      {nodes.length > 0 ? (
        <div className={fadeIn ? 'reader-body-enter' : undefined}>
          <ArticleBody nodes={nodes} images={images} />
        </div>
      ) : (
        <p className="reader-message">{strings.reader.noText}</p>
      )}
    </article>
  );
}

// The reader: one article's source, title, byline and sanitized body. Full screen, no tab bar.
// The body is complete feed content, else the article's page extracted on open (D-10), shown in
// place of the feed's own text when it arrives, else the feed's text with a notice. Its images
// load only on a tap or with Load images automatically on, and cached ones show offline too.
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
  const { data: textSize } = useTextSize();
  // The chosen text size scales every em-based reader size; 16px while it is read.
  const columnStyle = {
    '--reader-font-size': `${readerFontSizePx(textSize ?? DEFAULT_TEXT_STEP)}px`,
  } as CSSProperties;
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
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
  const online = useQuery({
    queryKey: ONLINE_QUERY_KEY,
    queryFn: isOnline,
    staleTime: 0,
    refetchOnMount: 'always',
    // Not a network request: TanStack Query would pause it while offline, which is when it matters.
    networkMode: 'always',
  });
  // This view's extraction and Try again, for the article they were started for: paging to
  // another article starts over at idle.
  const [extraction, setExtraction] = useState<{ id: number; state: ExtractionState }>({
    id,
    state: 'idle',
  });
  const [retryingId, setRetryingId] = useState<number | null>(null);
  // The scroll position when the extracted text was asked for, kept across the swap.
  const pendingScroll = useRef<number | null>(null);
  const [fadeInId, setFadeInId] = useState<number | null>(null);
  const shownFrom = useRef<{ id: number; from: ReaderBody['from'] } | null>(null);
  const body =
    current === undefined
      ? null
      : resolveReaderBody({
          contentSource: current.contentSource,
          contentHtml: current.contentHtml,
          summary: current.summary,
          link: current.link,
          online: online.data ?? true,
          extraction: extraction.id === id ? extraction.state : 'idle',
        });
  // Starts only once connectivity has been read for this visit.
  const shouldExtract = body?.shouldExtract === true && online.isFetchedAfterMount;
  const notice = retryingId === id ? 'extracting' : (body?.notice ?? null);

  useEffect(() => {
    void contentRef.current?.getScrollElement().then(setScrollElement);
  }, []);

  // Keyed on the id alone, so a Mark as unread during this visit is not undone. Paging reuses this
  // page for the next article, which starts at its top.
  useEffect(() => {
    void contentRef.current?.scrollToTop(0);
    void openArticle(id).then(() => {
      patchArticleInLists(queryClient, id, { isRead: true });
      void refreshCategoryCounts(queryClient);
    });
  }, [id, queryClient]);

  // Runs the extraction, then reads the article again, which swaps in the extracted text or shows
  // the failure. A call that throws marks this view's extraction failed; offline leaves it idle,
  // to start again once connectivity is read as online.
  const extract = async (articleId: number, retry: boolean) => {
    const settle = (state: ExtractionState) =>
      setExtraction((previous) =>
        previous.id === articleId ? { id: articleId, state } : previous,
      );
    let result: ExtractResult;
    try {
      result = await extractArticleById(articleId, { retry });
    } catch {
      settle('failed');
      return;
    }
    pendingScroll.current = scrollElement?.scrollTop ?? null;
    if (result.kind === 'offline') {
      await queryClient.invalidateQueries({ queryKey: ONLINE_QUERY_KEY });
      settle('idle');
    }
    await queryClient.invalidateQueries({ queryKey: [...ARTICLE_QUERY_KEY, articleId] });
  };

  const startExtraction = useEffectEvent((articleId: number) => {
    setExtraction({ id: articleId, state: 'running' });
    void extract(articleId, false);
  });
  useEffect(() => {
    if (shouldExtract) {
      startExtraction(id);
    }
  }, [shouldExtract, id]);

  const retryExtraction = async () => {
    setRetryingId(id);
    setExtraction({ id, state: 'running' });
    await extract(id, true);
    setRetryingId((previous) => (previous === id ? null : previous));
  };

  // When the extracted text replaces the feed's text, it fades in and the scroll position stays.
  const from = body === null ? null : body.from;
  useLayoutEffect(() => {
    if (from === null) {
      return;
    }
    const before = shownFrom.current;
    shownFrom.current = { id, from };
    if (before?.id === id && before.from !== 'extracted' && from === 'extracted') {
      setFadeInId(id);
      if (scrollElement !== null && pendingScroll.current !== null) {
        scrollElement.scrollTop = pendingScroll.current;
      }
    }
    if (before?.id !== id || from === 'extracted') {
      pendingScroll.current = null;
    }
  }, [id, from, scrollElement]);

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
        {article === undefined && !isError && <ReaderSkeleton style={columnStyle} />}
        {(article === null || isError) && (
          <div className="reader-column" style={columnStyle}>
            <p className="reader-message">{strings.reader.notAvailable}</p>
          </div>
        )}
        {article !== undefined && article !== null && body !== null && (
          <ReaderArticleView
            article={article}
            body={{ ...body, notice }}
            fadeIn={fadeInId === id}
            onRetry={() => void retryExtraction()}
            style={columnStyle}
          />
        )}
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
