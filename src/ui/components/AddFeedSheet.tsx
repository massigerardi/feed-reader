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
import { type FormEvent, useState } from 'react';
import { type AddFeedResult, addFeedByUrl } from '../../services/feeds';
import { addFeedErrorMessage } from '../addFeedMessages';
import { FEEDS_QUERY_KEY } from '../feedsQuery';
import { READING_LIST_QUERY_KEY } from '../readingListQuery';
import { strings } from '../strings';
import { TAB_BAR_ID } from '../tabBar';
import './AddFeedSheet.css';

type Props = {
  isOpen: boolean;
  onClose: () => void;
};

// The add-feed sheet both tabs open. It validates and saves in one step, then shows the Feeds tab.
export function AddFeedSheet({ isOpen, onClose }: Props) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const router = useIonRouter();
  const [presentToast] = useIonToast();
  const { mutateAsync, isPending } = useMutation({ mutationFn: addFeedByUrl });

  const showFeeds = () => {
    onClose();
    if (router.routeInfo.pathname !== '/feeds') {
      router.push('/feeds', 'none');
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (isPending) {
      return;
    }
    setError(null);
    let result: AddFeedResult;
    try {
      result = await mutateAsync(url);
    } catch {
      setError(addFeedErrorMessage({ kind: 'save-failed' }));
      return;
    }
    if (result.kind === 'added') {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: FEEDS_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: READING_LIST_QUERY_KEY }),
      ]);
      showFeeds();
    } else if (result.kind === 'already-following') {
      await presentToast({
        message: strings.addFeed.alreadyFollowing,
        duration: 2500,
        positionAnchor: TAB_BAR_ID,
      });
      showFeeds();
    } else {
      setError(addFeedErrorMessage(result));
    }
  };

  const reset = () => {
    setUrl('');
    setError(null);
    onClose();
  };

  return (
    <IonModal
      isOpen={isOpen}
      onDidDismiss={reset}
      canDismiss={!isPending}
      initialBreakpoint={0.5}
      breakpoints={[0, 0.5, 1]}
    >
      <IonHeader>
        <IonToolbar>
          <IonTitle>{strings.addFeed.title}</IonTitle>
          {isPending && <IonProgressBar type="indeterminate" />}
        </IonToolbar>
      </IonHeader>
      <IonContent className="ion-padding">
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
          <div className="add-feed-actions">
            <IonButton fill="clear" disabled={isPending} onClick={onClose}>
              {strings.addFeed.cancel}
            </IonButton>
            <IonButton type="submit" disabled={isPending}>
              {strings.addFeed.add}
            </IonButton>
          </div>
        </form>
      </IonContent>
    </IonModal>
  );
}
