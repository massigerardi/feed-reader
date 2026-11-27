import { IonButton, IonIcon, IonSpinner, useIonRouter } from '@ionic/react';
import {
  alertCircleOutline,
  cloudOfflineOutline,
  pauseCircleOutline,
  timeOutline,
} from 'ionicons/icons';
import { type AnalysisTone, analysisMessage } from '../analysisMessages';
import { useAnalysisStatus } from '../analysisStatus';
import { AI_CONNECT_PATH } from '../tabBar';
import './AnalysisStatusSlot.css';

const ICONS: Record<Exclude<AnalysisTone, 'running'>, string> = {
  danger: alertCircleOutline,
  cap: pauseCircleOutline,
  offline: cloudOfflineOutline,
  retry: timeOutline,
};

// The analysis status under a list's toolbar (UI-SPEC "Analysis status slot"): one message, or
// nothing. It cannot be dismissed; it leaves when its cause ends.
export function AnalysisStatusSlot() {
  const message = analysisMessage(useAnalysisStatus());
  const router = useIonRouter();

  if (message === null) {
    return null;
  }
  return (
    <div className="analysis-status" role="status">
      {message.tone === 'running' ? (
        <IonSpinner className="analysis-status-icon" name="circular" aria-hidden="true" />
      ) : (
        <IonIcon
          className="analysis-status-icon"
          icon={ICONS[message.tone]}
          color={message.tone === 'danger' ? 'danger' : 'medium'}
          aria-hidden="true"
        />
      )}
      <p className="analysis-status-text">{message.text}</p>
      {message.action !== null && (
        <IonButton
          className="analysis-status-action"
          fill="clear"
          onClick={() => router.push(AI_CONNECT_PATH)}
        >
          {message.action.label}
        </IonButton>
      )}
    </div>
  );
}
