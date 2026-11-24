import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonPage,
  IonSkeletonText,
  IonToolbar,
} from '@ionic/react';
import { logoRss } from 'ionicons/icons';
import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import type { ReaderArticle } from '../../services/articles';
import { sanitizeArticleHtml } from '../../services/reader/sanitize';
import { useReaderArticle } from '../articleQuery';
import { ArticleBody } from '../reader/ArticleBody';
import { format, strings } from '../strings';
import { TAB_PATHS } from '../tabBar';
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
export function Reader() {
  const { articleId } = useParams();
  const id = Number(articleId);
  const { data: article, isError } = useReaderArticle(id);

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text={strings.common.back} defaultHref={TAB_PATHS.list} />
          </IonButtons>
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
    </IonPage>
  );
}
