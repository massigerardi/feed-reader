import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonList,
  IonModal,
  IonRadio,
  IonRadioGroup,
  IonSearchbar,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { type KeyboardEvent, useState } from 'react';
import { COUNTRIES, searchKey } from '../countryNames';
import { format, strings } from '../strings';
import './CountryPicker.css';

// The radio value of No country: no country code is empty.
const NO_COUNTRY = '';

type Props = {
  isOpen: boolean;
  // The current source country, null for no country.
  current: string | null;
  // A tapped country (null for No country). The picker closes.
  onSelect: (code: string | null) => void;
  // Closed without a change: Keep current country, or Android back.
  onClose: () => void;
};

// The full-height source-country picker: No country first, then every country by localized name,
// with a search that ignores case and accents. A tap on any row saves and closes, the checked one
// too, so a suggested country can be confirmed as the user's choice. The tap is taken from the radio's
// own click, since the group's change event fires only for a different value; Space and Enter on a
// focused radio do the same, since an ion-radio gets no click from the keyboard. Arrow keys only
// move the selection.
export function CountryPicker({ isOpen, current, onSelect, onClose }: Props) {
  const { countryPicker } = strings.feedSettings;
  const [query, setQuery] = useState('');
  const search = searchKey(query.trim());
  const matches = search === '' ? COUNTRIES : COUNTRIES.filter((c) => c.key.includes(search));
  const onKey = (code: string | null) => (event: KeyboardEvent) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      onSelect(code);
    }
  };

  return (
    <IonModal
      className="country-picker"
      isOpen={isOpen}
      onDidDismiss={() => {
        setQuery('');
        onClose();
      }}
    >
      <IonHeader>
        <IonToolbar>
          {/* A block span, so the title wraps beside the long end button instead of being cut. */}
          <IonTitle>
            <span className="country-picker-title">{countryPicker.title}</span>
          </IonTitle>
          <IonButtons slot="end">
            <IonButton onClick={onClose}>{countryPicker.keep}</IonButton>
          </IonButtons>
        </IonToolbar>
        <IonToolbar>
          <IonSearchbar
            className="country-picker-search"
            placeholder={countryPicker.search}
            value={query}
            onIonInput={(event) => setQuery(event.detail.value ?? '')}
          />
        </IonToolbar>
      </IonHeader>
      <IonContent>
        {matches.length === 0 ? (
          <p className="country-picker-no-match">
            {format(countryPicker.noMatch, { query: query.trim() })}
          </p>
        ) : (
          <IonList className="country-picker-list">
            <IonRadioGroup value={current ?? NO_COUNTRY}>
              {search === '' && (
                <IonItem>
                  <IonRadio
                    className="country-picker-radio"
                    value={NO_COUNTRY}
                    justify="space-between"
                    onClick={() => onSelect(null)}
                    onKeyDown={onKey(null)}
                  >
                    {strings.feedSettings.countryNone}
                  </IonRadio>
                </IonItem>
              )}
              {matches.map((country) => (
                <IonItem key={country.code}>
                  <IonRadio
                    className="country-picker-radio"
                    value={country.code}
                    justify="space-between"
                    onClick={() => onSelect(country.code)}
                    onKeyDown={onKey(country.code)}
                  >
                    {country.name}
                  </IonRadio>
                </IonItem>
              ))}
            </IonRadioGroup>
          </IonList>
        )}
      </IonContent>
    </IonModal>
  );
}
