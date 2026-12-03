import { IonButton, IonInput } from '@ionic/react';
import type { ProviderKind } from '../../core';
import { DEFAULT_MODELS } from '../../services/analysis';
import { format, strings } from '../strings';

type ModelFieldProps = {
  provider: ProviderKind;
  value: string;
  // Shows the required-model error once the field was left or the form submitted.
  touched: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
};

// The model to connect with (SET-04), required for every provider. Anthropic and OpenAI recommend
// their low-cost default; another model adds the cost note and Use recommended model, which puts the
// default back. A compatible server has no default.
export function ModelField({
  provider,
  value,
  touched,
  disabled,
  onChange,
  onBlur,
}: ModelFieldProps) {
  const copy = strings.ai.connect;
  const recommended = provider === 'compatible' ? null : DEFAULT_MODELS[provider];
  const trimmed = value.trim();
  const other = recommended !== null && trimmed !== '' && trimmed !== recommended;
  return (
    <div className="ai-connect-model-field">
      <IonInput
        className={
          touched && trimmed === ''
            ? 'ai-connect-model ion-invalid ion-touched'
            : 'ai-connect-model'
        }
        label={copy.modelLabel}
        labelPlacement="stacked"
        fill="outline"
        autocomplete="off"
        autocorrect={false}
        spellcheck={false}
        placeholder={copy.modelPlaceholder}
        errorText={copy.errors.modelRequired}
        value={value}
        disabled={disabled}
        onIonInput={(event) => onChange(event.detail.value ?? '')}
        onIonBlur={onBlur}
      />
      {recommended !== null && (
        <p className="ai-connect-recommended">{format(copy.recommended, { model: recommended })}</p>
      )}
      {other && (
        <>
          <p className="ai-connect-other-model">{copy.otherModel}</p>
          <IonButton
            className="ai-connect-use-recommended"
            type="button"
            fill="clear"
            disabled={disabled}
            onClick={() => onChange(recommended)}
          >
            {copy.useRecommended}
          </IonButton>
        </>
      )}
    </div>
  );
}
