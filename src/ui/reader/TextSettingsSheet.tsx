import {
  IonContent,
  IonIcon,
  IonLabel,
  IonModal,
  IonRange,
  IonSegment,
  IonSegmentButton,
} from '@ionic/react';
import { textOutline } from 'ionicons/icons';
import { useSetTextSize, useSetTheme, useTextSize, useTheme } from '../appearanceQuery';
import { strings } from '../strings';
import {
  DEFAULT_TEXT_STEP,
  READER_TEXT_MULTIPLIERS,
  type ThemePreference,
} from '../theme/appTheme';
import './TextSettingsSheet.css';

const THEME_LABEL_ID = 'text-sheet-theme-label';

// The sheet's one breakpoint. The backdrop starts there too, so the article stays visible and
// undimmed under the sheet and every change shows on it at once.
const BREAKPOINT = 0.4;

type Props = {
  isOpen: boolean;
  onClose: () => void;
};

// The reader's Aa sheet (UI-SPEC "Aa sheet", D-08): the theme for the whole app and the reader
// text size, the same values Settings shows.
export function TextSettingsSheet({ isOpen, onClose }: Props) {
  const { data: theme } = useTheme();
  const setTheme = useSetTheme();
  const { data: textSize } = useTextSize();
  const setTextSize = useSetTextSize();

  return (
    <IonModal
      className="text-sheet"
      isOpen={isOpen}
      onDidDismiss={onClose}
      breakpoints={[0, BREAKPOINT]}
      initialBreakpoint={BREAKPOINT}
      backdropBreakpoint={BREAKPOINT}
      // The controls scroll inside the sheet where they do not fit, such as in landscape.
      expandToScroll={false}
    >
      <IonContent>
        <div className="text-sheet-content">
          <h2 className="text-sheet-title">{strings.textSheet.title}</h2>
          <p id={THEME_LABEL_ID} className="text-sheet-label">
            {strings.textSheet.theme}
          </p>
          <IonSegment
            aria-labelledby={THEME_LABEL_ID}
            value={theme ?? 'system'}
            onIonChange={(event) => void setTheme(event.detail.value as ThemePreference)}
          >
            <IonSegmentButton value="light">
              <IonLabel>{strings.textSheet.light}</IonLabel>
            </IonSegmentButton>
            <IonSegmentButton value="dark">
              <IonLabel>{strings.textSheet.dark}</IonLabel>
            </IonSegmentButton>
            <IonSegmentButton value="system">
              <IonLabel>{strings.textSheet.system}</IonLabel>
            </IonSegmentButton>
          </IonSegment>
          <p className="text-sheet-label" aria-hidden="true">
            {strings.textSheet.textSize}
          </p>
          <IonRange
            // The knob is in the range's shadow root, which an id reference cannot reach.
            aria-label={strings.textSheet.textSize}
            min={0}
            max={READER_TEXT_MULTIPLIERS.length - 1}
            step={1}
            snaps
            ticks
            value={textSize ?? DEFAULT_TEXT_STEP}
            onIonChange={(event) => void setTextSize(event.detail.value as number)}
          >
            <IonIcon
              slot="start"
              className="text-sheet-smaller"
              icon={textOutline}
              aria-label={strings.textSheet.smaller}
            />
            <IonIcon
              slot="end"
              className="text-sheet-larger"
              icon={textOutline}
              aria-label={strings.textSheet.larger}
            />
          </IonRange>
        </div>
      </IonContent>
    </IonModal>
  );
}
