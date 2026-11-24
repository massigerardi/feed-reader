import { newspaperOutline } from 'ionicons/icons';
import { strings } from '../strings';
import { EmptyState } from './EmptyState';

type Props = {
  onAddFeed: () => void;
};

// The List and Feeds tabs' empty state while no feed is saved, linking to the add-feed sheet.
export function FirstRunEmptyState({ onAddFeed }: Props) {
  const { firstRun } = strings.emptyStates;
  return (
    <EmptyState
      icon={newspaperOutline}
      heading={firstRun.heading}
      body={firstRun.body}
      actions={[{ label: firstRun.addFeed, onClick: onAddFeed, fill: 'solid' }]}
    />
  );
}
