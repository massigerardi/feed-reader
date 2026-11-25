import type { ArticleView } from '../../services/articles';
import { ReadingListPage } from '../components/ReadingListPage';
import { strings } from '../strings';

// The List tab shows every feed's articles.
const VIEW: ArticleView = { kind: 'all' };

// The List tab: every feed's reading list, or the first-run state without feeds.
export function Home() {
  return <ReadingListPage view={VIEW} title={strings.app.name} />;
}
