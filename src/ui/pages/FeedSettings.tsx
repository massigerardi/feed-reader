import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonModal,
  IonNote,
  IonPage,
  IonProgressBar,
  IonText,
  IonTitle,
  IonToggle,
  IonToolbar,
  useIonAlert,
  useIonRouter,
} from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { globeOutline, helpCircleOutline, trashOutline } from 'ionicons/icons';
import { type FormEvent, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { requestAnalysis } from '../../services/analysis';
import {
  type AddFeedOptions,
  applyFeedSuggestions,
  type ChangeFeedUrlResult,
  changeFeedUrlById,
  type FeedWithStats,
  removeFeedById,
  renameFeedById,
  setFeedFullArticle,
  setFeedSourceCountry,
} from '../../services/feeds';
import { addFeedErrorMessage } from '../addFeedMessages';
import { CountryPicker } from '../components/CountryPicker';
import { EmptyState } from '../components/EmptyState';
import { FeedPicker } from '../components/FeedPicker';
import { countryName } from '../countryNames';
import { feedErrorMessage } from '../feedErrorMessages';
import { feedHealthHint } from '../feedHealth';
import { FEEDS_QUERY_KEY, useFeeds } from '../feedsQuery';
import { READING_LIST_QUERY_KEY } from '../readingListQuery';
import { formatRelativeTime } from '../relativeTime';
import { format, locale, strings } from '../strings';
import { feedPath, parseFeedId, TAB_BAR_ID, TAB_PATHS } from '../tabBar';
import { type AppToast, useAppToast } from '../useAppToast';
import './FeedSettings.css';

type Candidates = Extract<ChangeFeedUrlResult, { kind: 'candidates' }>;

const PICKER_BREAKPOINT = 0.75;

type AppToastFn = (toast: AppToast) => Promise<void>;

const dateTimeFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

type FormProps = {
  feed: FeedWithStats;
  saving: boolean;
  onSavingChange: (saving: boolean) => void;
  // The page's toast, so one replaces the other.
  toast: AppToastFn;
};

// The Feed section: the name and the URL, saved together. A changed URL is checked by fetching it,
// like a new feed, before anything is saved; the name is saved only once the URL step succeeded.
function FeedForm({ feed, saving, onSavingChange, toast }: FormProps) {
  const queryClient = useQueryClient();
  // The fields as typed, or null to show the stored value.
  const [nameInput, setNameInput] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidates | null>(null);
  const storedName = feed.customTitle ?? '';
  const name = nameInput ?? storedName;
  const url = urlInput ?? feed.url;
  const urlEmpty = url.trim() === '';
  const nameChanged = name.trim() !== storedName;
  const urlChanged = url !== feed.url;

  // Saves the URL (`target`, typed or picked) when it changed, then the name. Returns false when
  // something failed, with the error shown.
  const saveAll = async (target: string | null, options?: AddFeedOptions): Promise<boolean> => {
    if (target !== null) {
      const result = await changeFeedUrlById(feed.id, target, options);
      if (result.kind === 'candidates') {
        setCandidates(result);
        return false;
      }
      if (result.kind === 'already-following') {
        setError(strings.addFeed.alreadyFollowing);
        return false;
      }
      if (result.kind !== 'updated' && result.kind !== 'unchanged') {
        setError(addFeedErrorMessage(result));
        return false;
      }
    }
    if (nameChanged) {
      await renameFeedById(feed.id, name);
    }
    return true;
  };

  const save = async (target: string | null, options?: AddFeedOptions) => {
    if (saving) {
      return;
    }
    setError(null);
    onSavingChange(true);
    try {
      if (!(await saveAll(target, options))) {
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: FEEDS_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: READING_LIST_QUERY_KEY }),
      ]);
      void requestAnalysis();
    } catch {
      setError(addFeedErrorMessage({ kind: 'save-failed' }));
      return;
    } finally {
      onSavingChange(false);
    }
    setCandidates(null);
    setNameInput(null);
    setUrlInput(null);
    await toast({ message: strings.feedSettings.saved, anchor: TAB_BAR_ID });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!urlEmpty && (nameChanged || urlChanged)) {
      void save(urlChanged ? url : null);
    }
  };

  const status = (
    <>
      {saving && (
        <IonText color="medium">
          <p role="status">{strings.feedSettings.saving}</p>
        </IonText>
      )}
      {error !== null && (
        <IonText color="danger">
          <p role="alert">{error}</p>
        </IonText>
      )}
    </>
  );

  return (
    <IonList lines="none">
      <IonListHeader>
        <IonLabel>{feed.displayName}</IonLabel>
      </IonListHeader>
      <form className="feed-settings-form" noValidate onSubmit={submit}>
        <IonInput
          label={strings.feedSettings.nameLabel}
          labelPlacement="stacked"
          fill="outline"
          placeholder={feed.title}
          helperText={strings.feedSettings.nameHelper}
          value={name}
          disabled={saving}
          onIonInput={(event) => setNameInput(event.detail.value ?? '')}
        />
        <IonInput
          className={urlEmpty ? 'feed-settings-url ion-invalid ion-touched' : 'feed-settings-url'}
          label={strings.feedSettings.urlLabel}
          labelPlacement="stacked"
          fill="outline"
          type="url"
          inputmode="url"
          errorText={strings.feedSettings.urlRequired}
          value={url}
          disabled={saving}
          onIonInput={(event) => setUrlInput(event.detail.value ?? '')}
        />
        {candidates === null && status}
        <IonButton
          className="feed-settings-save"
          type="submit"
          expand="block"
          disabled={saving || urlEmpty || !(nameChanged || urlChanged)}
        >
          {strings.feedSettings.save}
        </IonButton>
      </form>
      <IonModal
        isOpen={candidates !== null}
        onDidDismiss={() => {
          setCandidates(null);
          setError(null);
        }}
        canDismiss={!saving}
        initialBreakpoint={PICKER_BREAKPOINT}
        breakpoints={[0, PICKER_BREAKPOINT, 1]}
        expandToScroll={false}
      >
        <IonContent className="ion-padding">
          {candidates !== null && (
            <FeedPicker
              site={candidates.site}
              feeds={candidates.feeds}
              busy={saving}
              onAdd={(chosen) => void save(chosen, { discover: false })}
              onChangeUrl={() => setCandidates(null)}
            >
              {status}
            </FeedPicker>
          )}
        </IonContent>
      </IonModal>
    </IonList>
  );
}

// The Source country section (D-06): the country the feed's articles are sent with, the app's
// suggestion until the user picks one in the picker. A pick is saved at once, apart from the Feed
// section's form, and shows at once; a failed write puts the previous value back and says so.
function FeedSourceCountry({ feed, toast }: { feed: FeedWithStats; toast: AppToastFn }) {
  const queryClient = useQueryClient();
  const { feedSettings } = strings;
  const [open, setOpen] = useState(false);
  // The country as picked (null for none), or null to show the stored value.
  const [picked, setPicked] = useState<{ code: string | null } | null>(null);
  const code = picked === null ? feed.sourceCountry : picked.code;
  const suggested = picked === null && !feed.sourceCountryChosen;

  const select = async (next: string | null) => {
    setOpen(false);
    const previous = picked;
    setPicked({ code: next });
    try {
      await setFeedSourceCountry(feed.id, next);
    } catch {
      setPicked(previous);
      await toast({ message: feedSettings.countrySaveFailed, anchor: TAB_BAR_ID });
      return;
    }
    await queryClient.invalidateQueries({ queryKey: FEEDS_QUERY_KEY });
  };

  return (
    <IonList lines="none">
      <IonListHeader>
        <IonLabel>{feedSettings.countryHeader}</IonLabel>
      </IonListHeader>
      <IonItem button detail className="feed-settings-country" onClick={() => setOpen(true)}>
        <IonIcon slot="start" icon={globeOutline} aria-hidden="true" />
        <IonLabel className="feed-settings-country-label">{feedSettings.countryLabel}</IonLabel>
        <IonNote slot="end" className="feed-settings-country-value">
          <span className="feed-settings-country-name">
            {code === null ? feedSettings.countryNone : countryName(code)}
          </span>
          {suggested && (
            <span className="feed-settings-country-suggested">{feedSettings.countrySuggested}</span>
          )}
        </IonNote>
      </IonItem>
      <p className="feed-settings-country-helper">{feedSettings.countryHelp}</p>
      {code === null && (
        <p className="feed-settings-country-helper">{feedSettings.countryNoneHelp}</p>
      )}
      <CountryPicker
        isOpen={open}
        current={code}
        onSelect={(next) => void select(next)}
        onClose={() => setOpen(false)}
      />
    </IonList>
  );
}

// The Full article section: "Always fetch full article", saved as soon as it is toggled, apart from
// the Feed section's form. The new state shows at once and goes back when the write fails.
function FeedFullArticle({ feed }: { feed: FeedWithStats }) {
  const queryClient = useQueryClient();
  const { feedSettings } = strings;
  // The state as toggled, or null to show the stored value.
  const [toggled, setToggled] = useState<boolean | null>(null);
  const checked = toggled ?? feed.fullArticle;

  const change = async (on: boolean) => {
    const previous = checked;
    setToggled(on);
    try {
      await setFeedFullArticle(feed.id, on);
    } catch {
      setToggled(previous);
    }
    await queryClient.invalidateQueries({ queryKey: FEEDS_QUERY_KEY });
  };

  return (
    <IonList lines="none">
      <IonListHeader>
        <IonLabel>{feedSettings.fullArticleHeader}</IonLabel>
      </IonListHeader>
      <IonItem>
        <IonToggle
          className="feed-settings-full-article-toggle"
          checked={checked}
          justify="space-between"
          onIonChange={(event) => void change(event.detail.checked)}
        >
          {feedSettings.fullArticle}
        </IonToggle>
      </IonItem>
      <p className="feed-settings-full-article-helper">{feedSettings.fullArticleHelper}</p>
    </IonList>
  );
}

// The Status section: when the feed was last fetched, when it last brought new articles, and the
// last fetch's error, from its health columns.
function FeedStatus({ feed }: { feed: FeedWithStats }) {
  const { feedSettings } = strings;
  const now = Date.now();
  const hint = feedHealthHint(feed, now);
  const rows = [
    {
      label: feedSettings.lastChecked,
      value:
        feed.lastFetchedAt === null
          ? feedSettings.never
          : dateTimeFormat.format(feed.lastFetchedAt),
    },
    {
      label: feedSettings.lastNewArticle,
      value:
        feed.lastNewArticleAt === null
          ? feedSettings.never
          : formatRelativeTime(feed.lastNewArticleAt, now),
    },
    {
      label: feedSettings.lastError,
      value:
        feed.lastError === null
          ? feedSettings.none
          : feedErrorMessage(feed.lastError, feed.lastErrorStatus),
      danger: feed.lastError !== null,
    },
  ];

  return (
    <IonList className="feed-settings-status">
      <IonListHeader>
        <IonLabel>{feedSettings.statusHeader}</IonLabel>
      </IonListHeader>
      {rows.map((row) => (
        <IonItem key={row.label}>
          <IonLabel className="feed-settings-status-label">{row.label}</IonLabel>
          <IonNote
            className="feed-settings-status-value"
            slot="end"
            color={row.danger ? 'danger' : undefined}
          >
            {row.value}
          </IonNote>
        </IonItem>
      ))}
      {hint.kind === 'stale' && (
        <p className="feed-settings-stale">{format(feedSettings.stale, { days: hint.days })}</p>
      )}
    </IonList>
  );
}

// A feed's settings (/feeds/:feedId/settings), pushed from its Feeds-tab row or its list's ⋮ menu
// (D-17): its name and URL, its health, and Remove. An id that is not a positive integer, or a feed
// that does not exist once the feeds are read, shows Feed not found; while they load, nothing.
export function FeedSettings() {
  const { feedId: param } = useParams();
  const feedId = parseFeedId(param);
  const { data: feeds } = useFeeds();
  const queryClient = useQueryClient();
  const router = useIonRouter();
  const toast = useAppToast();
  const [presentAlert] = useIonAlert();
  const [saving, setSaving] = useState(false);
  // Set once the feed is removed, so the page keeps showing it while it leaves.
  const [removed, setRemoved] = useState<FeedWithStats | null>(null);
  const feed =
    removed ?? (feedId === null ? undefined : feeds?.find((candidate) => candidate.id === feedId));
  const notFound = feedId === null || (feeds !== undefined && feed === undefined);
  const { feedSettings } = strings;

  // Brings the suggested countries up to date with what refreshes have learned since, and shows
  // them. A failure leaves the stored ones.
  useEffect(() => {
    applyFeedSuggestions().then(
      () => queryClient.invalidateQueries({ queryKey: FEEDS_QUERY_KEY }),
      () => {},
    );
  }, [queryClient]);

  // Removes the feed (saved articles stay in Saved), then goes back to the Feeds tab as its root.
  // A failed removal changes nothing and says so.
  const remove = async (target: FeedWithStats) => {
    try {
      await removeFeedById(target.id);
    } catch {
      await toast({ message: feedSettings.removeFailed, anchor: TAB_BAR_ID });
      return;
    }
    setRemoved(target);
    void queryClient.invalidateQueries({ queryKey: FEEDS_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: READING_LIST_QUERY_KEY });
    router.push(TAB_PATHS.feeds, 'root');
    await toast({
      message: format(feedSettings.removed, { feed: target.displayName }),
      anchor: TAB_BAR_ID,
    });
  };

  const confirmRemove = (target: FeedWithStats) =>
    void presentAlert({
      header: feedSettings.removeHeader,
      message: format(feedSettings.removeMessage, { feed: target.displayName }),
      buttons: [
        { text: feedSettings.keepFeed, role: 'cancel' },
        {
          text: feedSettings.removeConfirm,
          role: 'destructive',
          cssClass: 'alert-button-danger',
          handler: () => void remove(target),
        },
      ],
    });

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton
              text={strings.common.back}
              defaultHref={feedId === null ? TAB_PATHS.feeds : feedPath(feedId)}
            />
          </IonButtons>
          <IonTitle>{feedSettings.title}</IonTitle>
          {saving && <IonProgressBar type="indeterminate" />}
        </IonToolbar>
      </IonHeader>
      <IonContent>
        {notFound && (
          <EmptyState
            icon={helpCircleOutline}
            heading={strings.emptyStates.feedNotFound.heading}
            body={strings.emptyStates.feedNotFound.body}
          />
        )}
        {feed !== undefined && (
          <>
            <FeedForm
              key={feed.id}
              feed={feed}
              saving={saving}
              onSavingChange={setSaving}
              toast={toast}
            />
            <FeedSourceCountry key={`country-${feed.id}`} feed={feed} toast={toast} />
            <FeedFullArticle key={`full-article-${feed.id}`} feed={feed} />
            <FeedStatus feed={feed} />
            <div className="feed-settings-remove">
              <IonButton
                expand="block"
                fill="outline"
                color="danger"
                disabled={saving}
                onClick={() => confirmRemove(feed)}
              >
                <IonIcon slot="start" icon={trashOutline} aria-hidden="true" />
                {feedSettings.remove}
              </IonButton>
            </div>
          </>
        )}
      </IonContent>
    </IonPage>
  );
}
