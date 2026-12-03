import { IonButton, IonCard, IonIcon, useIonRouter } from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { sparklesOutline } from 'ionicons/icons';
import { useLayoutEffect, useRef } from 'react';
import { dismissSetupCard } from '../../services/analysis';
import { AI_SETUP_DISMISSED_QUERY_KEY, useEffectiveBackend, useSetupDismissed } from '../aiQuery';
import { useFeeds } from '../feedsQuery';
import { strings } from '../strings';
import { AI_CONNECT_PATH } from '../tabBar';
import './AiSetupCard.css';

type Props = {
  // The card's height with its margins, 0 while it is not shown: the list below starts there.
  onHeightChange: (height: number) => void;
};

// Whether the card shows: a feed exists, no AI backend is in effect and the card was never
// dismissed. Never while any of these is still loading.
function useSetupCardShown(): boolean {
  const { data: feeds } = useFeeds();
  const { backend } = useEffectiveBackend();
  const { data: dismissed } = useSetupDismissed();
  return feeds !== undefined && feeds.length > 0 && backend === 'none' && dismissed === false;
}

// The one pointer to AI setup without a backend (DIST-05, D-22, UI-SPEC "Setup card without a
// key"), placed in IonContent above the list so it scrolls away with it. Set up AI opens the
// connect page; Don't show again hides it for good, and so does connecting a key.
export function AiSetupCard({ onHeightChange }: Props) {
  const shown = useSetupCardShown();
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const slotRef = useRef<HTMLDivElement>(null);

  // Before paint, then on every resize. While the page is hidden the slot has no box: that is no
  // change.
  useLayoutEffect(() => {
    const slot = slotRef.current;
    if (!shown || slot === null) {
      onHeightChange(0);
      return;
    }
    const measure = () => {
      if (slot.getClientRects().length > 0) {
        onHeightChange(slot.offsetHeight);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(slot);
    return () => {
      observer.disconnect();
      onHeightChange(0);
    };
  }, [shown, onHeightChange]);

  // Hides the card at once, then stores the choice. A failed write keeps it hidden for this
  // session only.
  const dismiss = async () => {
    queryClient.setQueryData(AI_SETUP_DISMISSED_QUERY_KEY, true);
    try {
      await dismissSetupCard();
    } catch {
      // Nothing to show.
    }
  };

  if (!shown) {
    return null;
  }
  return (
    <div className="ai-setup-card-slot" ref={slotRef}>
      <IonCard className="ai-setup-card">
        <div className="ai-setup-card-title">
          <IonIcon className="ai-setup-card-icon" icon={sparklesOutline} aria-hidden="true" />
          <h2 className="ai-setup-card-heading">{strings.setupCard.heading}</h2>
        </div>
        <p className="ai-setup-card-body">{strings.setupCard.body}</p>
        <div className="ai-setup-card-actions">
          <IonButton fill="clear" color="medium" onClick={() => void dismiss()}>
            {strings.setupCard.dismiss}
          </IonButton>
          <IonButton onClick={() => router.push(AI_CONNECT_PATH)}>
            {strings.setupCard.setUp}
          </IonButton>
        </div>
      </IonCard>
    </div>
  );
}
