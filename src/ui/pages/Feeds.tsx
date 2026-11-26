import {
  IonButton,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonPage,
  IonProgressBar,
  IonRefresher,
  IonRefresherContent,
  IonTitle,
  IonToolbar,
  type RefresherCustomEvent,
  useIonRouter,
  useIonViewWillEnter,
} from '@ionic/react';
import { add, alertCircle, ellipsisVertical, logoRss, timeOutline } from 'ionicons/icons';
import { useState } from 'react';
import { AddFeedSheet } from '../components/AddFeedSheet';
import { FeedsMenu } from '../components/FeedsMenu';
import { FirstRunEmptyState } from '../components/FirstRunEmptyState';
import { SettingsButton } from '../components/SettingsButton';
import { type FeedHealthFields, feedHealthHint } from '../feedHealth';
import { useFeeds } from '../feedsQuery';
import { useOpmlExport, useOpmlImport } from '../opml/useOpml';
import { useAutoRefreshing } from '../refreshStatus';
import { formatRelativeTime } from '../relativeTime';
import { format, locale, plural, strings } from '../strings';
import { feedPath, feedSettingsPath } from '../tabBar';
import { useRefreshAll } from '../useRefreshAll';
import './Feeds.css';

const countFormat = new Intl.NumberFormat(locale);

// Line 2 of a feed row: its one health hint (UI-SPEC "Feeds tab", E4). Spans, as the row's button
// holds only phrasing content; the CSS lays them out as blocks.
function FeedHealth({ feed, now }: { feed: FeedHealthFields; now: number }) {
  const hint = feedHealthHint(feed, now);
  switch (hint.kind) {
    case 'failed':
      return (
        <span className="feed-health feed-health--failed">
          <IonIcon
            className="feed-health-icon"
            icon={alertCircle}
            color="danger"
            aria-hidden="true"
          />
          {strings.feeds.row.failed}
        </span>
      );
    case 'stale':
      return (
        <span className="feed-health">
          <IonIcon
            className="feed-health-icon"
            icon={timeOutline}
            color="medium"
            aria-hidden="true"
          />
          {plural(strings.feeds.row.stale, hint.days)}
        </span>
      );
    case 'updated':
      return (
        <span className="feed-health">
          {format(strings.feeds.row.updated, { time: formatRelativeTime(hint.at, now) })}
        </span>
      );
    case 'never':
      return <span className="feed-health">{strings.feeds.row.neverUpdated}</span>;
  }
}

// The Feeds tab: the saved feeds with their health and unread counts, or the first-run state
// without any, the add button and the ⋮ menu with Import OPML and Export OPML. A tap on a feed
// opens its articles, a tap on its ⋮ its settings.
// Pulling down refreshes every feed. The feeds are read again each time the tab is entered, since
// reading elsewhere changes the counts while the tab stays mounted.
export function Feeds() {
  const router = useIonRouter();
  const [adding, setAdding] = useState(false);
  const { data: feeds, refetch } = useFeeds();
  const refresh = useRefreshAll();
  const importFromFile = useOpmlImport();
  const exportToShare = useOpmlExport();
  const autoRefreshing = useAutoRefreshing();

  useIonViewWillEnter(() => {
    void refetch();
  });

  const pullToRefresh = async (event: RefresherCustomEvent) => {
    await refresh('pull');
    event.detail.complete();
  };

  const now = Date.now();

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{strings.feeds.title}</IonTitle>
          <SettingsButton />
          <FeedsMenu
            onImportOpml={() => void importFromFile()}
            onExportOpml={() => void exportToShare()}
            canExport={feeds !== undefined && feeds.length > 0}
          />
          {autoRefreshing && <IonProgressBar type="indeterminate" />}
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <IonRefresher slot="fixed" onIonRefresh={pullToRefresh}>
          <IonRefresherContent />
        </IonRefresher>
        {feeds?.length === 0 && (
          <FirstRunEmptyState
            onAddFeed={() => setAdding(true)}
            onImportOpml={() => void importFromFile()}
          />
        )}
        {feeds !== undefined && feeds.length > 0 && (
          <IonList>
            {feeds.map((feed) => (
              <IonItem key={feed.id} className="feed-row" lines="none">
                {/* One native button opens the feed. The slots no longer place its parts, which
                    sit inside it; they name each part's side of the row. The ⋮ beside it, never
                    inside, opens the feed's settings. */}
                <div className="feed-row-parts">
                  <button
                    type="button"
                    className="feed-row-hit"
                    onClick={() => router.push(feedPath(feed.id))}
                  >
                    {feed.favicon !== null ? (
                      // Decorative next to the title, so hidden from screen readers.
                      <img
                        className="feed-favicon"
                        slot="start"
                        src={feed.favicon}
                        alt={feed.displayName}
                        aria-hidden="true"
                      />
                    ) : (
                      <IonIcon
                        className="feed-icon"
                        icon={logoRss}
                        slot="start"
                        color="medium"
                        aria-hidden="true"
                      />
                    )}
                    <IonLabel className="feed-text">
                      <span className="feed-title">{feed.displayName}</span>
                      <FeedHealth feed={feed} now={now} />
                    </IonLabel>
                    {feed.unreadCount > 0 && (
                      <>
                        <span className="feed-row-hidden">
                          {plural(strings.feeds.row.unread, feed.unreadCount)}
                        </span>
                        <IonNote
                          className="feed-unread-count"
                          slot="end"
                          color="medium"
                          aria-hidden="true"
                        >
                          {countFormat.format(feed.unreadCount)}
                        </IonNote>
                      </>
                    )}
                  </button>
                  <IonButton
                    className="feed-row-options"
                    fill="clear"
                    color="medium"
                    aria-label={format(strings.feeds.row.options, { feed: feed.displayName })}
                    onClick={() => router.push(feedSettingsPath(feed.id))}
                  >
                    <IonIcon slot="icon-only" icon={ellipsisVertical} aria-hidden="true" />
                  </IonButton>
                </div>
              </IonItem>
            ))}
          </IonList>
        )}
        <IonFab slot="fixed" vertical="bottom" horizontal="end">
          <IonFabButton aria-label={strings.feeds.addButton} onClick={() => setAdding(true)}>
            <IonIcon icon={add} aria-hidden="true" />
          </IonFabButton>
        </IonFab>
      </IonContent>
      <AddFeedSheet isOpen={adding} onClose={() => setAdding(false)} />
    </IonPage>
  );
}
