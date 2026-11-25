import { IonButton, IonButtons, IonFooter, IonIcon, IonSpinner, IonToolbar } from '@ionic/react';
import {
  bookmark,
  bookmarkOutline,
  chevronBack,
  chevronForward,
  shareSocialOutline,
  textOutline,
} from 'ionicons/icons';
import { useState } from 'react';
import { strings } from '../strings';
import { TextSettingsSheet } from './TextSettingsSheet';

// The footer toolbar's id. The reader's toasts anchor to it so they never cover it (UI-SPEC I-8).
export const READER_FOOTER_ID = 'reader-footer';

// A Next or Previous button: loading while its neighbour is unknown, none at the end of the list.
export type PageButton = { state: 'loading' | 'ready' | 'none'; onClick: () => void };

type Props = {
  // False when the article has no link: Share is then disabled, with no fallback URL.
  canShare: boolean;
  onShare: () => void;
  saved: boolean;
  onToggleSaved: () => void;
  previous: PageButton;
  next: PageButton;
};

function PageButtonView({
  button,
  icon,
  label,
  className,
}: {
  button: PageButton;
  icon: string;
  label: string;
  className: string;
}) {
  return (
    <IonButton
      className={`reader-footer-button ${className}`}
      fill="clear"
      aria-label={label}
      disabled={button.state === 'none'}
      onClick={button.onClick}
    >
      {button.state === 'loading' ? (
        <IonSpinner slot="icon-only" name="circular" aria-hidden="true" />
      ) : (
        <IonIcon slot="icon-only" icon={icon} aria-hidden="true" />
      )}
    </IonButton>
  );
}

// The reader's bottom toolbar on the secondary surface (UI-SPEC "Footer toolbar"): five equal
// positions, ‹ Prev · Share · Aa · Save · Next ›. Share (READ-07) opens the share sheet with the
// article's title and link, and is disabled when it has no link. Aa (READ-04) opens the sheet with
// the theme and the reader text size.
export function ReaderFooter({ canShare, onShare, saved, onToggleSaved, previous, next }: Props) {
  const [textSettingsOpen, setTextSettingsOpen] = useState(false);
  return (
    <>
      <IonFooter className="reader-footer">
        <IonToolbar id={READER_FOOTER_ID}>
          <div className="reader-footer-positions">
            <IonButtons>
              <PageButtonView
                button={previous}
                icon={chevronBack}
                label={strings.reader.previous}
                className="reader-footer-previous"
              />
            </IonButtons>
            <IonButtons>
              <IonButton
                className="reader-footer-button reader-footer-share"
                fill="clear"
                aria-label={strings.reader.share}
                disabled={!canShare}
                onClick={onShare}
              >
                <IonIcon slot="icon-only" icon={shareSocialOutline} aria-hidden="true" />
              </IonButton>
            </IonButtons>
            <IonButtons>
              <IonButton
                className="reader-footer-button reader-footer-text"
                fill="clear"
                aria-label={strings.reader.textSettings}
                onClick={() => setTextSettingsOpen(true)}
              >
                <IonIcon slot="icon-only" icon={textOutline} aria-hidden="true" />
              </IonButton>
            </IonButtons>
            <IonButtons>
              <IonButton
                className="reader-footer-button reader-footer-save"
                fill="clear"
                aria-label={saved ? strings.reader.unsave : strings.reader.save}
                // A string: React gives custom elements a boolean as an empty or missing attribute.
                aria-pressed={saved ? 'true' : 'false'}
                color={saved ? 'primary' : undefined}
                onClick={onToggleSaved}
              >
                <IonIcon
                  slot="icon-only"
                  icon={saved ? bookmark : bookmarkOutline}
                  aria-hidden="true"
                />
              </IonButton>
            </IonButtons>
            <IonButtons>
              <PageButtonView
                button={next}
                icon={chevronForward}
                label={strings.reader.next}
                className="reader-footer-next"
              />
            </IonButtons>
          </div>
        </IonToolbar>
      </IonFooter>
      <TextSettingsSheet isOpen={textSettingsOpen} onClose={() => setTextSettingsOpen(false)} />
    </>
  );
}
