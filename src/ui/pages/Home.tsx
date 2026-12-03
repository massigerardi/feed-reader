import { useMemo, useState } from 'react';
import type { CategoryKey } from '../../core';
import type { ArticleView } from '../../services/articles';
import { ReadingListPage } from '../components/ReadingListPage';
import { strings } from '../strings';

// The List tab shows every feed's articles, or one category's.
const ALL_VIEW: ArticleView = { kind: 'all' };

// The List tab: every feed's reading list, or the first-run state without feeds. The chosen
// category is this page's state: All on every start, kept across tab switches and the reader.
export function Home() {
  const [category, setCategory] = useState<CategoryKey | null>(null);
  const view = useMemo<ArticleView>(
    () => (category === null ? ALL_VIEW : { kind: 'category', category }),
    [category],
  );
  return (
    <ReadingListPage
      view={view}
      title={strings.app.name}
      categories={{ selected: category, onSelect: setCategory }}
    />
  );
}
