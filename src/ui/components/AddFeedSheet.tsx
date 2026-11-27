import {
  IonButton,
  IonContent,
  IonHeader,
  IonInput,
  IonModal,
  IonProgressBar,
  IonText,
  IonTitle,
  IonToolbar,
  useIonRouter,
  useIonToast,
} from '@ionic/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useRef, useState } from 'react';
import { requestAnalysis } from '../../services/analysis';
import { type AddFeedOptions, type AddFeedResult, addFeedByUrl } from '../../services/feeds';
import { addFeedErrorMessage } from '../addFeedMessages';
import { FEEDS_QUERY_KEY } from '../feedsQuery';
import { READING_LIST_QUERY_KEY } from '../readingListQuery';
import { strings } from '../strings';
import { TAB_BAR_ID } from '../tabBar';
import { FeedPicker } from './FeedPicker';
import './AddFeedSheet.css';

type Props = {
  isOpen: boolean;
  onClose: () => void;
};

type Candidates = Extract<AddFeedResult, { kind: 'candidates' }>;

const URL_BREAKPOINT = 0.5;
const PICKER_BREAKPOINT = 0.75;

// The add-feed sheet both tabs open. A feed URL, or a site with one feed, is validated and saved
// in one step; a site with several feeds moves on to a picker. Then it shows the Feeds tab.
export function AddFeedSheet({ isOpen, onClose }: Props) {
  const [url, setUrl] = useState('');
  const [step, setStep] = useState<'url' | 'picker'>('url');
  const [candidates, setCandidates] = useState<Candidates | null>(null);
  const [error, setError] = useState<string | null>(null);
  const modal = useRef<HTMLIonModalElement>(null);
  const queryClient = useQueryClient();
  const router = useIonRouter();
  const [presentToast] = useIonToast();
  const { mutateAsync, isPending } = useMutation({
    mutationFn: ({ input, options }: { input: string; options?: AddFeedOptions }) =>
      addFeedByUrl(input, options),
  });

  const showFeeds = () => {
    onClose();
    if (router.routeInfo.pathname !== '/feeds') {
      router.push('/feeds', 'none');
    }
  };

  const add = async (input: string, options?: AddFeedOptions) => {
    if (isPending) {
      return;
    }
    setError(null);
    let result: AddFeedResult;
    try {
      result = await mutateAsync({ input, options });
    } catch {
      setError(addFeedErrorMessage({ kind: 'save-failed' }));
      return;
    }
    if (result.kind === 'added') {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: FEEDS_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: READING_LIST_QUERY_KEY }),
      ]);
      void requestAnalysis();
      showFeeds();
    } else if (result.kind === 'already-following') {
      await presentToast({
        message: strings.addFeed.alreadyFollowing,
        duration: 2500,
        positionAnchor: TAB_BAR_ID,
      });
      showFeeds();
    } else if (result.kind === 'candidates') {
      setCandidates(result);
      setStep('picker');
      await modal.current?.setCurrentBreakpoint(PICKER_BREAKPOINT);
    } else {
      setError(addFeedErrorMessage(result));
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (url.trim() !== '') {
      void add(url);
    }
  };

  const changeUrl = async () => {
    setError(null);
    setStep('url');
    await modal.current?.setCurrentBreakpoint(URL_BREAKPOINT);
  };

  const reset = () => {
    setUrl('');
    setStep('url');
    setCandidates(null);
    setError(null);
    onClose();
  };

  const status = (
    <>
      {isPending && (
        <IonText color="medium">
          <p role="status">{strings.addFeed.adding}</p>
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
    <IonModal
      ref={modal}
      isOpen={isOpen}
      onDidDismiss={reset}
      canDismiss={!isPending}
      initialBreakpoint={URL_BREAKPOINT}
      breakpoints={[0, URL_BREAKPOINT, PICKER_BREAKPOINT, 1]}
      expandToScroll={false}
    >
      <IonHeader>
        <IonToolbar>
          <IonTitle>{strings.addFeed.title}</IonTitle>
          {isPending && <IonProgressBar type="indeterminate" />}
        </IonToolbar>
      </IonHeader>
      <IonContent className="ion-padding">
        {step === 'picker' && candidates !== null ? (
          <FeedPicker
            site={candidates.site}
            feeds={candidates.feeds}
            busy={isPending}
            onAdd={(chosen) => void add(chosen, { discover: false })}
            onChangeUrl={() => void changeUrl()}
          >
            {status}
          </FeedPicker>
        ) : (
          <form noValidate onSubmit={submit}>
            <IonInput
              label={strings.addFeed.urlLabel}
              labelPlacement="stacked"
              fill="outline"
              type="url"
              inputmode="url"
              placeholder={strings.addFeed.urlPlaceholder}
              value={url}
              disabled={isPending}
              onIonInput={(event) => setUrl(event.detail.value ?? '')}
            />
            {status}
            <div className="add-feed-actions">
              <IonButton fill="clear" disabled={isPending} onClick={onClose}>
                {strings.addFeed.cancel}
              </IonButton>
              <IonButton type="submit" disabled={isPending || url.trim() === ''}>
                {strings.addFeed.add}
              </IonButton>
            </div>
          </form>
        )}
      </IonContent>
    </IonModal>
  );
}
