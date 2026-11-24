import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonPage,
  IonSkeletonText,
  IonToolbar,
} from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { logoRss, mailUnreadOutline } from 'ionicons/icons';
import { useEffect, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import {
  markArticleUnread,
  openArticle,
  type ReaderArticle,
  setArticleSaved,
} from '../../services/articles';
import { sanitizeArticleHtml } from '../../services/reader/sanitize';
import { ARTICLE_QUERY_KEY, useReaderArticle } from '../articleQuery';
import { ArticleBody } from '../reader/ArticleBody';
import { ReaderFooter } from '../reader/ReaderFooter';
import { patchArticleInLists } from '../readingListCache';
import { format, strings } from '../strings';
import { type ReaderTab, TAB_PATHS } from '../tabBar';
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
// Opening it marks the article read; the header's Mark as unread undoes that. The footer's Save
// toggles the saved state. `tab` is the tab its route is pushed in, which Back returns to when the
// reader was opened directly.
export function Reader({ tab }: { tab: ReaderTab }) {
  const { articleId } = useParams();
  const id = Number(articleId);
  const { data: article, isError } = useReaderArticle(id);
  const queryClient = useQueryClient();
  const toast = useAppToast();

  // Keyed on the id alone, so a Mark as unread during this visit is not undone.
  useEffect(() => {
    void openArticle(id).then(() => patchArticleInLists(queryClient, id, { isRead: true }));
  }, [id, queryClient]);

  const markUnread = async () => {
    await markArticleUnread(id);
    patchArticleInLists(queryClient, id, { isRead: false });
    await toast({ message: strings.reader.markedUnread });
  };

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
  const loaded = article !== undefined && article !== null && !isError;

  return (
    <IonPage className="reader-page">
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text={strings.common.back} defaultHref={TAB_PATHS[tab]} />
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
      <IonContent>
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
          saved={article.isStarred}
          onToggleSaved={() => void setSaved(!article.isStarred)}
        />
      )}
    </IonPage>
  );
}
