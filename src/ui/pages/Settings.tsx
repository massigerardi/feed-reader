import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonPage,
  IonRadio,
  IonRadioGroup,
  IonRange,
  IonTitle,
  IonToggle,
  IonToolbar,
  useIonRouter,
} from '@ionic/react';
import { sparklesOutline } from 'ionicons/icons';
import type { CSSProperties } from 'react';
import type { AnalysisCondition } from '../../services/analysis';
import { useEffectiveBackend } from '../aiQuery';
import { useAnalysisStatus } from '../analysisStatus';
import {
  useLoadImages,
  useSetLoadImages,
  useSetTextSize,
  useSetTheme,
  useTextSize,
  useTheme,
} from '../appearanceQuery';
import { strings } from '../strings';
import { AI_SETTINGS_PATH, TAB_PATHS } from '../tabBar';
import {
  DEFAULT_TEXT_STEP,
  READER_TEXT_MULTIPLIERS,
  readerFontSizePx,
  type ThemePreference,
} from '../theme/appTheme';
import './Settings.css';

const THEME_LABEL_ID = 'settings-theme-label';

// The status conditions that stop analysis (UI-SPEC status priorities 1 to 7, and consent, D-32).
const PAUSED_CONDITIONS: readonly AnalysisCondition[] = [
  'consent',
  'missing-key',
  'auth',
  'quota',
  'bad-request',
  'redirect',
  'bad-address',
  'unusable',
  'cap',
  'offline',
];

// The AI analysis entry's note: Off with No AI, Paused while analysis is stopped, else the saved
// connection's provider; nothing while the backend and the connection are still being read.
function useAiNote(): string | null {
  const { backend, connection } = useEffectiveBackend();
  const { condition } = useAnalysisStatus();
  if (backend === undefined) {
    return null;
  }
  if (backend === 'none' || connection == null) {
    return strings.settings.aiOff;
  }
  if (PAUSED_CONDITIONS.includes(condition)) {
    return strings.settings.aiPaused;
  }
  return strings.ai.providers[connection.kind];
}

// The app's Settings (UI-SPEC "Settings page"), full screen above the tabs: the AI analysis entry,
// which opens the backend picker; the Appearance section with the theme for the whole app and the
// reader text size, with a preview at that size, which are the same values the reader's Aa sheet
// changes; and the Images section with Load images automatically (D-02). Each applies at once.
export function Settings() {
  const router = useIonRouter();
  const aiNote = useAiNote();
  const { data: theme } = useTheme();
  const setTheme = useSetTheme();
  const { data: textSize } = useTextSize();
  const setTextSize = useSetTextSize();
  const { data: loadImages } = useLoadImages();
  const setLoadImages = useSetLoadImages();
  const step = textSize ?? DEFAULT_TEXT_STEP;
  const previewStyle = { '--reader-font-size': `${readerFontSizePx(step)}px` } as CSSProperties;

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text={strings.common.back} defaultHref={TAB_PATHS.list} />
          </IonButtons>
          <IonTitle>{strings.settings.title}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <IonList lines="none">
          <IonListHeader>
            <IonLabel>{strings.settings.ai}</IonLabel>
          </IonListHeader>
          <IonItem button detail onClick={() => router.push(AI_SETTINGS_PATH)}>
            <IonIcon slot="start" icon={sparklesOutline} aria-hidden="true" />
            <IonLabel>{strings.settings.ai}</IonLabel>
            {aiNote !== null && (
              <IonNote slot="end" className="settings-ai-note">
                {aiNote}
              </IonNote>
            )}
          </IonItem>
        </IonList>
        <IonList lines="none">
          <IonListHeader>
            <IonLabel>{strings.settings.appearance}</IonLabel>
          </IonListHeader>
          <IonItem>
            <IonLabel id={THEME_LABEL_ID}>{strings.settings.theme}</IonLabel>
          </IonItem>
          <IonRadioGroup
            aria-labelledby={THEME_LABEL_ID}
            value={theme ?? 'system'}
            onIonChange={(event) => void setTheme(event.detail.value as ThemePreference)}
          >
            <IonItem>
              <IonRadio value="light" justify="space-between">
                {strings.settings.themeLight}
              </IonRadio>
            </IonItem>
            <IonItem>
              <IonRadio value="dark" justify="space-between">
                {strings.settings.themeDark}
              </IonRadio>
            </IonItem>
            <IonItem>
              <IonRadio value="system" justify="space-between">
                {strings.settings.themeSystem}
              </IonRadio>
            </IonItem>
          </IonRadioGroup>
          <IonItem>
            <IonLabel aria-hidden="true">{strings.settings.readerTextSize}</IonLabel>
          </IonItem>
          <IonItem>
            <IonRange
              // The knob is in the range's shadow root, which an id reference cannot reach.
              aria-label={strings.settings.readerTextSize}
              min={0}
              max={READER_TEXT_MULTIPLIERS.length - 1}
              step={1}
              snaps
              ticks
              value={step}
              onIonChange={(event) => void setTextSize(event.detail.value as number)}
            />
          </IonItem>
          <p className="settings-preview" style={previewStyle}>
            {strings.settings.textPreview}
          </p>
        </IonList>
        <IonList className="settings-list" lines="none">
          <IonListHeader>
            <IonLabel>{strings.settings.images}</IonLabel>
          </IonListHeader>
          <IonItem>
            <IonToggle
              className="settings-toggle"
              checked={loadImages === true}
              justify="space-between"
              onIonChange={(event) => void setLoadImages(event.detail.checked)}
            >
              {strings.settings.loadImages}
            </IonToggle>
          </IonItem>
          <p className="settings-helper">{strings.settings.loadImagesHelper}</p>
        </IonList>
      </IonContent>
    </IonPage>
  );
}
