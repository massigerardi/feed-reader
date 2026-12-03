import { IonChip, IonToolbar, useIonViewWillEnter } from '@ionic/react';
import { useEffect, useRef } from 'react';
import { CATEGORY_KEYS, type CategoryKey } from '../../core';
import { useAnalysisStatus } from '../analysisStatus';
import { type ChipCounts, chipState } from '../categoryChipState';
import { useFeeds } from '../feedsQuery';
import { type CategoryCounts, useCategoryCounts, useUnreadOnly } from '../readingListQuery';
import { strings } from '../strings';
import './CategoryChips.css';

// Analysis conditions with no key connected, or consent needed: no chip row then (D-22, D-32).
const ROW_HIDDEN_CONDITIONS = new Set(['off', 'consent', 'missing-key']);

// The All chip's key among the category keys.
const ALL_CHIP = 'all';

// Whether the List tab shows the chip row: a feed exists and AI is on.
function useCategoryRowShown(): boolean {
  const { data: feeds } = useFeeds();
  const { condition } = useAnalysisStatus();
  return feeds !== undefined && feeds.length > 0 && !ROW_HIDDEN_CONDITIONS.has(condition);
}

// The chip's counts, or null while they are unknown.
function countsFor(counts: CategoryCounts | undefined, key: CategoryKey | null): ChipCounts | null {
  if (counts === undefined) {
    return null;
  }
  if (key === null) {
    return { total: counts.allUnread, unread: counts.allUnread };
  }
  return counts.byCategory.get(key) ?? { total: 0, unread: 0 };
}

type Props = {
  // The selected category, or null for All.
  selected: CategoryKey | null;
  onSelect: (category: CategoryKey | null) => void;
};

// The List tab's category chip row (LIST-06): All, then every category in the fixed order, each with
// its unread count, dimmed when choosing it would show no rows. Shown only while
// useCategoryRowShown says so; when it goes, the selection returns to All (A-10). Counts are read
// again each time the page is entered.
export function CategoryChips({ selected, onSelect }: Props) {
  const shown = useCategoryRowShown();
  const counts = useCategoryCounts(shown);
  const { data: unreadOnly } = useUnreadOnly();
  const groupRef = useRef<HTMLFieldSetElement>(null);

  const { refetch } = counts;
  useIonViewWillEnter(() => {
    if (shown) {
      void refetch();
    }
  }, [shown, refetch]);

  useEffect(() => {
    if (!shown && selected !== null) {
      onSelect(null);
    }
  }, [shown, selected, onSelect]);

  // The selected chip in full view, at once under reduced motion.
  useEffect(() => {
    if (!shown) {
      return;
    }
    const chip = groupRef.current?.querySelector(`[data-chip="${selected ?? ALL_CHIP}"]`);
    chip?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [shown, selected]);

  if (!shown) {
    return null;
  }

  const chips: { key: CategoryKey | null; label: string }[] = [
    { key: null, label: strings.categoryRow.all },
    ...CATEGORY_KEYS.map((key) => ({ key, label: strings.categories[key] })),
  ];
  return (
    <IonToolbar className="category-chips-toolbar">
      {/* A fieldset is a group, named Categories. */}
      <fieldset ref={groupRef} className="category-chips" aria-label={strings.categoryRow.label}>
        {chips.map(({ key, label }) => {
          const state = chipState({
            label,
            counts: countsFor(counts.data, key),
            unreadOnly: unreadOnly === true,
            all: key === null,
          });
          const pressed = key === selected;
          const className = [
            'category-chip',
            pressed && 'category-chip--selected',
            state.dimmed && 'category-chip--dimmed',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <button
              key={key ?? ALL_CHIP}
              type="button"
              data-chip={key ?? ALL_CHIP}
              className="category-chip-hit"
              aria-pressed={pressed}
              aria-label={state.name}
              onClick={() => {
                if (!pressed) {
                  onSelect(key);
                }
              }}
            >
              <IonChip className={className}>
                <span className="category-chip-label">{label}</span>
                {state.count !== null && (
                  <span className="category-chip-count" aria-hidden="true">
                    {state.count}
                  </span>
                )}
              </IonChip>
            </button>
          );
        })}
      </fieldset>
    </IonToolbar>
  );
}
