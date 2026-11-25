import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonPage,
  IonRadio,
  IonRadioGroup,
  IonRange,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/react';
import type { CSSProperties } from 'react';
import {
  useLoadImages,
  useSetLoadImages,
  useSetTextSize,
  useSetTheme,
  useTextSize,
  useTheme,
} from '../appearanceQuery';
import { strings } from '../strings';
import { TAB_PATHS } from '../tabBar';
import {
  DEFAULT_TEXT_STEP,
  READER_TEXT_MULTIPLIERS,
  readerFontSizePx,
  type ThemePreference,
} from '../theme/appTheme';
import './Settings.css';

const THEME_LABEL_ID = 'settings-theme-label';

// The app's Settings (UI-SPEC "Settings page"), full screen above the tabs: the Appearance
// section with the theme for the whole app and the reader text size, with a preview at that size,
// which are the same values the reader's Aa sheet changes; and the Images section with Load images
// automatically (D-02). Each applies at once.
export function Settings() {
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
