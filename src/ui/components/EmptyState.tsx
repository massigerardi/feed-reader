import { IonButton, IonIcon } from '@ionic/react';
import './EmptyState.css';

type Action = {
  label: string;
  onClick: () => void;
  fill: 'solid' | 'outline';
};

type Props = {
  icon: string;
  heading: string;
  body: string;
  actions?: Action[];
};

// A screen with nothing to list: a muted icon, a heading, a line of guidance and the buttons that
// get past it, in a centred column (UI-SPEC "First-run and empty states"). Place it inside
// IonContent, so the refresher still works on it.
export function EmptyState({ icon, heading, body, actions = [] }: Props) {
  return (
    <div className="empty-state">
      <IonIcon className="empty-state-icon" icon={icon} aria-hidden="true" />
      <h2 className="empty-state-heading">{heading}</h2>
      <p className="empty-state-body">{body}</p>
      {actions.length > 0 && (
        <div className="empty-state-actions">
          {actions.map((action) => (
            <IonButton
              key={action.label}
              expand="block"
              fill={action.fill}
              onClick={action.onClick}
            >
              {action.label}
            </IonButton>
          ))}
        </div>
      )}
    </div>
  );
}
