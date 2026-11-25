import { IonButton, IonButtons, IonFooter, IonIcon, IonSpinner, IonToolbar } from '@ionic/react';
import { bookmark, bookmarkOutline, chevronBack, chevronForward } from 'ionicons/icons';
import { strings } from '../strings';

// The footer toolbar's id. The reader's toasts anchor to it so they never cover it (UI-SPEC I-8).
export const READER_FOOTER_ID = 'reader-footer';

// A Next or Previous button: loading while its neighbour is unknown, none at the end of the list.
export type PageButton = { state: 'loading' | 'ready' | 'none'; onClick: () => void };

type Props = {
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
// positions, ‹ Prev · Share · Aa · Save · Next ›. Share (READ-07) and Aa (READ-04) are still empty,
// so the other buttons never move when they arrive.
export function ReaderFooter({ saved, onToggleSaved, previous, next }: Props) {
  return (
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
          <div />
          <div />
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
  );
}
