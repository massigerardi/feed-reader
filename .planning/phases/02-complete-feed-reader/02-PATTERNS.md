# Phase 2: Complete Feed Reader - Pattern Map

**Mapped:** 2026-11-24
**Files analyzed:** 44 (new + modified)
**Analogs found:** 40 / 44
**Inputs:** 02-CONTEXT.md, 02-UI-SPEC.md, ROADMAP.md Phase 2 (no RESEARCH.md), AGENTS.md
**All analog paths below are git-tracked** (verified with `git ls-files`).

Layering (binding, AGENTS.md "Rules"): `src/core` pure TS (no DOM, no Capacitor) -> `src/data` (Drizzle schema, repos, migrations; single writer) -> `src/platform` (only place importing `@capacitor/*`, each adapter with a web stand-in) -> `src/services` (orchestration, return result codes, never English) -> `src/ui` (Ionic React + TanStack Query, strings from `src/ui/strings`).

## File Classification

File names for new files are suggestions; the planner may rename, but must keep the layer.

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/data/schema.ts` (M) | model | CRUD | itself | exact |
| `src/data/migrations/0003_*.sql`.. (N, generated) | migration | batch | `src/data/migrations/0002_reading_list_sort_key.sql` + `meta/_journal.json` | exact |
| `src/data/repos/articles.ts` (M: read/saved, feed/saved views, mark-all, neighbours, content) | repository | CRUD + keyset paging | itself (`listVisible`) | exact |
| `src/data/repos/feeds.ts` (M: health, rename/url, remove-keep-saved, unread counts, bulk insert for OPML) | repository | CRUD | itself (`insertWithArticles`) | exact |
| `src/data/repos/imageCache.ts` (N) | repository | CRUD (blob/LRU) | `src/data/repos/feeds.ts` | role-match |
| `src/core/opml/*.ts` (N: parse/flatten/generate via feedsmith) | utility (pure) | transform | `src/core/feed/parse.ts` | role-match |
| `src/core/feed/discovery.ts` (N, DOM-free link/candidate logic) | utility (pure) | transform | `src/core/feed/parse.ts`, `src/core/feed/url.ts` | role-match |
| `src/core/index.ts` (M) | barrel | - | itself | exact |
| `src/platform/preferences.ts` (M: unreadOnly, theme, textSize, loadImages, lastRefreshAt) | adapter | request-response | itself | exact |
| `src/platform/http.ts` / `httpWeb.ts` (M: Accept override for HTML/images, no Referer) | adapter | request-response | itself | exact |
| `src/platform/share.ts` (N) | adapter | request-response | `src/platform/backButton.ts` | role-match |
| `src/platform/filePicker.ts`, `src/platform/files.ts` (N) | adapter | file-I/O | `src/platform/backButton.ts` / `dynamicColor.ts` (web stand-in) | role-match |
| `src/platform/appLifecycle.ts` (N: resume listener) | adapter | event-driven | `src/platform/backButton.ts` | exact |
| `src/platform/network.ts`, `src/platform/haptics.ts` (N) | adapter | request-response | `src/platform/backButton.ts` | role-match |
| `src/services/feeds/refreshAll.ts` (N) | service | batch (concurrency 4-6) | `src/services/feeds/refreshFeed.ts` | exact |
| `src/services/feeds/refreshFeed.ts` (M: record health, prefetch full article) | service | request-response | itself | exact |
| `src/services/feeds/addFeed.ts` (M: autodiscovery result kinds) | service | request-response | itself | exact |
| `src/services/feeds/discoverFeeds.ts` (N, uses DOMParser -> not core) | service | request-response | `src/services/feeds/fetchFeed.ts` | role-match |
| `src/services/feeds/updateFeed.ts`, `removeFeed.ts` (N) | service | CRUD | `src/services/feeds/addFeed.ts` | exact |
| `src/services/opml/importOpml.ts`, `exportOpml.ts` (N) | service | file-I/O + batch | `src/services/feeds/addFeed.ts` | role-match |
| `src/services/feeds/index.ts`, `src/services/articles/index.ts` (M) | service facade | - | themselves | exact |
| `src/services/reader/extractArticle.ts` (N: HttpPort -> DOMParser -> Readability -> cache) | service | request-response | `src/services/feeds/fetchFeed.ts` | role-match |
| `src/services/reader/sanitize.ts` (N: DOMPurify config, tracker strip, media placeholders) | utility (DOM) | transform | `src/core/feed/parse.ts` (style only) | partial |
| `src/services/images/loadImages.ts` (N) | service | request-response + cache | `addFeed.ts` `fetchFavicon` (lines 33-51) | exact |
| `src/ui/MainTabs.tsx`, `src/ui/tabBar.ts` (M) | route | - | themselves | exact |
| `src/ui/AppShell.tsx` (M: resume auto-refresh) | provider | event-driven | itself | exact |
| `src/main.tsx` (M: dark.class.css, apply theme before render) | config | - | itself + `src/ui/theme/dynamicColor.ts` | exact |
| `src/ui/theme/theme.css`, `colorVariants.ts` (M: `.ion-palette-dark`) | config/style | - | themselves | exact |
| `src/ui/theme/appTheme.ts` (N) | utility | event-driven | `src/ui/theme/dynamicColor.ts` | exact |
| `src/ui/components/ReadingList.tsx` + `.css` (M: view param, IonItemSliding, dimming, thumb) | component | streaming (paged) | itself | exact |
| `src/ui/readingListQuery.ts` (M: view key, unreadOnly query) | hook | request-response | itself | exact |
| `src/ui/components/ReadingOrderMenu.tsx` (M -> list menu) | component | - | itself | exact |
| `src/ui/components/EmptyState.tsx` (N, replaces `NoFeeds.tsx`) | component | static | `src/ui/components/NoFeeds.tsx` | exact |
| `src/ui/pages/Home.tsx` (M), `src/ui/pages/Saved.tsx`, `src/ui/pages/FeedArticles.tsx` (N) | page | request-response | `src/ui/pages/Home.tsx` | exact |
| `src/ui/pages/Feeds.tsx` (M: rows, health, menu, refresher) | page | CRUD | itself | exact |
| `src/ui/pages/FeedSettings.tsx` (N) | page/form | CRUD | `src/ui/components/AddFeedSheet.tsx` | exact |
| `src/ui/components/AddFeedSheet.tsx` (M: picker step) | component/form | request-response | itself | exact |
| `src/ui/addFeedMessages.ts` (M) + `src/ui/feedErrorMessages.ts` (N) | utility | transform | `src/ui/addFeedMessages.ts` | exact |
| `src/ui/pages/Reader.tsx` + `.css` (N) | page | request-response | `src/ui/pages/Home.tsx` + `AddFeedSheet.tsx` | role-match |
| `src/ui/components/TextSettingsSheet.tsx` (N, Aa sheet) | component | - | `src/ui/components/AddFeedSheet.tsx` (IonModal sheet) | role-match |
| `src/ui/pages/Settings.tsx` (N) | page/form | CRUD (prefs) | `ReadingOrderMenu.tsx` + `Home.tsx` `changeOrder` | role-match |
| `src/ui/feedsQuery.ts` (M) | hook | request-response | itself | exact |
| `src/ui/strings/en.ts` (M) | config | - | itself | exact |
| `vite.config.ts` (M: CSP) + `tests/build/csp.test.ts` | config | - | itself | exact |
| Tests: `tests/data/*`, `tests/services/*`, `tests/core/*`, `tests/e2e/*` | test | - | `tests/data/feeds-repo.test.ts`, `tests/services/refreshFeed.test.ts`, `tests/e2e/reading-list.spec.ts` | exact |

## Pattern Assignments

### `src/data/schema.ts` (model) + new migrations

**Analog:** `src/data/schema.ts`, `src/data/migrations/0002_reading_list_sort_key.sql`

Column style (schema.ts lines 13-24, 59-67):
```ts
export const feeds = sqliteTable('feeds', {
  id: integer('id').primaryKey(),
  url: text('url').notNull(),
  urlKey: text('url_key').notNull().unique(),
  title: text('title').notNull(),
  siteUrl: text('site_url'),
  favicon: text('favicon'),
  createdAt: integer('created_at').notNull(),
});
export const articleContent = sqliteTable('article_content', {
  articleId: integer('article_id').primaryKey().references(() => articles.id, { onDelete: 'cascade' }),
  source: text('source', { enum: ['feed'] }).notNull(),   // extend: 'extracted' | 'failed'
  html: text('html'),
});
```
- Times are `integer` ms epoch (`createdAt`, `fetchedAt`). Booleans are `integer` 0/1 with `.notNull().default(0)` (see `criteria.enabled`, line 89).
- Each untrusted HTML column carries the "must sanitize with DOMPurify" comment (lines 40-42).
- Changes this phase: `articles.is_read`, `articles.is_starred` (+ `read_at`/`starred_at` optional); feed `custom_title`, `full_article`, `last_fetched_at`, `last_error`, `last_new_article_at`; `article_content.source` enum + `extracted_at`; image cache table; D-19 ownership (nullable `feed_id` + `source_title`/`source_favicon` on articles, or soft-delete `feeds.deleted_at`).
- D-19 with SQLite: changing `NOT NULL ... ON DELETE CASCADE` requires a table rebuild; drizzle-kit generates it. Check that the generated SQL keeps `idx_articles_sort_key` (hand-written expression index; drizzle mis-quotes it — AGENTS.md rule: `npx drizzle-kit generate --custom` and hand-write `CREATE INDEX`, as in `0002`):
```sql
CREATE INDEX `idx_articles_sort_key` ON `articles` (COALESCE(`published_at`, `fetched_at`),`id`);
```
- New sort/filter indexes for the per-feed view and Saved view (e.g. `(feed_id, COALESCE(...), id)`) are also expression indexes -> custom migration.
- Generated via `npm run db:generate`; journal in `src/data/migrations/meta/_journal.json` (entries idx 0..2). Never edit merged migrations. Test: `tests/data/migrate.test.ts`.

---

### `src/data/repos/articles.ts` (repository, keyset paging)

**Analog:** itself, lines 72-124.

Keyset core (lines 85-122) — every new view (feed, saved, unread-only) must reuse `sortKey` and `after` exactly and add its predicate to `where(and(visible, after, viewFilter))`:
```ts
const sortKey = sql<number>`COALESCE(${articles.publishedAt}, ${articles.fetchedAt})`;
...
const after = cursor === null ? undefined
  : order === 'newest'
    ? and(lte(sortKey, cursor.sortKey), or(lt(sortKey, cursor.sortKey), lt(articles.id, cursor.id)))
    : and(gte(sortKey, cursor.sortKey), or(gt(sortKey, cursor.sortKey), gt(articles.id, cursor.id)));
const rows = await db.select({
    id: articles.id, title: articles.title, publishedAt: articles.publishedAt,
    feedTitle: sql<string>`${feeds.title}`.as('feed_title'),   // alias every duplicate name
    sortKey: sortKey.as('sort_key'),
  })
  .from(articles).innerJoin(feeds, eq(feeds.id, articles.feedId))
  .where(and(visible, after)).orderBy(direction(sortKey), direction(articles.id)).limit(limit);
```
- With D-19 nullable feed_id, `innerJoin(feeds)` becomes `leftJoin` + `COALESCE(feeds.custom_title, feeds.title, articles.source_title)` aliased; Saved view must still show removed-feed articles.
- `notFiltered(db)` (lines 46-70) stays applied to all views.
- Mark-all-read: one `db.transaction` (pattern `feeds.ts` lines 120-131), return changed ids so Undo restores exactly those (I-4).
- Next/prev (I-2): query one row before/after `(sortKey, id)` with the same predicates — mirror `after` with inverted direction; I-1 means "include rows read since the list loaded", so pass a snapshot of the unread-only cutoff (e.g. ids or `read_at > loadedAt`).
- Never `OFFSET`, never load all.

---

### `src/data/repos/feeds.ts` (repository, CRUD)

**Analog:** itself.

Factory + transaction pattern (lines 105-138):
```ts
export function createFeedRepo(db: AppDatabase) {
  return {
    list(): Promise<Feed[]> {
      return db.select().from(feeds).orderBy(sql`${feeds.title} COLLATE NOCASE`, feeds.id);
    },
    insertWithArticles(feed: NewFeed, items: NewArticle[], now: number): Promise<Feed> {
      return db.transaction(async (tx) => { ... });
    },
    insertNewArticles(feedId: number, items: NewArticle[], now: number): Promise<number> {
      return db.transaction((tx) => insertArticles(tx, feedId, items, now));
    },
  };
}
export type FeedRepo = ReturnType<typeof createFeedRepo>;
```
- Chunked inserts `ROWS_PER_INSERT = 50` (lines 26-35) — reuse for OPML bulk feed insert.
- Ingest rule (AGENTS.md): no `onConflictDoUpdate`/replace on `articles`. Health fields are on `feeds`, so `UPDATE feeds SET last_fetched_at...` is fine.
- `insertArticles` returns `fresh.length` -> use for `last_new_article_at` when > 0 and for the "N new articles" toast.
- List order: UI-SPEC wants display name (custom title else title) with `Intl.Collator` — either SQL `COLLATE NOCASE` on `COALESCE(custom_title, title)` or sort in UI.
- Unread counts: one grouped query `count(*) WHERE is_read = 0 GROUP BY feed_id`, aliased (`.as('unread_count')`).
- Remove (D-19): transaction deleting non-starred articles, then feed row/soft-delete.

**Test analog:** `tests/data/feeds-repo.test.ts` lines 1-60 (`createMigratedDatabase`, `count(sqlite, table)`, raw `sqlite.prepare(...).all()` assertions); harness `tests/data/testDatabase.ts`.

---

### `src/data/repos/imageCache.ts` (repository, N)

**Analog:** `src/data/repos/feeds.ts` factory shape (`createXRepo(db)` + `type XRepo = ReturnType<...>`). If Filesystem storage is chosen instead, the adapter goes in `src/platform/` (see below) and only metadata/LRU index sits in SQLite.

---

### `src/core/opml/*` and `src/core/feed/discovery.ts` (pure utility, transform)

**Analog:** `src/core/feed/parse.ts`.

Never-throw result union (lines 16-20, 164-184):
```ts
export type ParseFeedError = 'html-page' | 'unparseable';
export type ParseFeedResult = { ok: true; feed: NormalizedFeed } | { ok: false; error: ParseFeedError };
export function parseFeedBody({ body, url, contentType }: ParseFeedInput): ParseFeedResult {
  const text = decodeFeedBody(body, contentType);
  ...
  try { const parsed = parseFeed(text); ... } catch { return { ok: false, error: 'unparseable' }; }
}
```
- Imports: `import '../polyfill-atob';` first, then `feedsmith` (`parseOpml` / `generateOpml`), decode bytes via `./decode` (never read text directly, AGENTS.md).
- URL helpers to reuse: `resolveUrl` (lines 50-60, http(s)-only), `feedUrlKey`/`normalizeFeedInput` from `src/core/feed/url.ts` for OPML duplicates (D-21) and invalid detection.
- Favicon validation on import: `data:image/` only (T-1-12); reuse `sniffFaviconType` from `src/core/feed/favicon.ts`.
- Export new symbols from `src/core/index.ts` (barrel, lines 1-12). `npm run check:core` must pass — no DOMParser in core. Autodiscovery `<link rel=alternate>` extraction needs DOMParser -> put in `src/services/feeds/discoverFeeds.ts`; keep candidate-path list and ranking in core.
- Tests: `tests/core/feed/parse.test.ts` + fixtures under `fixtures/feeds/` (add `.opml` / `.html` fixtures there; they are also served in browser dev mode).

---

### `src/platform/preferences.ts` (adapter)

**Analog:** itself (lines 1-16):
```ts
import { Preferences } from '@capacitor/preferences';
const READING_ORDER_KEY = 'readingList.order';
// Newest first when unset or unrecognised.
export async function getReadingOrder(): Promise<ReadingOrder> {
  const { value } = await Preferences.get({ key: READING_ORDER_KEY });
  return value === 'oldest' ? 'oldest' : 'newest';
}
export async function setReadingOrder(order: ReadingOrder): Promise<void> {
  await Preferences.set({ key: READING_ORDER_KEY, value: order });
}
```
Add getter/setter pairs with safe defaults: `readingList.unreadOnly` (false), `appearance.theme` ('system'), `reader.textSize` (step 1 of 0..4), `images.autoLoad` (false), `refresh.lastSuccessAt` (number|null). Re-export through the service barrel (`src/services/articles/index.ts` line 17 pattern). E10/error: writes that fail must not break the session (catch in UI).

---

### `src/platform/http.ts` / `httpPort.ts` / `httpWeb.ts` (adapter)

**Analog:** themselves. `HttpPort.get(url, { maxBytes })` never throws (httpPort.ts lines 7-23). Image and article-page fetching reuse it; add an optional `accept` (and explicit no-`Referer`) to `HttpGetOptions` rather than a second HTTP path. Native call shape (http.ts lines 50-57):
```ts
response = await CapacitorHttp.request({
  method: 'GET', url: current, headers: { Accept: ACCEPT },
  responseType: 'arraybuffer', connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS,
});
```
Keep the https->http downgrade refusal (lines 67-70). Web stand-in serves `fixtures.local` — add HTML/image fixtures for autodiscovery/extraction e2e. Tests: `tests/platform/http.test.ts`, `httpWeb.test.ts`.

---

### New Capacitor adapters: `share.ts`, `filePicker.ts`, `files.ts`, `appLifecycle.ts`, `network.ts`, `haptics.ts`

**Analog:** `src/platform/backButton.ts` (lines 1-21) — native guard + no-op in browser:
```ts
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
export async function enableHardwareBackButton(): Promise<void> {
  if (!Capacitor.isNativePlatform()) { return; }
  await App.addListener('backButton', () => {});
}
```
- `appLifecycle.ts`: `App.addListener('resume', cb)` returning a remove function (D-16).
- Plugin with web class fallback: `src/platform/dynamicColor.ts` lines 10-18 (`WebPlugin` stand-in) if a richer web behaviour is needed (e.g. share -> no-op / download for export in dev).
- Only `src/platform` imports `@capacitor/*`, `@capawesome/*`. Export via cache dir + share; recheck `android/app/src/main/res/xml/file_paths.xml` (tracked) per T-1-22.

---

### `src/services/feeds/refreshAll.ts` (service, batch) + `refreshFeed.ts` (M)

**Analog:** `src/services/feeds/refreshFeed.ts` (whole file) — deps object, result-code union, try/catch -> `'save-failed'`:
```ts
export type RefreshFeedResult =
  | { kind: 'refreshed'; added: number } | { kind: 'http-error'; status: number } | { kind: RefreshFeedError };
export type RefreshFeedDeps = { http: HttpPort; feeds: FeedRepo; now: () => number };
export async function refreshFeed(feedId: number, deps: RefreshFeedDeps): Promise<RefreshFeedResult> {
  const saved = await deps.feeds.findById(feedId);
  if (saved === undefined) return { kind: 'feed-missing' };
  const fetched = await fetchFeed(deps.http, saved.url);
  if (fetched.kind !== 'fetched') return fetched;
  try { const added = await deps.feeds.insertNewArticles(...); return { kind: 'refreshed', added }; }
  catch { return { kind: 'save-failed' }; }
}
```
- Record health (last_fetched_at, last_error code — store the code, not English) on every outcome.
- `refreshAll`: bounded pool of 4-6 over `feeds.list()`, aggregate `{ newArticles, failed }` for the I-5 toast, write `lastSuccessAt` preference. Skip when offline (network adapter).
- Prefetch for `full_article` feeds calls `extractArticle` for newly inserted ids.
- Wire in `src/services/feeds/index.ts` (lines 13-30 lazy repo singleton pattern):
```ts
let repo: Promise<FeedRepo> | null = null;
function feedRepo(): Promise<FeedRepo> { repo ??= appDatabase().then(createFeedRepo); return repo; }
export async function refreshFeedById(feedId: number) { return refreshFeed(feedId, { http, feeds: await feedRepo(), now: Date.now }); }
```
**Test analog:** `tests/services/refreshFeed.test.ts` lines 1-50 (`fakeHttp(responses)` recording calls, `ok(url, body)`, inline `rss(items)` builder).

---

### `src/services/feeds/addFeed.ts` (M) + `discoverFeeds.ts` (N) + `updateFeed.ts` / `removeFeed.ts` (N)

**Analog:** `src/services/feeds/addFeed.ts` lines 12-31, 53-87.
```ts
export type AddFeedResult =
  | { kind: 'added'; feed: Feed } | { kind: 'already-following'; feedId: number }
  | { kind: 'http-error'; status: number } | { kind: AddFeedError };
export async function addFeed(input: string, deps: AddFeedDeps): Promise<AddFeedResult> {
  const url = normalizeFeedInput(input);
  if (url === null) return { kind: 'invalid-url' };
  const urlKey = feedUrlKey(url);
  ...
  const fetched = await fetchFeed(deps.http, url);
  if (fetched.kind !== 'fetched') return fetched;   // <- 'html-page' is the autodiscovery hook (D-23)
```
- On `html-page`: run discovery on the fetched HTML (needs the body, so `fetchFeed` must expose it for that case), return `{ kind: 'candidates'; site; feeds: [...] }` when >= 2, auto-add when 1, new kind `'no-feed-found'` when 0.
- `updateFeed` (URL change) reuses the same validate path and `findByUrlKey` for "already follow" (UI-SPEC E5/error).
- Favicon fetching through `fetchFavicon` (lines 42-51) is also the template for image loading (below).

---

### `src/services/opml/importOpml.ts`, `exportOpml.ts` (service, file-I/O + batch)

**Analog:** `addFeed.ts` (deps injection + result kinds) and `feeds.ts` chunked insert. Import result: `{ kind: 'imported'; added; duplicates; invalid } | { kind: 'unreadable' } | { kind: 'empty' }`. Import does not fetch feeds (D-21); UI then triggers `refreshAll`. File bytes come from the file-picker adapter, decoded in core.

---

### `src/services/reader/extractArticle.ts` (service) + `sanitize.ts` + `src/services/images/loadImages.ts`

**Analog:** `src/services/feeds/fetchFeed.ts` lines 25-46 (HTTP -> status mapping -> parse -> result union) and `addFeed.ts` `fetchFavicon`/`bytesToBase64` (lines 33-51) for image bytes -> `data:` URI:
```ts
async function fetchFavicon(http: HttpPort, pageUrl: string): Promise<string | null> {
  const response = await http.get(new URL('/favicon.ico', pageUrl).href, { maxBytes: FAVICON_MAX_BYTES });
  if (!response.ok || !isSuccess(response.status)) return null;
  const type = sniffFaviconType(response.body);
  return type === null ? null : `data:${type};base64,${bytesToBase64(response.body)}`;
}
```
- Extraction: `http.get(link)` -> `decodeFeedBody` -> `new DOMParser().parseFromString` -> inject `<base href>` inside the parsed doc only -> `isProbablyReaderable` -> `new Readability(doc).parse()` -> store raw in `article_content` (`source: 'extracted' | 'failed'`, `extracted_at`). Never fetch twice when a row exists.
- Sanitization happens at render time on all `article_content.html`/`summary` (schema comments). No codebase analog for DOMPurify config — see No Analog.
- `bytesToBase64` should move to a shared helper rather than be duplicated.

---

### `src/ui/MainTabs.tsx` + `src/ui/tabBar.ts` (routes)

**Analog:** themselves.
```tsx
// MainTabs.tsx lines 12-27
<IonTabs>
  <IonRouterOutlet>
    <Route path={TAB_PATHS.list} element={<Home />} />
    <Route path={TAB_PATHS.feeds} element={<Feeds />} />
    <Route path="/" element={<Navigate to={TAB_PATHS.list} replace />} />
  </IonRouterOutlet>
  <IonTabBar slot="bottom" id={TAB_BAR_ID}>
    <IonTabButton tab="list" href={TAB_PATHS.list}>
      <IonIcon icon={newspaperOutline} aria-hidden="true" />
      <IonLabel>{strings.tabs.list}</IonLabel>
    </IonTabButton>
```
```ts
// tabBar.ts
export const TAB_PATHS = { list: '/list', feeds: '/feeds' } as const;   // add saved: '/saved'
export function isTabRoot(pathname: string): boolean { return Object.values<string>(TAB_PATHS).includes(pathname); }
```
Add routes `/saved`, `/feeds/:feedId`, `/feeds/:feedId/settings`, `/{list|saved}/article/:articleId`, `/feeds/:feedId/article/:articleId`, `/settings`. Tab order List · Saved · Feeds, Saved icon `bookmarkOutline`. Reader/Settings hide the tab bar. react-router-dom ~6.30 (`element=` API).

---

### `src/ui/AppShell.tsx` (M: auto refresh on cold start + resume)

**Analog:** itself — `useEffect` registering a document/plugin listener with cleanup (lines 14-32), one-shot effect (lines 34-36). Add an effect subscribing to the `appLifecycle` resume adapter, checking `lastSuccessAt` > 15 min, calling `refreshAll`, then `queryClient.invalidateQueries` for `READING_LIST_QUERY_KEY` and `FEEDS_QUERY_KEY`. Expose progress (for the header `IonProgressBar`) via a small zustand store (allowed by STACK.md) or a query state.

---

### `src/main.tsx` + `src/ui/theme/*` (theme, D-09)

**Analog:** `src/main.tsx` line 20 (`import '@ionic/react/css/palettes/dark.system.css';` -> switch to `dark.class.css`), lines 34-35 (`await applyDynamicColor();` before render — apply theme class right next to it). `src/ui/theme/dynamicColor.ts` lines 28-36 is the template for a DOM-side applier:
```ts
export async function applyDynamicColor(): Promise<void> {
  const css = await loadDynamicPrimaryCss();
  if (!css) return;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
}
```
Selectors to change: `src/ui/theme/theme.css` line 16 and `src/ui/theme/colorVariants.ts` line 74 (`@media (prefers-color-scheme: dark)` -> `.ion-palette-dark`); update `tests/ui/theme/colorVariants.test.ts`. Status/nav bar icon style update on theme change (device check).

---

### `src/ui/components/ReadingList.tsx` (+ `.css`) (component, paged)

**Analog:** itself (lines 1-68).
```tsx
const ROW_HEIGHT = 112;
const PREFETCH_ROWS = 20;
export function ReadingList({ order, scrollElement }: Props) {
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage } = useReadingList(order);
  const rows = useMemo(() => data?.pages.flatMap((page) => page.rows) ?? [], [data]);
  const virtualizer = useVirtualizer({
    count: rows.length, getScrollElement: () => scrollElement,
    estimateSize: () => ROW_HEIGHT, getItemKey: (index) => rows[index].id, overscan: 5,
  });
  ...
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && lastIndex >= rows.length - PREFETCH_ROWS) void fetchNextPage();
  }, [...]);
```
- Add a `view` prop (`{ kind: 'all' } | { kind: 'feed'; feedId } | { kind: 'saved' }`) plus `unreadOnly`; rows become `IonItemSliding` positioned by `translateY(item.start)` (line 52). Text rendered as JSX text only (no innerHTML) — lines 54-64.
- I-1 stability: optimistic `queryClient.setQueryData` patching the row (`isRead`) instead of invalidating; invalidate only on refresh/view switch.
- I-7 scroll anchor: adjust `scrollTop` by `insertedAbove * ROW_HEIGHT`.
- Edge dead-zone (32px): guard on `touchstart` clientX before allowing `IonItemSliding` to open.

### `src/ui/readingListQuery.ts` (hook)

**Analog:** itself (lines 11-25):
```ts
export const READING_LIST_QUERY_KEY = ['readingList'];
export function useReadingList(order: ReadingOrder) {
  return useInfiniteQuery({
    queryKey: [...READING_LIST_QUERY_KEY, order],
    queryFn: ({ pageParam }) => listReadingList(order, pageParam),
    initialPageParam: null as ReadingCursor | null,
    getNextPageParam: (page) => page.next,
  });
}
```
Extend the key with the view and `unreadOnly`, keeping `READING_LIST_QUERY_KEY` as prefix so existing invalidations (AddFeedSheet lines 59-62) still hit every view. Add `useUnreadOnly()` like `useReadingOrder()` (line 14-16).

### `src/ui/components/ReadingOrderMenu.tsx` (M -> list ⋮ menu)

**Analog:** itself (lines 23-62): `IonPopover` anchored to the click event (`useState<MouseEvent | null>`), `IonList lines="none"`, `IonRadioGroup`. Note `dismissOnSelect` (line 38) must not close on the Unread-only toggle (UI-SPEC) — move dismissal to explicit button handlers. Same component shape for the Feeds tab ⋮ (Import/Export OPML).

### Pages: `Home.tsx` (M), `Saved.tsx`, `FeedArticles.tsx` (N)

**Analog:** `src/ui/pages/Home.tsx` (lines 14-55):
```tsx
const contentRef = useRef<HTMLIonContentElement>(null);
const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
useEffect(() => { void contentRef.current?.getScrollElement().then(setScrollElement); }, []);
const changeOrder = async (next: ReadingOrder) => {
  if (next === order) return;
  await contentRef.current?.scrollToTop(0);
  queryClient.setQueryData(READING_ORDER_QUERY_KEY, next);
  await setReadingOrder(next);
};
```
Pattern for every preference toggle: optimistic `setQueryData` then persist. Add `IonRefresher` inside `IonContent`, `IonProgressBar` under the toolbar (as AddFeedSheet line 93), gear + ⋮ in `IonButtons slot="end"`. Extract a shared `ReadingListPage` so all three pages are thin wrappers.

### `src/ui/pages/Feeds.tsx` (M)

**Analog:** itself (lines 22-65): `useFeeds()`, favicon `<img className="feed-favicon" slot="start" ... aria-hidden>` else `IonIcon logoRss color="medium"` (lines 39-50), `IonFab` (lines 56-60), `AddFeedSheet` at page level. Row becomes two sibling interactive regions (not `IonItem button`); health line uses `formatRelativeTime` (`src/ui/relativeTime.ts` line 23) and error-code -> catalog mapper.

### `src/ui/pages/FeedSettings.tsx` (form) + `AddFeedSheet.tsx` (M, picker)

**Analog:** `src/ui/components/AddFeedSheet.tsx` (lines 30-131):
```tsx
const [presentToast] = useIonToast();
const { mutateAsync, isPending } = useMutation({ mutationFn: addFeedByUrl });
...
try { result = await mutateAsync(url); } catch { setError(addFeedErrorMessage({ kind: 'save-failed' })); return; }
if (result.kind === 'added') {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: FEEDS_QUERY_KEY }),
    queryClient.invalidateQueries({ queryKey: READING_LIST_QUERY_KEY }),
  ]);
} else if (result.kind === 'already-following') {
  await presentToast({ message: strings.addFeed.alreadyFollowing, duration: 2500, positionAnchor: TAB_BAR_ID });
} else { setError(addFeedErrorMessage(result)); }
```
Inputs (lines 98-108): `IonInput label labelPlacement="stacked" fill="outline" type="url" disabled={isPending}`; status `<p role="status">` (line 111); errors `<IonText color="danger"><p role="alert">` (lines 114-118); actions `.add-feed-actions` (AddFeedSheet.css). Modal `canDismiss={!isPending}`, `initialBreakpoint`/`breakpoints` (lines 83-89) — picker step moves to 0.75. Remove uses `IonAlert` (no analog in repo yet; Ionic default with catalog strings) then `router.push('/feeds', 'root')` (router usage line 41).

### `src/ui/addFeedMessages.ts` (M) + feed health error messages (N)

**Analog:** itself (lines 10-30) — exhaustive `switch (result.kind)` returning `strings.*`, `format(errors.httpError, { status: String(result.status) })`. Same pattern for `feedErrors.*` (health), OPML import summary, refresh toast (with `plural`). Test analog: `tests/ui/addFeedMessages.test.ts`.

### `src/ui/components/EmptyState.tsx` (N; replaces `NoFeeds.tsx`)

**Analog:** `src/ui/components/NoFeeds.tsx` (lines 9-17): props callbacks, `IonText color="medium"`, `IonButton`. Generalize to `{ icon, heading, body, actions }`; strings passed in from catalog.

### `src/ui/pages/Reader.tsx` (+ `TextSettingsSheet.tsx`, link `IonActionSheet`)

**Analog (partial):** page skeleton from `Home.tsx` (IonPage/IonHeader/IonContent ref), mutations/toasts from `AddFeedSheet.tsx`, sheet modal from AddFeedSheet lines 83-89 (Aa sheet: `breakpoints [0, 0.4]`, `backdropBreakpoint 0.4`). Rendering sanitized HTML is the one sanctioned `dangerouslySetInnerHTML` use (after DOMPurify) — no analog. Link interception: delegated click handler on the content root, `preventDefault`, open action sheet. Toasts anchor to the footer toolbar id (I-8).

### `src/ui/pages/Settings.tsx` (N)

**Analog:** `ReadingOrderMenu.tsx` radio group + `Home.tsx` `changeOrder` (optimistic setQueryData + persist). `IonToggle`, `IonRange` per UI-SPEC.

### `src/ui/strings/en.ts` (M)

**Analog:** itself (lines 1-40): nested object grouped by screen, `{name}` placeholders, `PluralForms` objects for counts. Use `strings`/`format`/`plural` from `src/ui/strings/index.ts` (lines 14-32), never `en.ts`. Guarded by `tests/ui/strings-guard.test.ts` + Biome `noJsxLiterals`. Several keys are *replaced* per UI-SPEC copy table.

### `vite.config.ts` (CSP) + `tests/build/csp.test.ts`

**Analog:** `vite.config.ts` lines 33-35:
```ts
const CONTENT_SECURITY_POLICY =
  "script-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; " +
  "img-src 'self' data:; style-src 'self' 'unsafe-inline'";
```
Append `media-src 'none'; form-action 'none'; font-src 'self'`, and `blob:` in `img-src` only if blob URLs are used. Never `https:` in img-src (D-03). Update `tests/build/csp.test.ts`.

## Shared Patterns

### Result codes, never English (services/core)
**Source:** `src/services/feeds/addFeed.ts` lines 12-25, `src/core/feed/parse.ts` lines 16-20
**Apply to:** every new service and core module. UI maps via a `*Messages.ts` switch (`src/ui/addFeedMessages.ts`).

### Dependency injection for testability
**Source:** `AddFeedDeps` / `RefreshFeedDeps` (`{ http: HttpPort; feeds: FeedRepo; now: () => number }`), wired in `src/services/feeds/index.ts` with the lazy `repo ??= appDatabase().then(createXRepo)` singleton (lines 13-18; same in `src/services/articles/index.ts` lines 22-27).
**Apply to:** refreshAll, discovery, OPML, extraction, image loading, remove/update feed.

### Query keys + invalidation
**Source:** `src/ui/feedsQuery.ts` (`FEEDS_QUERY_KEY`), `src/ui/readingListQuery.ts` (`READING_LIST_QUERY_KEY`), invalidation in `AddFeedSheet.tsx` lines 59-62.
**Apply to:** after refresh, import, remove, rename, mark-read (prefer `setQueryData` for in-place dimming, I-1).

### Toasts
**Source:** `AddFeedSheet.tsx` lines 65-69 — `presentToast({ message, duration: 2500, positionAnchor: TAB_BAR_ID })`. Action toasts 5000ms with `buttons` (Undo/View). Dismiss previous before presenting (I-8).

### Platform adapter with browser no-op
**Source:** `src/platform/backButton.ts` (`Capacitor.isNativePlatform()` guard), `src/platform/dynamicColor.ts` (`WebPlugin` stand-in), `src/platform/http.ts` line 98 (`Capacitor.isNativePlatform() ? native : web`).
**Apply to:** share, file picker, filesystem, app resume, network, haptics.

### Untrusted HTML / text rendering
**Source:** `src/data/schema.ts` comments lines 40-42, 64-65; `ReadingList.tsx` renders titles as JSX text.
**Apply to:** Reader (DOMPurify before any HTML render), list rows/feed names (text only).

### Testing
- Repos: `tests/data/testDatabase.ts` (`createMigratedDatabase`, `count`) + `tests/data/feeds-repo.test.ts` style.
- Services: `tests/services/refreshFeed.test.ts` `fakeHttp` + fixtures (`tests/core/feed/fixtures.ts` `readFixture`).
- E2E: `tests/e2e/reading-list.spec.ts` (viewport 412x915, dialog trap asserting no script execution, `fixtures.local` URLs, strings imported from `src/ui/strings`).

## No Analog Found

| File | Role | Data Flow | Reason / Guidance |
|---|---|---|---|
| `src/services/reader/sanitize.ts` (DOMPurify config, tracker strip, media placeholders) | utility | transform | DOMPurify not installed yet; follow 02-CONTEXT D-05/D-06, UI-SPEC "Reader" (strip `style`/`class`/`font`, keep img `width`/`height`), PITFALLS Pitfall 2 |
| Readability extraction step | service | request-response | `@mozilla/readability` not installed; use ARCHITECTURE.md reader pipeline (HttpPort.get -> DOMParser -> Readability -> DOMPurify -> cache) |
| Reader swipe paging / list edge dead-zone gesture | component | event-driven | No gesture code exists; UI-SPEC I-3 thresholds (30% width or 0.3 px/ms, 30 deg, 32px edges) |
| `IonAlert` / `IonActionSheet` / `IonLoading` usage | component | - | Not used yet in repo; use `useIonAlert`/`useIonActionSheet` hooks analogous to `useIonToast` in AddFeedSheet |

## Metadata

**Analog search scope:** `src/core`, `src/data`, `src/platform`, `src/services`, `src/ui`, `tests/`, `vite.config.ts`
**Files scanned:** ~45 tracked source/test files
**Pattern extraction date:** 2026-11-24
