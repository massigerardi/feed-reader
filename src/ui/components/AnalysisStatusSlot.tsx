import { IonButton, IonIcon, IonSpinner, useIonRouter } from '@ionic/react';
import {
  alertCircleOutline,
  cloudOfflineOutline,
  pauseCircleOutline,
  timeOutline,
} from 'ionicons/icons';
import { useLayoutEffect, useRef } from 'react';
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

type Props = {
  // Called before paint with the change in the slot's height, so the list can keep its rows still.
  onHeightChange: (delta: number) => void;
};

// The analysis status under a list's toolbar (UI-SPEC "Analysis status slot"): one message, or
// nothing. It cannot be dismissed; it leaves when its cause ends.
export function AnalysisStatusSlot({ onHeightChange }: Props) {
  const message = analysisMessage(useAnalysisStatus());
  const shown = message !== null;
  const router = useIonRouter();
  const ref = useRef<HTMLDivElement>(null);
  const height = useRef(0);
  const report = useRef(onHeightChange);
  report.current = onHeightChange;

  // A ResizeObserver runs after layout and before paint, and sees text wrapping change too.
  useLayoutEffect(() => {
    const element = shown ? ref.current : null;
    const next = element?.offsetHeight ?? 0;
    if (next !== height.current) {
      report.current(next - height.current);
      height.current = next;
    }
    if (element === null) {
      return;
    }
    const observer = new ResizeObserver(() => {
      const measured = element.offsetHeight;
      if (measured !== height.current) {
        report.current(measured - height.current);
        height.current = measured;
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [shown]);

  if (message === null) {
    return null;
  }
  return (
    <div ref={ref} className="analysis-status" role="status">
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
