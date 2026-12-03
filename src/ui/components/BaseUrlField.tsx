import { IonIcon, IonInput } from '@ionic/react';
import { warningOutline } from 'ionicons/icons';
import { type BaseUrlCheck, checkBaseUrl } from '../../services/analysis';
import { strings } from '../strings';

// The address error in the catalog's words, or null for an allowed address.
function addressError(check: BaseUrlCheck): string | null {
  if (check.ok) {
    return null;
  }
  const { errors } = strings.ai.connect;
  switch (check.reason) {
    case 'invalid':
      return errors.addressInvalid;
    case 'has-credentials':
      return errors.addressExtras;
    case 'public-http':
      return errors.addressHttp;
  }
}

type BaseUrlFieldProps = {
  value: string;
  // The last check shown under the field, from a blur or a submit; null while it is edited.
  shown: BaseUrlCheck | null;
  disabled: boolean;
  onChange: (value: string) => void;
  onBlurCheck: (check: BaseUrlCheck) => void;
};

// A compatible server's base URL, checked with the policy the runs use (D-18), and the cleartext
// warning for a local http address.
export function BaseUrlField({ value, shown, disabled, onChange, onBlurCheck }: BaseUrlFieldProps) {
  const copy = strings.ai.connect;
  const shownError = shown === null ? null : addressError(shown);
  const address = checkBaseUrl(value);
  return (
    <>
      <IonInput
        className={
          shownError === null ? 'ai-connect-address' : 'ai-connect-address ion-invalid ion-touched'
        }
        label={copy.addressLabel}
        labelPlacement="stacked"
        fill="outline"
        type="url"
        inputmode="url"
        autocomplete="off"
        autocorrect={false}
        spellcheck={false}
        placeholder={copy.addressPlaceholder}
        errorText={shownError ?? undefined}
        value={value}
        disabled={disabled}
        onIonInput={(event) => onChange(event.detail.value ?? '')}
        // The element's own value: a blur right after typing can come before the re-render.
        onIonBlur={(event) => onBlurCheck(checkBaseUrl(String(event.target.value ?? '')))}
      />
      {/* Shown as soon as the address is a local http one, so it is read before any save. */}
      {address.ok && address.cleartext && (
        <p className="ai-connect-cleartext" role="status">
          <IonIcon icon={warningOutline} aria-hidden="true" />
          {copy.cleartext}
        </p>
      )}
    </>
  );
}
