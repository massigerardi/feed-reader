import { IonLabel, IonList, IonListHeader } from '@ionic/react';
import { strings } from '../strings';
import './Disclosure.css';

// What is sent to the AI provider and when (SET-07, D-10, D-11): the one copy of the disclosure,
// shown by the consent step and by the AI analysis page. A change to what toPromptInput sends
// changes these strings and raises CONSENT_VERSION.
export function Disclosure() {
  const disclosure = strings.ai.disclosure;
  return (
    <>
      <p>{disclosure.intro}</p>
      <p>{disclosure.listHeader}</p>
      <ul>
        <li>{disclosure.itemTitle}</li>
        <li>{disclosure.itemLink}</li>
        <li>{disclosure.itemCountry}</li>
        <li>{disclosure.itemRef}</li>
      </ul>
      <p>{disclosure.notSent}</p>
      <p>{disclosure.linkNote}</p>
      <p>{disclosure.when}</p>
      <p>{disclosure.cost}</p>
      <p>{disclosure.terms}</p>
    </>
  );
}

// The AI analysis page's What is sent section (UI-SPEC item 6), always shown: the disclosure on a
// secondary-surface block.
export function DisclosureSection() {
  return (
    <IonList className="ai-analysis-list disclosure-section" lines="none">
      <IonListHeader>
        <IonLabel>{strings.ai.disclosure.sectionTitle}</IonLabel>
      </IonListHeader>
      <div className="disclosure-block">
        <Disclosure />
      </div>
    </IonList>
  );
}
