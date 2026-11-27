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
import { useState } from 'react';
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
// with a search that ignores case and accents. A tap saves and closes.
export function CountryPicker({ isOpen, current, onSelect, onClose }: Props) {
  const { countryPicker } = strings.feedSettings;
  const [query, setQuery] = useState('');
  const search = searchKey(query.trim());
  const matches = search === '' ? COUNTRIES : COUNTRIES.filter((c) => c.key.includes(search));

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
          <IonTitle>{countryPicker.title}</IonTitle>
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
            <IonRadioGroup
              value={current ?? NO_COUNTRY}
              onIonChange={(event) => {
                const value = event.detail.value as string;
                onSelect(value === NO_COUNTRY ? null : value);
              }}
            >
              {search === '' && (
                <IonItem>
                  <IonRadio
                    className="country-picker-radio"
                    value={NO_COUNTRY}
                    justify="space-between"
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
