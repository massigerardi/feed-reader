import {
  checkmarkDoneCircleOutline,
  documentTextOutline,
  hourglassOutline,
  pricetagOutline,
} from 'ionicons/icons';
import type { ListEmptyState as Kind } from '../emptyStateKind';
import { format, strings } from '../strings';
import { EmptyState } from './EmptyState';
import { FirstRunEmptyState } from './FirstRunEmptyState';

type Props = {
  kind: Kind;
  // The full name of the listed category, for the category states.
  categoryName: string;
  onAddFeed: () => void;
  onImportOpml: () => void;
  onShowRead: () => void;
  // Selects All, from a category state.
  onShowAll: () => void;
};

// The reading list's empty state of the given kind, with the buttons that get past it.
export function ListEmptyState({
  kind,
  categoryName,
  onAddFeed,
  onImportOpml,
  onShowRead,
  onShowAll,
}: Props) {
  const { allCaughtUp, noArticles, categoryPending, categoryEmpty, showAll } = strings.emptyStates;
  const showAllAction = { label: showAll, onClick: onShowAll, fill: 'outline' as const };
  switch (kind) {
    case 'firstRun':
      return <FirstRunEmptyState onAddFeed={onAddFeed} onImportOpml={onImportOpml} />;
    case 'allCaughtUp':
      return (
        <EmptyState
          icon={checkmarkDoneCircleOutline}
          heading={allCaughtUp.heading}
          body={allCaughtUp.body}
          actions={[{ label: allCaughtUp.showRead, onClick: onShowRead, fill: 'outline' }]}
        />
      );
    case 'noArticles':
      return (
        <EmptyState
          icon={documentTextOutline}
          heading={noArticles.heading}
          body={noArticles.body}
        />
      );
    case 'categoryPending':
      return (
        <EmptyState
          icon={hourglassOutline}
          heading={format(categoryPending.heading, { category: categoryName })}
          body={categoryPending.body}
          actions={[showAllAction]}
        />
      );
    case 'categoryEmpty':
      return (
        <EmptyState
          icon={pricetagOutline}
          heading={format(categoryEmpty.heading, { category: categoryName })}
          body={categoryEmpty.body}
          actions={[showAllAction]}
        />
      );
  }
}
