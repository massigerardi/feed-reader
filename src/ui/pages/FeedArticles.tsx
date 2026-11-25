import { useIonRouter } from '@ionic/react';
import { helpCircleOutline } from 'ionicons/icons';
import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import type { ArticleView } from '../../services/articles';
import { EmptyState } from '../components/EmptyState';
import { ReadingListPage } from '../components/ReadingListPage';
import { useFeeds } from '../feedsQuery';
import { strings } from '../strings';
import { feedSettingsPath, parseFeedId, TAB_PATHS } from '../tabBar';

// One feed's articles (/feeds/:feedId), pushed from the Feeds tab: the List tab's page restricted to
// the feed, under its display name and a Back button, with Feed settings in its ⋮ menu. Sort order
// and Unread only are the List tab's. An id
// that is not a positive integer, or a feed that does not exist once the feeds are read, shows Feed
// not found; while they load the page shows neither.
export function FeedArticles() {
  const { feedId: param } = useParams();
  const feedId = parseFeedId(param);
  const { data: feeds } = useFeeds();
  const router = useIonRouter();
  const view = useMemo<ArticleView | null>(
    () => (feedId === null ? null : { kind: 'feed', feedId }),
    [feedId],
  );
  const feed = feedId === null ? undefined : feeds?.find((candidate) => candidate.id === feedId);
  const notFound = feedId === null || (feeds !== undefined && feed === undefined);

  return (
    <ReadingListPage
      view={feed === undefined ? null : view}
      unlisted={
        notFound ? (
          <EmptyState
            icon={helpCircleOutline}
            heading={strings.emptyStates.feedNotFound.heading}
            body={strings.emptyStates.feedNotFound.body}
          />
        ) : undefined
      }
      title={feed?.displayName}
      backHref={TAB_PATHS.feeds}
      onFeedSettings={feedId === null ? undefined : () => router.push(feedSettingsPath(feedId))}
    />
  );
}
