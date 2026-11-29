import { IonItem, IonLabel, IonList, IonListHeader, IonRadio, IonRadioGroup } from '@ionic/react';
import type { ProviderKind } from '../../core';
import { strings } from '../strings';

const PROVIDERS: readonly ProviderKind[] = ['anthropic', 'openai', 'compatible'];

type ProviderRadiosProps = {
  value: ProviderKind | null;
  disabled: boolean;
  onChange: (provider: ProviderKind) => void;
};

// The connect form's provider choice, with nothing preselected (no Google, D-26).
export function ProviderRadios({ value, disabled, onChange }: ProviderRadiosProps) {
  const copy = strings.ai.connect;
  return (
    <IonList className="ai-connect-providers" lines="none">
      {/* The header sits inside the group, so Ionic names the group after it on every render. */}
      <IonRadioGroup
        name="ai-provider"
        value={value}
        onIonChange={(event) => onChange(event.detail.value as ProviderKind)}
      >
        <IonListHeader>
          <IonLabel>{copy.providerHeader}</IonLabel>
        </IonListHeader>
        {PROVIDERS.map((provider) => (
          <IonItem key={provider}>
            <IonRadio
              className="ai-connect-provider"
              value={provider}
              justify="space-between"
              disabled={disabled}
            >
              <span className="ai-connect-provider-name">{strings.ai.providers[provider]}</span>
              {provider === 'compatible' && (
                <span className="ai-connect-provider-help">{copy.compatibleHelp}</span>
              )}
            </IonRadio>
          </IonItem>
        ))}
      </IonRadioGroup>
    </IonList>
  );
}
