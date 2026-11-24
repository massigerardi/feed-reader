import { IonButton, IonItem, IonList, IonRadio, IonRadioGroup } from '@ionic/react';
import { type ReactNode, useState } from 'react';
import type { FeedCandidate } from '../../services/feeds';
import { format, plural, strings } from '../strings';
// The actions row shares the add-feed sheet's layout.
import './AddFeedSheet.css';
import './FeedPicker.css';

type Props = {
  site: string;
  feeds: FeedCandidate[];
  busy: boolean;
  onAdd: (url: string) => void;
  onChangeUrl: () => void;
  // Status and error lines, shown between the list and the actions.
  children?: ReactNode;
};

const TYPE_LABELS: Record<FeedCandidate['type'], string> = {
  rss: strings.addFeed.picker.typeRss,
  atom: strings.addFeed.picker.typeAtom,
  rdf: strings.addFeed.picker.typeRdf,
  unknown: strings.addFeed.picker.typeUnknown,
};

// Single-choice list of discovered feeds, the first one preselected. The list scrolls on its own,
// so the actions stay in view however many feeds there are.
export function FeedPicker({ site, feeds, busy, onAdd, onChangeUrl, children }: Props) {
  const { picker } = strings.addFeed;
  const [chosen, setChosen] = useState(feeds[0].url);

  return (
    <div className="feed-picker">
      <h2 className="feed-picker-title">{picker.title}</h2>
      <p className="feed-picker-found">{plural(picker.found, feeds.length, { site })}</p>
      <IonList className="feed-picker-list">
        <IonRadioGroup value={chosen} onIonChange={(event) => setChosen(event.detail.value)}>
          {feeds.map((feed) => (
            <IonItem key={feed.url}>
              <IonRadio value={feed.url} disabled={busy} justify="start" labelPlacement="end">
                <span className="feed-picker-name">{feed.title ?? picker.untitled}</span>
                <span className="feed-picker-line">
                  {format(picker.line, { type: TYPE_LABELS[feed.type], url: feed.url })}
                </span>
              </IonRadio>
            </IonItem>
          ))}
        </IonRadioGroup>
      </IonList>
      {children}
      <div className="add-feed-actions">
        <IonButton fill="clear" disabled={busy} onClick={onChangeUrl}>
          {picker.changeUrl}
        </IonButton>
        <IonButton disabled={busy} onClick={() => onAdd(chosen)}>
          {picker.add}
        </IonButton>
      </div>
    </div>
  );
}
