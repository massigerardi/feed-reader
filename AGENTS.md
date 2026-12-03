# AGENTS.md

feed-reader is an Android app (iOS later) built with web technology: an RSS/Atom
reader that uses AI to categorize articles and hide the ones that match the
user's own free-text criteria. Data stays on the device; there is no backend.

## Read before you change anything

- `.planning/PROJECT.md`: what the product is and its constraints.
- `.planning/research/STACK.md`: the stack, with pinned versions. It is the
  allow-list of dependencies.
- `.planning/research/ARCHITECTURE.md`: the project structure, database schema
  and patterns. Its anti-patterns section is binding.
- `.planning/research/PITFALLS.md`: read the entries for the area you touch.

Never edit anything under `.planning/`. It is GSD's plan.

## Status

The project scaffold exists (DIST-01): the Vite + Ionic React web app, the
Capacitor Android project in `android/` with every native plugin from `STACK.md`,
and the commands below. The English string catalog and its checks exist (SET-09).
Tolerant RSS 2.0 / RSS 1.0 (RDF) / Atom 1.0 parsing exists in `src/core/feed/`
(FEED-03), with its regression fixture corpus in `fixtures/feeds/`. Adding a feed
by URL exists (FEED-01): the Drizzle schema, migrations, migration runner and feed
repository in `src/data/`, the HTTP and DB adapters with their web stand-ins in
`src/platform/`, the add-feed service in `src/services/feeds/`, and the List/Feeds
tab shell in `src/ui/`. Re-fetching a feed exists (FEED-07): the refresh service
`src/services/feeds/refreshFeed.ts` (exported as `refreshFeedById`) adds only
articles the feed does not have, through the repository's `insertNewArticleIds`; on
the feed's own row it writes only the health columns (FEED-06), and a NULL `favicon` /
`site_url` through `fillMissingMetadata` (DATA-01).
The schema holds the analysis-state tables (`article_classification`, `criteria`,
`criterion_matches`, `analysis_state`, `article_override`); since AI-01 the analysis
repository writes `article_classification` and `analysis_state` (below), and nothing
writes the other three yet. The reading list
exists (LIST-01): the article repository `src/data/repos/articles.ts` with the
paged, keyset query of non-filtered articles (`listVisible`) and its index
`idx_articles_sort_key` on `(COALESCE(published_at, fetched_at), id)`, the
article service `src/services/articles/` (`listReadingList`) on the database
opened once in `src/services/database.ts`, the Preferences adapter
`src/platform/preferences.ts`, and the virtualized List tab with the newest/oldest
sort order in its ⋮ menu, persisted through Preferences. Feed autodiscovery exists
(FEED-02): the add sheet takes a website URL too. The DOM-free helpers (feed MIME
types, `COMMON_FEED_PATHS`, dedupe) are in `src/core/feed/discovery.ts`; the
DOMParser `<link rel="alternate">` extractor and the common-path probing (2 at a
time, only when the page declares no feed) are in
`src/services/feeds/discoverFeeds.ts`. `addFeed` returns `candidates` when it finds
several feeds, which the sheet shows in `FeedPicker`
(`src/ui/components/FeedPicker.tsx`), and `no-feed-found` when it finds none.
The reader exists (READ-01): a tap on a list row pushes `/list/article/:id` (`readerPath`), a
full-screen page that reads the article with `getReaderArticle` and renders its
body (feed content, else the summary) through `sanitizeArticleHtml` in
`src/services/reader/sanitize.ts`, which turns the HTML into a `ReaderNode` tree
that `src/ui/reader/ArticleBody.tsx` maps to React elements. Images are placeholders
that load only on request (READ-08), tracking pixels are dropped, embedded media become
placeholders, and a link or media tap opens the Share link / Copy link sheet
(`src/ui/reader/LinkSheet.tsx`, over `src/platform/share.ts`).
`fixtures/feeds/rss2-hostile-content.xml` holds the hostile cases that
`tests/e2e/sanitize.spec.ts` checks.
Read state exists (LIST-03): `articles.is_read` and `read_at` (migration
`0003_read_state`), written only through the repository's `setRead`, which the
article service wraps as `openArticle` (the reader calls it once per article id it
opens) and `markArticleUnread`. `listVisible` returns `isRead`.
`patchArticleInLists` in `src/ui/readingListCache.ts` patches the row in every
cached reading-list page in place and never invalidates or refetches, so a read
change never moves a row (D-13). Read rows carry `reading-row--read`: a weight-400
title in `--ion-text-color-step-400` and a visually hidden "Read" at the end of the
row's name. The reader header's Mark as unread button marks the article unread and
shows a toast.
Pull-to-refresh exists (LIST-08): an `IonRefresher` on the List and Feeds tabs
(also over their empty states, which sit in the same `IonContent`) calls `useRefreshAll` (`src/ui/useRefreshAll.ts`),
which runs `refreshAllFeeds` from `src/services/feeds/`. It is single-flight (a
pull during a run joins it), refreshes every feed through `refreshFeed` at most 4
at a time (`refreshAll` in `src/services/feeds/refreshAll.ts`), and returns
`offline` without fetching when `isOnline` from `src/platform/network.ts` (the only
importer of `@capacitor/network`; `navigator.onLine` in the browser) says so. New
articles get no analysis rows, so they stay pending for analysis. The toast comes
from `refreshToast` in `src/ui/refreshMessages.ts`: new articles, failed feeds
(with a View action that opens the Feeds tab), both, offline, or none when nothing
changed. Every repository transaction goes through the shared per-database write
queue (`serialized` in `src/data/writeQueue.ts`), so they run one after another,
whichever repository started them, because Drizzle's begin/commit on the one SQLite
connection cannot overlap.
The automatic refresh exists (BG-03): `AppShell` checks on cold start and on every
resume (`onResume` in `src/platform/appLifecycle.ts`, which is `@capacitor/app`'s
`resume` on a device and `visibilitychange` to visible in the browser) and runs
`useRefreshAll('auto')` when `isAutoRefreshDue()` says the last completed refresh is
more than 15 minutes old (`shouldAutoRefresh` in
`src/services/feeds/autoRefresh.ts`; a missing or future stamp is due). The stamp is
the Preferences key `refresh.lastSuccessAt`, written by `refreshAllFeeds` after every
`done` run, pull or auto, even when feeds failed; an offline run does not write it.
An automatic refresh shows the same toasts as a pull but is silent when offline, and
shows an indeterminate `IonProgressBar` in the List and Feeds headers while
`useAutoRefreshing()` from `src/ui/refreshStatus.ts` is true; a pull shows only the
refresher. `ReadingList` anchors the scroll position: when rows change while the
list is scrolled, it finds the first visible row by id in the new rows and moves
`scrollTop` by the rows inserted above it (× 112px) before paint; at the top, new
rows just appear there.
Mark all as read exists (LIST-04): `ArticleView` in `src/data/repos/articles.ts` is
`{ kind: 'all' }` or `{ kind: 'feed'; feedId }` (and `{ kind: 'saved' }` since LIST-09; the
feed view has its own page since LIST-07). The article repository's `countUnread(view)` counts the view's visible unread articles;
`markAllRead(view, now)` marks them read in one transaction, chosen by a SQL
predicate over the whole view (not the loaded rows), and returns their ids; and
`markUnreadMany(ids)` marks exactly those ids unread again. Both bulk writers run on
the shared write queue and update at most 500 ids per statement. The article service
wraps them as `countUnreadInView`, `markAllReadInView` and `undoMarkAllRead`. The
List tab's ⋮ menu shows, after the sort order, a 1px divider, the "Unread only"
toggle and a "Mark all as read" item, disabled while the unread count (`useUnreadCount`, key
`['unreadCount', view]`, re-read each time the menu opens) is unknown or 0. The
action dims the rows in place with `patchArticlesInLists` and shows a toast with
Undo for 5000ms, which marks exactly the changed articles unread again; a failed
write shows an error toast and changes no row.
The Unread only toggle exists (LIST-05): one global setting, stored in the Preferences
key `readingList.unreadOnly` (`getUnreadOnly`/`setUnreadOnly`; only `'true'` reads as
on), held in the query `UNREAD_ONLY_QUERY_KEY` (`useUnreadOnly`) and applied
optimistically, so a failed write still applies for the session. Toggling it leaves the
menu open; a sort choice and Mark all as read close it. `listVisible` takes
`unreadOnly` and `since` (ms epoch): with `unreadOnly` it adds `is_read = 0 OR read_at
>= since` to the same keyset query and index. `since` is when the page (`ReadingListPage`, since
LIST-07) loaded the list, so
an article read while the list is shown (in the reader or by Mark all as read) keeps its
row, dimmed, until the list loads again. The page resets it to `Date.now()` when Unread
only is toggled, when the sort order changes, when a refresh completes with `done` (pull,
automatic or after an import; `useRefreshAll` bumps `useRefreshesDone()` in `src/ui/refreshStatus.ts`)
and when the List tab is entered again from another tab. Coming back from the reader is
not a reset: a row tap sets a flag that the next `useIonViewWillEnter` clears. With
Unread only on, `since` is part of the list's query key, and the previous cutoff's rows
stay on screen while the list loads again; with it off, the key is the order alone, as
before.
First-run and empty states exist (LIST-11): the shared `EmptyState` in
`src/ui/components/EmptyState.tsx` (a centred column at most 320px wide, 64px below the
content top: a 64px muted `aria-hidden` icon, a 20/500 heading, a 16/400 medium body and
full-width stacked buttons) and `FirstRunEmptyState` beside it. `pickListEmptyState` in
`src/ui/emptyStateKind.ts` picks the List tab's state from the feed count, row count and
Unread only: `firstRun` with no feeds, else `allCaughtUp` with Unread only on and no rows,
else `noArticles` with no rows, else none. First run ("Start with your news sources", with
Add feed opening the page's add-feed sheet) shows on the List and Feeds tabs, under the
Feeds tab's FAB and without the List tab's ⋮ menu. All caught up (Show read articles turns
Unread only off through `changeUnreadOnly`) and No articles yet (no button) show only on the
List tab, with the ⋮ menu. `ReadingList` asks `Home` for them through its `emptyState`
prop only once the query's own first page has loaded: never while the list loads nor over the
previous cutoff's placeholder rows, so rows read in place stay until the list loads again
(D-13). The first-run state has Import OPML as its second, outlined button (DATA-01, below).
Saved articles exist (LIST-09): `articles.is_starred` and `starred_at` (migration
`0004_saved`) and the partial index `idx_articles_starred_sort_key` on
`(COALESCE(published_at, fetched_at), id) WHERE is_starred = 1` (hand-written migration
`0005_saved_sort_key`). Saved state is written only through the repository's `setStarred`
(one UPDATE guarded by the current state; `starred_at` keeps the first save and is cleared on
unsave; read state is untouched), which the article service wraps as `setArticleSaved`.
`ArticleView` gains `{ kind: 'saved' }`, and `listVisible` takes the view: the saved view lists
every saved article, filtered or read ones too (no `notFiltered`, no Unread only), with the
same keyset paging, and writes `is_starred = 1` as a literal so SQLite uses the partial index.
Rows and `ReaderArticle` carry `isStarred`; a saved row ends its meta line with a filled primary
`bookmark` and a visually hidden "Saved" before "Read" in its name. The Saved tab
(`src/ui/pages/Saved.tsx`, `/saved`, between List and Feeds) shows the saved view in the shared
sort order with a sort-only ⋮ menu and the "Nothing saved yet" empty state; its query key is
`['readingList', 'saved', order, since]`, and `since` is reset when the tab is entered from
another tab, so the list loads again then but not on a return from its reader. `readerPath(view,
id)` pushes the reader over the page that lists the view (`/list/article/:id`,
`/saved/article/:id` or `/feeds/:feedId/article/:id`), and the reader's Back goes to that page
(`listPath(view)`) when it was opened directly. The reader has a footer
(`src/ui/reader/ReaderFooter.tsx`) with one Save / Remove from saved button (`aria-pressed`),
which patches the article and every cached list in place, then writes, and reverts both
silently when the write fails; there is no toast.
Swipe actions exist (LIST-10): every `ReadingList` row (List and Saved tabs) is an
`IonItemSliding` holding the row's native button inside an `IonItem` (no padding, page
background), so the row keeps its 112px height and DOM hooks. A swipe left reveals the end side,
`IonItemOption color="medium" expandable` "Read" / "Unread", which toggles read state through the
article service's `setArticleRead` (the repository's `setRead`); a swipe right reveals the start
side, `color="primary"` "Save" / "Unsave", which toggles saved state through `setArticleSaved`. A
full swipe (`ionSwipe`) or a tap on the revealed 72px option commits once: it closes the row,
plays `impactLight()` from `src/platform/haptics.ts` (the only importer of `@capacitor/haptics`),
patches every cached list with `patchArticleInLists` and writes, patching back silently when the
write fails; no toast, and the row stays in place (D-13). Edge dead-zone: a capture-phase
`touchstart`/`mousedown` handler on the list sets `disabled` on the target `ion-item-sliding`
when the gesture starts within `EDGE_ZONE_PX` (32px) of either window edge (`startsInEdgeZone`
in `src/ui/gestures/edgeDeadZone.ts`), and clears it for any other start, synchronously, before
Ionic's own pointer-down handler decides whether the swipe can start, so the system back gesture
wins.
Reader Next / Previous exists (READ-05): the article repository's `neighbor({ view, order, unreadOnly,
since, from, direction })` returns the id of the article after `from` (`{ sortKey, id }`) in the list
order for `'next'`, or in the opposite order for `'prev'`, or null at that end, with `LIMIT 1`. It
builds its WHERE with `listWhere`, the predicate builder `listVisible` uses too (`notFiltered` and Unread
only / `since`, both skipped for Saved, `viewPredicate`, and the keyset range plus id tie-break), so it is
answered from `idx_articles_sort_key` (or `idx_articles_starred_sort_key`) without a temporary sort, and
the anchor need not be in the view. `ReaderArticle` carries `sortKey` (`sort_key`). The article service
wraps it as `findNeighbor(context, from, direction)`. `src/ui/readerContext.ts` holds the list the reader
was opened from in memory (`ReaderContext`: view, order, Unread only, `since`): `ReadingList` sets it on a
row tap from its own props (Unread only off for Saved). The reader takes its route's view as a prop
(`MainTabs`: All on `/list/article/:id`, Saved on `/saved/article/:id`, and `FeedReader` builds `{ kind:
'feed', feedId }` from `/feeds/:feedId/article/:id`) and uses the stored context when `isSameView` says it
is the same view (the same kind and, for feeds, the same `feedId`); otherwise (a reload or a deep link) it
builds one from the route's view, the stored order and Unread only and `since` = when the reader opened,
and stores it, so paging keeps it. The footer (`ReaderFooter`) has five equal positions, `‹ Prev · Share · Aa
· Save · Next ›`, with Aa opening the text and theme sheet (READ-04); Previous (`chevronBack`) and Next
(`chevronForward`) are icon-only 48×48 `.reader-footer-button`s (`.reader-footer-previous`,
`.reader-footer-next`; Share adds `.reader-footer-share` and Save `.reader-footer-save`), disabled at 0.38
opacity at the ends. The
toolbar's id is `READER_FOOTER_ID` (`reader-footer`), which every reader toast anchors to. Each direction
is a TanStack query keyed `['neighbor', id, direction, …context]` (no retry): a spinner replaces the icon
while it is pending, and a tap after a failure refetches it, then shows "Couldn't load the next article."
when it fails again. Paging runs `router.push(readerPath(tab, id), direction, 'replace', undefined,
animation)`, so Back returns to the list in one step; Ionic reuses the reader page for the new id, which
scrolls to the top and is marked read by the reader's `openArticle` effect. Next slides the new article in
from the end edge and Previous from the start edge over 200ms (`createAnimation`); with
`prefers-reduced-motion: reduce` it is an instant swap (direction `'none'`, no animation). Swipe paging is
in `src/ui/gestures/swipePaging.ts`: `classifySwipe` pages Next on a left swipe and Previous on a right
one when the travel is at least 30% of the viewport width or the average speed at least 0.3 px/ms, within
30° of horizontal, and never for a start within `EDGE_ZONE_PX` of either edge. `useSwipePaging` puts
passive single-touch `touchstart`/`touchend` listeners on the reader's `IonContent`, ignores gestures that
start in a `pre` or `.reader-scroll-x` block, and moves nothing with the finger.
`fixtures/feeds/rss2-wide-blocks.xml` has an article with a code line and a table wider than a phone.
Sharing an article's link exists (READ-07): the footer's Share (`shareSocialOutline`) calls `shareLink`
from `src/platform/share.ts` with the article's title, its link and the dialog title "Share article", and
nothing else (no body text, summary or feed URL). It is disabled at 0.38 opacity when the article has no
link, with no fallback URL. Cancel is silent, any other failure is dropped without a toast, and sharing
changes no article state.
Feed list counts exist (FEED-05): the article repository's `unreadCountsByFeed()` returns, in one
`GROUP BY feed_id` query under the reading list's `notFiltered` predicate, each feed's count of unread
visible articles (exact, independent of Unread only and `since`; a feed with none is absent). The feed
service's `listFeedsWithStats()` merges it into the feed list as `FeedWithStats` (`Feed & { unreadCount
}`), ordered by `compareFeedsByName` (`src/services/feeds/feedOrder.ts`: `Intl.Collator` at
`sensitivity: 'base'`, then id), and `useFeeds()` reads it under `FEEDS_QUERY_KEY`. Each Feeds-tab row
keeps its favicon or `logoRss`, shows the title on one line with an ellipsis (`.feed-title`) and, when
the count is above 0, ends with an `aria-hidden` `IonNote` (14px, `medium`, never a badge) formatted
with `Intl.NumberFormat(locale)`, plus a visually hidden `feeds.row.unread` plural ("2 unread"); at 0
there is neither. The counts stay fresh without read-state writers touching them: the Feeds page
refetches `FEEDS_QUERY_KEY` in `useIonViewWillEnter`, and `useRefreshAll` invalidates it with the
reading list after a `done` refresh.
Feed health exists (FEED-06): `feeds.last_fetched_at`, `last_error`, `last_error_status` and
`last_new_article_at` (migration `0006_feed_health`, all nullable), written only by the feed
repository's `recordFetchResult(feedId, outcome, now)` (one `UPDATE` of that feed's row on the write
queue: a success sets `last_fetched_at` and clears the error and status, and moves
`last_new_article_at` only when it added articles; a failure sets `last_fetched_at`, the code and
the status and keeps `last_new_article_at`) and by `insertWithArticles` (a new feed is fetched at
`now`, with new articles at `now` when it saved any). `refreshFeed` records every outcome except
`feed-missing`: `refreshed` as a success with its `added`, `http-error` with its status, and every
other kind as its result code with a null status; never a response body or message. A failed health
write is swallowed and never changes the refresh result. `feedHealthHint(feed, now)` in
`src/ui/feedHealth.ts` gives each Feeds-tab row exactly one hint on line 2 (`.feed-health`, 14px,
medium, one line with an ellipsis, under the `.feed-title`; rows are at least 72px), in priority
order: `failed` (a 16px danger `alertCircle` and "Last update failed" in danger), else `stale` when
`STALE_DAYS` (30) or more whole days have passed since `last_new_article_at` (else `created_at`) (a
16px medium `timeOutline` and the `feeds.row.stale` plural), else `updated` ("Updated {time}" with
`formatRelativeTime` of `last_fetched_at`), else `never` ("Not updated yet"). The hints stay fresh
the same way as the counts.
Browsing by feed exists (LIST-07): the index `idx_articles_feed_sort_key` on `(feed_id,
COALESCE(published_at, fetched_at), id)` (hand-written migration `0007_feed_sort_key`) answers the feed
view's `listVisible` pages and `neighbor` without a temporary sort; its WHERE still comes from `listWhere`.
Each Feeds-tab row is an `IonItem` (no `button` attribute, `lines="none"`) holding one native `<button
className="feed-row-hit">` with the favicon or `logoRss`, the title, the health hint and the count, laid
out as the md item laid out its slots, with its own inset line and a `:focus-visible` outline; a tap pushes
`feedPath(feed.id)` (`/feeds/:feedId`, in `src/ui/tabBar.ts`). That route is `FeedArticles`
(`src/ui/pages/FeedArticles.tsx`): it parses the id with `parseFeedId` (positive integers only), finds the
feed in `useFeeds()` and renders `ReadingListPage` (`src/ui/components/ReadingListPage.tsx`) with `{ kind:
'feed', feedId }`, the feed's title (one line, ellipsis) and a Back button to `/feeds`, or, for a malformed
id or a feed that does not exist once the feeds are read, the "Feed not found" `EmptyState` with Back and
no ⋮ menu or list (nothing while the feeds load). `ReadingListPage` is the one page component for the List
tab (`Home`: All, the app name, no Back, the first-run state without feeds) and feed lists: the ⋮ menu (sort,
Unread only, Mark all as read for its view), Undo, the `since` rules, the empty-state choice, the refresher
(which refreshes every feed) and the auto-refresh progress bar. Sort order and Unread only are the shared
global preferences. `useReadingList` keys a feed list as `['readingList', 'feed', feedId, order]` (plus
`since` with Unread only on), apart from All and every other feed, and shows the previous cutoff's rows as
a placeholder only for the same view and order; all keys stay under `READING_LIST_QUERY_KEY`. The tab bar
shows on `/feeds/:feedId` and hides on its reader, `/feeds/:feedId/article/:articleId` (`FeedReader`, which
sends a malformed feed id to that feed's page), which pages inside the feed and replaces itself in history.
Feed settings exist (FEED-04): `feeds.custom_title` and `feeds.removed_at` (migration `0008_feed_settings`,
both nullable). The route `/feeds/:feedId/settings` (`feedSettingsPath`, tab bar shown) is `FeedSettings`
(`src/ui/pages/FeedSettings.tsx`), opened from the 48×48 ⋮ `IonButton` (`.feed-row-options`, "Options for
{feed}") that ends each Feeds-tab row as a sibling of `.feed-row-hit` (both sit in `.feed-row-parts`, which
draws the inset line), and from "Feed settings" (`settingsOutline`), the last item of a feed list's ⋮ menu
(`ReadingOrderMenu`'s `onFeedSettings`, passed only by `FeedArticles`). A malformed id or a feed not in
`useFeeds()` shows Feed not found. The page has a Feed section (Name: `custom_title`, placeholder the feed's
own title; Feed URL; Save changes, enabled only when the trimmed name or the URL differs from the stored
value and the URL is not empty), a read-only Status section (Last checked, Last new article, Last error
through `feedErrorMessage` in `src/ui/feedErrorMessages.ts`, and the stale text) and Remove feed. The
display name is `COALESCE(custom_title, title)`: `listVisible` and `getArticle` select it as `feed_title`,
and `listFeedsWithStats` returns it as `displayName`, which orders the Feeds tab (`compareFeedsByName`) and
titles the Feeds rows and the feed page. `renameFeed` (`renameFeedById`) trims and stores null for a blank
name. `changeFeedUrl` (`changeFeedUrlById`) returns `invalid-url`, `unchanged` (same `feedUrlKey`, no
fetch), `already-following` (another followed feed has the key), `candidates` (the page's feeds, shown in
`FeedPicker` in a 0.75 sheet; a pick runs it again with `discover: false`), `no-feed-found`, the add-feed
fetch errors, `save-failed` (also for a feed that is not followed) or `updated`; it shares
`validateFeedUrl` with `addFeed`. On `updated` it writes only `url` / `url_key` (`updateFeedUrl`), then
inserts the new URL's unseen articles (`insertNewArticles`) and records the fetch as health; every other
result leaves the row as it was. The page saves the URL first and the name only once the URL step
succeeded. Removal (`removeFeedById`, after the "Remove feed?" alert) is the feed repository's
`removeFeed(id, now)`, one transaction: it deletes the feed's unsaved articles (content and analysis rows
cascade), then deletes the feed row when nothing is left, or else turns it into a tombstone with
`removed_at = now` and `url_key = '#removed:<id>'` (no feed URL key has `#`, so the URL can be added
again); `'missing'` when no followed feed has the id. Saved articles of a tombstone stay in Saved and the
reader with its display name and favicon. `list`, `findById` and `findByUrlKey` return followed feeds only,
so refreshes, duplicate checks and the Feeds tab never see a tombstone; `insertNewArticles` returns null
and inserts nothing for a feed that is no longer followed, which `refreshFeed` reports as `feed-missing`
(not counted as failed, no health written). The article repository's `visible` predicate (All and feed
views: `listVisible`, `neighbor`, `countUnread`, `markAllRead`, `unreadCountsByFeed`) adds a
primary-key `NOT EXISTS` on `removed_feeds` (an alias of `feeds`), so the lists keep their index order;
Saved does not. `pruneRemovedFeeds()` runs at the start of every `refreshAllFeeds` (a failure is swallowed):
it deletes articles unsaved since their feed was removed, then tombstones with no articles left.
Full-text extraction exists (READ-02). The reader's body follows a fallback chain, decided by the pure
`resolveReaderBody` in `src/services/reader/readerBody.ts`: complete feed content
(`isCompleteFeedContent`: at least 1,500 plain-text characters, not ending in a truncation marker such
as "…" or "Read more"), else the extracted page (shown first once cached), else the feed's own text (its content, else the summary) with a
notice, and an extraction when the article has a link, the device is online and this view has not
started one. Extraction runs when an article is opened (D-10), through `extractArticleById` in
`src/services/reader/` (`extractArticle.ts`, with injected deps): a plain GET of the article link with
`ACCEPT_HTML` (`HttpGetOptions.accept`, 5 MB limit), the body decoded by `decodeHtmlBody` in
`src/core/feed/decode.ts` (Content-Type charset, else a meta charset in the first 1024 bytes, else a BOM,
else UTF-8), parsed with `DOMParser` with a `<base>` set only in that detached document, checked with
`isProbablyReaderable`, then `Readability` (`charThreshold` 500) and `isUsableExtraction` from
`src/core/feed/contentQuality.ts` (at least 500 characters and not a cookie-consent or subscription wall:
under 3,000 characters with a phrase from `CONSENT_WALL_PHRASES`). The outcome is cached in
`article_content`: `source` `extracted` with the page's raw HTML, or `failed`, with `extracted_at`
(migration `0009_extracted_at`), written by the article repository's `saveExtraction` (one upsert on the
write queue that keeps the feed's html when a failure has none), so a page is never fetched twice and the
text stays available offline. Offline returns `offline` without a request or a save. Calls are
single-flight per article id. `getArticle` returns `contentSource` and `extractedAt`. The reader shows a
status slot 24px below the byline: "Loading full article…" with a 16px spinner (`role="status"`) while
extracting, or a notice on the secondary surface (radius 8px, padding 16px): extraction failed with Try
again (`extractArticleById(id, { retry: true })`), or offline with no button. The extracted text replaces
the feed's text with a 150ms fade (none with reduced motion), keeping the scroll position. The article
query and the reader's `['online']` query (`isOnline`, re-read on every open) use `networkMode:
'always'`, so TanStack Query does not pause them offline.
Always fetch full article exists (READ-03): `feeds.full_article` (migration `0010_full_article`, not null,
default off), written only by the feed repository's `setFullArticle(id, on)` (one `UPDATE` of that column on
the write queue, followed feeds only), which the feed service wraps as `setFeedFullArticle`. The repository's
`insertNewArticleIds(feedId, items, now)` returns the ids of the articles it inserted, in insertion order
(null for a feed no longer followed); `insertNewArticles` counts them. `refreshFeed` inserts the items newest
first by `publishedAt` (undated last, ties in feed order), and for a `fullArticle` feed that added articles
calls `RefreshFeedDeps.prefetch(ids)` once without awaiting it, so prefetch never changes the refresh result
or its toast; add-feed and a URL change never prefetch. `src/services/feeds/index.ts` wires it to
`enqueuePrefetchById` from `src/services/reader/`, which shares `extractArticleById`'s deps.
`enqueuePrefetch(ids, deps)` in `extractArticle.ts` is a module-level FIFO drained by at most
`PREFETCH_CONCURRENCY` (2) workers, each calling `extractArticle(id, deps)` without retry and swallowing
errors per id, so a cached (`extracted` or `failed`) or link-less article makes no request, an on-open
extraction joins a running prefetch, and a prefetched page opens with its full text, offline too. Ids still
queued when the app closes extract on open. The Feed settings page has a Full article section between Feed
and Status: an `IonToggle` "Always fetch full article" with its 14px medium helper
(`.feed-settings-full-article-helper`), which saves at once, apart from Save changes, shows the new state
optimistically and goes back to the previous one when the write fails; `FEEDS_QUERY_KEY` is invalidated
after either.
Theme and reader text size exist (READ-04). `src/ui/theme/appTheme.ts` holds `ThemePreference` (`light`,
`dark`, `system`) and the pure `resolveDark`, `READER_TEXT_MULTIPLIERS` (0.875 / 1 / 1.125 / 1.25 / 1.5),
`DEFAULT_TEXT_STEP` (1), `textSizeFromStored` and `readerFontSizePx` (re-exported from the DOM-free
`src/ui/theme/appearance.ts`, which the Preferences adapter imports), plus `applyTheme(pref)` and
`applyInitialTheme()`. Dark mode is class-based: `main.tsx` imports Ionic's `dark.class.css`, and the dark
overrides in `theme.css` and in the Material You stylesheet (`primaryColorCss`) use `:root.ion-palette-dark`.
`applyTheme` toggles `ion-palette-dark` on `<html>` and calls `setSystemBarsDark`, and keeps one
`prefers-color-scheme` listener that re-applies both on every system scheme change. `main.tsx` awaits
`applyInitialTheme()` with `applyDynamicColor()` before the first render, so the app never shows in the wrong
palette. In light mode the tab bar sits on the secondary surface (`--ion-background-color-step-50`, else
`#f2f2f2`). The Preferences keys are `appearance.theme` (`getTheme`/`setTheme`; anything but `light` or
`dark` reads as `system`) and `reader.textSize` (`getTextSize`/`setTextSize`, the step 0..4 as a string),
independent of each other. `src/ui/appearanceQuery.ts` holds `useTheme`/`useSetTheme` and
`useTextSize`/`useSetTextSize` (keys `THEME_QUERY_KEY`, `TEXT_SIZE_QUERY_KEY`): a setter updates the query
data, applies the change and then writes, swallowing a write failure, so the change still applies for the
session. Settings (`src/ui/pages/Settings.tsx`, route `/settings` = `SETTINGS_PATH`, full screen with no tab
bar) has an Appearance section: the Theme radio group (Light / Dark / System default) and the Reader text
size range with its preview at that size (the AI analysis and Images sections are below); it is opened from the gear (`SettingsButton`, `settingsOutline`,
"Settings") at the end of the List, Saved and Feeds headers, before their ⋮; a feed's list and Feed settings
have none. The reader's footer Aa (`textOutline`, "Text and theme", `.reader-footer-text`) opens
`src/ui/reader/TextSettingsSheet.tsx`, a 0.4 sheet without a backdrop at that breakpoint, with a Theme
segment and a Text size range. The reader sets `--reader-font-size` (`readerFontSizePx(step)`) inline on its
`.reader-column`, so only the em-based reader sizes scale; the source line, byline, notices and footer keep
their fixed sizes.
Offline reading and reader images exist (READ-08). Previously fetched text reads offline from SQLite: complete
feed content and a cached extraction open with no notice and no request after a reload, and only an article with
neither shows the offline notice (`tests/e2e/offline.spec.ts`). Images load only on request (D-01): the DOM-free
`sniffImageType` in `src/core/feed/imageType.ts` accepts PNG, JPEG, GIF, WebP and AVIF by magic bytes (never SVG
or ICO), and `loadImage(url, kind, deps, { retry })` in `src/services/images/loadImages.ts` calls `http.get(url, {
maxBytes: IMAGE_MAX_BYTES (5 MB), accept: ACCEPT_IMAGE })` and nothing else (no Referer, nothing naming the
article), at most `IMAGE_CONCURRENCY` (4) requests in flight across callers, one request per URL at a time
(single-flight), and returns a `data:<type>;base64,…` URI (through `bytesToBase64`, now in
`src/services/bytes.ts`, shared with the favicon fetch) or null. Only `src` values starting with `data:image/`
are rendered on an `img`; the CSP stays `img-src 'self' data:`. Outcomes are cached in `image_cache` (migration
`0011_images`: `url`, `kind` `full | thumb`, `data_uri`, `bytes` = the data: URI's length, `status` `ok | failed`,
`fetched_at`, `last_used_at`; primary key `(url, kind)`, index `idx_image_cache_last_used`; the reader uses
`full` only), written only by `createImageCacheRepo` in `src/data/repos/imageCache.ts` (`getMany` in chunked
`IN`, `put` as one upsert, `touch`, and `evictToFit(maxBytes)`, which deletes the least recently used rows until
the total is at most `IMAGE_CACHE_MAX_BYTES`, 50 MB; writes on the shared write queue). `loadImage` returns a
cached `ok` row (touched) with no request, a cached `failed` row as null with no request unless `retry`, and
otherwise fetches: success stores `ok` and then calls `evictToFit`; an HTTP error, `too-large` or unsniffable
bytes store `failed`; a `network` error stores nothing; a failed cache write never loses a loaded image.
`src/services/images/index.ts` wires it as `loadArticleImages(urls, { retry })` and the cache-only
`cachedArticleImages(urls)`, which never makes a request and touches the loaded rows it finds. The reader's
`useArticleImages` (`src/ui/reader/useArticleImages.ts`) holds each image's state by URL for the article id it
shows (reset when paging to another id, kept across the summary-to-extracted swap): on open it looks the URLs up
with `cachedArticleImages`, so cached images are loaded or failed before any is idle, and until then the box
shows only its icon and takes no tap. `src/ui/reader/ImagePlaceholder.tsx` renders idle ("Tap to load images",
a tap loads every idle image, D-04), loading (`IonSpinner` in place of the icon), failed ("Image unavailable", a
tap retries that image alone with `retry: true`) and loaded (`img` with its `alt` and width/height attributes,
max-width 100%, radius 8px, a 150ms fade, none with reduced motion); the box keeps the image's aspect ratio
(else 16:9) up to 240px tall, buttons are named from the catalog with the alt as `aria-description`, and a tap
inside a link never opens the link sheet. The "Load images" bar (`.reader-images-bar`, 48px, 24px under the
status slot or the byline) shows while an image is idle and the setting is off, and loads every idle image.
Load images automatically (D-02) is the Preferences key `images.autoLoad` (`getLoadImages`/`setLoadImages`;
only `'true'` reads as on), held in `LOAD_IMAGES_QUERY_KEY` (`useLoadImages`/`useSetLoadImages` in
`src/ui/appearanceQuery.ts`, optimistic like the theme) and shown as the Images section's toggle in Settings,
off by default: with it on, the reader loads every image still idle after the cache lookup, with no bar; while
it is read it counts as off. Loaded images render offline from the cache.
The complete reading-list row exists (LIST-02). `listVisible` returns `feedFavicon` (`feeds.favicon`, alias
`feed_favicon`) and `imageUrl` (alias `image_url`) with each `ReadingListRow`. The row's button holds
`.reading-row-text` (the title, then the meta line, 4px apart) and, at its end 16px after the text, the thumbnail
slot. The meta line is, in order: the favicon (`.reading-row-favicon`, 16×16, radius 4px, `aria-hidden`: an `img`
with an empty alt only for a `data:image/` favicon, else `IonIcon logoRss` in medium) 8px before the source
(`.reading-row-source`, which shrinks first with an ellipsis), the time with its middle dot (4px each side; both
omitted when undated), the saved bookmark, and the category slot `<span className="reading-row-category"
data-slot="category">`, which AI-01 fills (below) and which takes no width while empty. Read rows show the favicon and thumbnail at
opacity 0.6; every row stays 112px. `articles.image_url` (migration `0012_article_image`, nullable) is the
article's image from the feed, stored once at insert (`NewArticle.imageUrl` from `NormalizedItem.imageUrl`) and
never updated or backfilled. `itemImage` in `src/core/feed/parse.ts` picks it for RSS, Atom and RDF items, the
first candidate that `resolveUrl` keeps as absolute http(s) against the item base: a media thumbnail (item, group
or content level), a media content entry with `medium="image"` or an `image/` type, an enclosure with an `image/`
type (RSS `enclosure`, Atom `rel="enclosure"` link), then the first `img` src in the content, else in the summary,
found with a DOM-free regex and skipping tracking images (`isTrackingImage`: a side of 2px or less, or a
`TRACKER_PATTERNS` URL, both now in `src/core/feed/trackers.ts`, which `sanitize.ts` imports and re-exports).
`fixtures/feeds/rss2-media-thumbnail.xml` has one item per source. `loadImage(url, kind, deps, { retry })` takes
the kind (`'full' | 'thumb'`), which is part of the cache lookup, the touch, the stored row and the single-flight
key; for `'thumb'` it passes the sniffed data: URI to `deps.makeThumbnail` and caches its result as `ok`, or a
null as `failed`. `makeThumbnail` in `src/services/images/thumbnail.ts` draws a centre-cropped cover into a
144×144 canvas and returns a JPEG at quality 0.8, or null. `loadThumbnail(url)` in `src/services/images/index.ts`
loads a `'thumb'` through the same deps, so thumbnails share the cache, its 50 MB LRU cap and the concurrency
limit. `ReadingList`'s `useThumbnail(imageUrl, enabled)` queries `['thumb', url]` (`staleTime: Infinity`) only
for rendered rows with an `imageUrl` while `useLoadImages()` is `true`. The slot (`.reading-row-thumb`) is not
rendered with the setting off (or still being read) or without an image, is a 72×72 box (radius 8px, the
secondary surface) while loading, then holds the `img` (`alt=""`, `object-fit: cover`, a 150ms fade, none with
reduced motion), and is removed when the thumbnail resolves to null or errors.
OPML import exists (DATA-01). `parseOpmlFeeds(bytes)` in `src/core/opml/opml.ts` (DOM-free, re-exported from
`src/core`) returns `{ ok: true, entries, invalid }` (`OpmlEntry`: `url`, `title`, `siteUrl`) or `{ ok: false,
error: 'unreadable' | 'empty' | 'too-large' }` and never throws: a body over `OPML_MAX_BYTES` (2 MB) is `too-large`
before decoding; the text (`decodeFeedBody`) is `unreadable` when it contains `<!DOCTYPE` or `<!ENTITY` in any case,
so no entity is ever expanded, or when feedsmith's `parseOpml` throws; the outlines are walked with an explicit
stack, not recursion, and nothing below depth 64 is read (feedsmith's XML parser itself refuses more than 100 nested
tags, which is `unreadable`). Folders (no `xmlUrl`) are flattened and not kept; each `xmlUrl` goes through
`normalizeFeedInput`, and a null is counted as `invalid`; the title is the plain text (`plainText`, exported from
`parse.ts`) of `title`, else `text`; `siteUrl` is an absolute http(s) `htmlUrl`, else null. feedsmith drops a body
without outlines, so a file with no entries and no invalid ones is `empty`. The parser does not de-duplicate.
`importOpml(bytes, { feeds, now })` in `src/services/opml/importOpml.ts` (wired as `importOpmlFile` in
`src/services/opml/index.ts`) counts an entry whose `feedUrlKey` is already followed or seen earlier in the file as a
duplicate and saves the rest with one call to the feed repository's `insertFeeds(newFeeds, now)`: one transaction in
chunks of 50 on the write queue, all or nothing, `favicon` always null, `last_fetched_at` null (the Feeds row says
"Not updated yet"), the title the entry's or else the URL's host. It fetches nothing; a database error is thrown.
Imported feeds get their favicon on their first successful refresh: `fetchFavicon` and `FAVICON_MAX_BYTES` are in
`src/services/feeds/favicon.ts` (shared with `addFeed`), and `refreshFeed`, after a `refreshed` result for a feed
whose stored row has `favicon` and `last_new_article_at` both null, fetches `/favicon.ico` on the fetched feed's
site (else the stored site URL, else the feed URL) and calls `fillMissingMetadata(id, { favicon, siteUrl })`, one
`UPDATE` (followed feeds only) that sets each column to `COALESCE(column, ?)`; a feed with a favicon makes no such
request, and a failure there never changes the refresh result. The file comes from `pickOpmlFile()` in
`src/platform/filePicker.ts` (`text/x-opml`, `application/xml`, `text/xml` and `application/octet-stream`, one file,
read as base64; null on cancel). `useOpmlImport()` in `src/ui/opml/useOpml.ts` returns `importFromFile()`: it picks a
file (a cancel does nothing), shows the "Importing feeds…" `useIonLoading` (role `status`) while importing, then an
"Import finished" alert with one plural line each for the feeds added (always) and, when non-zero, the duplicates and
the invalid addresses (joined with a newline, shown with `white-space: pre-line` through `.opml-summary-alert`), and a
single Done importing button. Its dismissal invalidates `FEEDS_QUERY_KEY` and runs `useRefreshAll()` with the
`'import'` trigger, which shows the header progress bar like `'auto'` and the same toasts, silent offline; the user
stays on the tab. An `unreadable` or `too-large` result or any failure shows "Couldn't import this file" with the
unreadable copy, `empty` the same header with the empty copy, and no refresh runs. The Feeds header has a ⋮ menu
after the gear (`src/ui/components/FeedsMenu.tsx`, the `ReadingOrderMenu` popover pattern) with one item, Import OPML
(`cloudDownloadOutline`), and `FirstRunEmptyState` takes `onImportOpml`; both tabs pass the hook's
`importFromFile`. The fixtures are `fixtures/feeds/subscriptions-nested.opml`, `subscriptions-empty.opml` and
`not-opml.opml` (`tests/e2e/opml.spec.ts`). The `QueryClient` in `src/main.tsx` defaults every query to
`networkMode: 'always'`, since all of them read the local database or Preferences, so an import made offline
shows its feeds at once (the refresh after it returns `offline`).
OPML export exists (DATA-02). `generateOpml(feeds, now)` in `src/core/opml/opml.ts` (re-exported from `src/core`)
builds the file on feedsmith's `generateOpml`: the head title `OPML_EXPORT_TITLE` ("feed-reader feeds") and
`dateCreated` from `now`, then one top-level `type="rss"` outline per feed with `text` and `title` (the title),
`xmlUrl` and, when there is one, `htmlUrl`, and nothing else (no folders). Every URL it writes goes through
`withoutUserinfo(url)` in `src/core/feed/url.ts`: a URL without userinfo comes back byte for byte, one with a user
name or password as its href with both cleared, and anything that is not an http(s) URL as null, which leaves that
`htmlUrl` out (and the feed, for an `xmlUrl`); every URL in a title goes through it too. The stored feeds keep their
URLs as stored: userinfo is pruned from the exported text only. feedsmith refuses a document without outlines, so an
empty list throws. `exportOpml({ feeds, now })` in `src/services/opml/exportOpml.ts` (wired as `exportOpmlFile` in
`src/services/opml/index.ts`) reads the followed feeds with one `list()` call, so removed feeds are never exported,
passes each one's display name (`customTitle`, else `title`), `url` and `siteUrl` unchanged, and returns `{ fileName,
text }` with `fileName` `feed-reader-feeds-YYYY-MM-DD.opml` from the local date; it writes and fetches nothing.
`writeCacheFile(fileName, text)` in `src/platform/files.ts` writes it to `exports/` in `Directory.Cache` (UTF-8,
`recursive`) and returns the file URI, and `shareFile({ uri, fileName, dialogTitle })` in `src/platform/share.ts`
opens the share sheet with that one file, swallowing `'Share canceled'`. `useOpmlExport()` in
`src/ui/opml/useOpml.ts` returns `exportToShare()`, which runs the three in turn with the dialog title "Export
feeds"; a closed sheet shows nothing, any failure the "Couldn't export your feeds. Try again." toast anchored to
`TAB_BAR_ID`, and there is no overlay or alert. `FeedsMenu` lists Export OPML (`shareOutline`) under Import OPML,
disabled unless the Feeds tab's `useFeeds()` list is loaded and not empty (`canExport`); a tap closes the menu and
exports. `android/app/src/main/res/xml/file_paths.xml` grants the FileProvider only `<cache-path name="exports"
path="exports/" />` (01-SECURITY T-1-22).
Article categorization exists (AI-01). The pure core is `src/core/analysis/` (exported from `src/core`):
`categories.ts` (`CATEGORY_KEYS`, the 13 keys in their fixed order, `isCategoryKey`, `TAXONOMY_VERSION`),
`provider.ts` (the `AnalysisProvider` interface, one `analyze(articles)` that makes one request, never retries
and never throws, and `BatchOutcome`, `Connection`, `CONSENT_VERSION`, `CLOUD_LIMITS` / `CUSTOM_LIMITS`),
`payload.ts` (`toPromptInput`, which builds each article's `{ country?, title, link? }`: the title through
`visibleText` cut at 300 code points, the link through `promptLink` (AI-07, below), the country only when the feed
has one), `schema.ts` (Zod 4
with `jitless`: `validateItems`, which keeps one result per sent ref in sent order, turns an absent or unknown
category into `other` and counts it as coerced, stores nothing for a ref answered twice or not at all and counts
unparsable, unsent and repeated items as rejected; `wireJsonSchema` and the loose `Envelope`), `judge.ts` (`judge`
turns a reply of 4 or more items with at least half coerced into an `invalid-output` failure, D-15) and `prompts.ts`
(`SYSTEM_PROMPT`, the category rules of D-01 to D-07 pinned by its SHA-256 in `tests/core/analysis/prompts.test.ts`
at `PROMPT_VERSION` 1, and `userPrompt`, the articles as one JSON object). Pending work is derived from stored state,
never queued: `createAnalysisRepo` in `src/data/repos/analysis.ts` has `pending(limit, now)` (articles of followed
feeds with no classification, fewer than `MAX_ATTEMPTS` 3 attempts, `next_attempt_at` null or due and not older than
`MAX_ANALYSIS_AGE_MS` (72 hours, below), newest first by the `idx_articles_sort_key` expression then id, with no prompt
or taxonomy version condition, D-23, D-28;
each row carries its `sortKey` and `linkSharedInFeed`, below),
`markStarted(ids)` (attempts + 1, committed before the request) and `saveResults(rows, stamp)` (one transaction:
the classification stamped with provider, model, versions and the country sent, then the attempt rows deleted).
`src/services/analysis/runAnalysis.ts` sends batch after batch: a fresh random ref per request item, `markStarted`,
one `analyze`, `judge`, then the results mapped back by ref and saved; a failure is settled as described under AI-05
below, and batches are planned and same-link articles analyzed once as described under AI-06. `src/services/analysis/index.ts` has `requestAnalysis()` and `subscribeAnalysis` over the AI-05 controller.
`createProvider` returns the browser-dev fake (`src/services/analysis/fakeProvider.ts`) only outside the app
(`isNativeApp()` from `src/platform/appLifecycle.ts`) and in `import.meta.env.DEV`; in the app it returns the saved
connection's real provider (AI-03, below), and a production build in a browser has none. `AppShell` patches each saved result into the cached rows with `patchArticleInLists(queryClient,
id, { categoryKey })`, never refetching a list, so no row moves. `listVisible` left-joins `article_classification` and
returns `categoryKey` (alias `category_key`); the row fills its category slot only for a key `isCategoryKey` accepts:
the short name (`strings.categoriesShort`) in an `aria-hidden` span and the full one (`strings.categories`) in a
`.reading-row-hidden` span, as a 20px tag (4px side padding, radius 4px, the secondary surface, 14px/20px medium text,
8px start margin, an ellipsis), with no pending or failed label (D-20, D-24). The source shrinks first, down to 40px,
then the tag; the time and bookmark never shrink. The row's time shows `formatShortRelativeTime` ("3h ago",
`src/ui/relativeTime.ts`) in an `aria-hidden` span and the long form in a hidden span.
Each feed has a source country (D-06 to D-09): `feeds.language`, `feeds.source_country` (ISO 3166-1 alpha-2, or null
for no country) and `feeds.source_country_chosen` (migration `0013_source_country`, which also adds
`article_classification.source_country`, the country sent). `suggestCountry` in `src/core/feed/sourceCountry.ts`
takes the country-code ending of the site host, else of the feed host (skipping Google's generic endings unless under
com, net, org, gov or edu; never eu or asia; uk as GB), else the region of the language tag except en-US, else a bare
language that points to one country, and returns only codes from `ISO_COUNTRIES` (249). `addFeed` stores the parsed
language and the suggestion, an OPML import a suggestion from the addresses only, a refresh fills a NULL language, a
URL change replaces it, and `applySuggestedCountries` (`src/services/feeds/sourceCountries.ts`, wired as
`applyFeedSuggestions`) recomputes the suggestion of every unchosen feed at the start of each analysis run and when
Feed settings opens. Feed settings has a Source country section between Feed and Full article: a Country row with the
`Intl.DisplayNames` name (or "No country (international)") and "Suggested" while unchosen, which opens
`CountryPicker` (`src/ui/components/CountryPicker.tsx`, a full-height `IonModal` with a search that ignores case and
accents); a pick saves at once through `setFeedSourceCountry`, and a failed write restores the previous value with a
toast. The new country applies only to articles analyzed afterwards (D-09).

Analysis status, bounded retries and non-blocking analysis exist (AI-05). Pending work stays derived from stored state;
the analysis repository also has `fail(outcomes)` (the counted attempt stands, with each article's `last_error` and
`next_attempt_at`), `refund(outcomes)` (attempts − 1, never below 0, for a request certainly not billed, D-27),
`sweepStuck()` (an article at `MAX_ATTEMPTS` with no `last_error`, whose request never settled because the app was
killed, gets `INTERRUPTED`), `countFailed()` (followed, unclassified, 3 attempts and an error), `countPending(now)`,
`nextDueAt(now)` (the earliest future `next_attempt_at` of a pending article) and `clearWaits()` (every
`next_attempt_at` to NULL, attempts kept), all writes on the write queue. A `next_attempt_at` equal to now is due.
`src/services/analysis/policy.ts` is the pure failure policy: `failureAction(kind)` pauses on `auth`, `quota` and
`redirect`, holds on `rate-limit`, `server`, `network`, `timeout` and `unknown`, rejects on `bad-request`, counts
`invalid-output` and `truncated` as barren and retries `refused`; `nextAttemptAt` waits 5 minutes before the second
attempt and 2 hours before the third (D-16; no manual retry); `holdDelay` holds 1, 5, 30, then 120 minutes for the
1st to 4th hold in a row, or the provider's longer `retryAfterMs`; `barrenStep` pauses `unusable` after
`BARREN_PAUSE` (3) barren replies, counting a reply only when it held an article no barren reply held before (D-15,
D-33); `rejectionStep` refunds and isolates a rejected request of several articles (their error `isolate`, so each is
sent alone in the same run), keeps the counted attempt of an article rejected alone (`rejected`, D-31) and pauses
`bad-request` after `REJECTED_PAUSE` (2) previously unmarked articles rejected alone with no stored result between;
a remembered `rejected` article never counts again. The `rejected` mark (`REJECTED` in the analysis repository) is kept
through every later failure of that article and through `markStarted`, which otherwise clears `last_error`. In `runAnalysis` a billed failure keeps the attempt and an
unbilled one is refunded; an article on its last attempt, or marked `isolate` or `rejected`, is sent alone, so its
failure is never shared; an article a reply left out fails as `missing` with its wait; a stored result resets every
streak. It returns `done`, `paused` (with the reason), `hold` (with `until`) or `stopped` (its `shouldContinue`, checked
before every batch, said no), each with the streaks. `src/services/analysis/controller.ts`
(`createAnalysisController`) owns every run: a request during a run asks for exactly one more after it, so no article
is sent twice. Each run checks, in order, and stops at the first that fails before anything later is read or sent: the
own-key backend, this phone's consent record for `CONSENT_VERSION` (`hasCurrentConsent`), a saved connection, the key
when the connection needs one (a cloud provider always, a compatible server when `hasKey`; since SET-02 it counts only
when saved for the connection's origin, below), a valid connection (`isValidConnection`: a
compatible server's base URL must pass `checkBaseUrl`, AI-03), the foreground (`isForeground()` in
`src/platform/appLifecycle.ts`: `appStateChange` on a device, page visibility in the browser), online, no stored pause or
running hold, and room under the daily cap (`readRoomUnderCap(needed)`, SET-06, below). The pause and streaks are the Preferences key `ai.pause` (`getAnalysisPause`/`setAnalysisPause`, an
`AnalysisPauseState` from `src/core/analysis/pause.ts` as JSON; anything malformed reads as no pause), so every instance
and every reload sees them. `connectionChanged()` (a newly saved connection) and `testPassed()` (a passing key test)
store no pause and `clearWaits()` (D-30), then request a run; `settingsChanged()` (backend, cap or consent) only requests
one. Each of them ends a run in progress before its next batch while the reply in flight is settled and saved, and a
run started before a clear never stores its pause. Timers arm only in the foreground: at a hold's end, at the next
`nextDueAt` after a run, and at the next local midnight over the cap. Triggers call `requestAnalysis()` without awaiting
it: `AppShell` on start, on every resume and on every `onNetworkChange` (`src/platform/network.ts`: the plugin's
`networkStatusChange`, the window's `online`/`offline` in the browser), `useRefreshAll` after a `done` refresh,
`AddFeedSheet` after an added feed and Feed settings after a changed URL. `src/services/analysis/status.ts` has the pure
`deriveStatus` (the first of `consent`, `missing-key`, `auth`, `quota`, `bad-request`, `redirect`, `bad-address`,
`unusable`, `cap`, `offline`, `retry-later`, `running`, else `idle`; `off` without the own-key backend or a connection;
cap, offline and retry later only with pending > 0), `categoryState` and `currentAnalysisStatus()`; the controller emits
`{ kind: 'status', status: { condition, pending, failed } }` after every gate stop and batch. `useAnalysisStatus()` in
`src/ui/analysisStatus.ts` reads it, and `analysisMessage` in `src/ui/analysisMessages.ts` maps each condition to one
catalog message (`strings.aiStatus`, never provider text, an address or a key), its tone and its action, which carries
its label and destination (`AnalysisAction`: `{ label, path }`): **Review** (consent, D-35: "Analysis paused: agree again
to what is sent from this phone."), **Enter key**, **Check key**, and **Test key** for quota, bad request, redirect and
unusable, each opening `AI_CONNECT_PATH` (`/settings/ai/connect`), where a passing key test clears the pause, and **Change
limit** for the cap, which opens `AI_LIMIT_PATH` (SET-06, below); a disallowed address has none, since a key test cannot
clear it.
`AnalysisStatusSlot` (`src/ui/components/AnalysisStatusSlot.tsx`) renders it in `ReadingListPage`'s header, under the
toolbar (the List tab and feed lists; Saved and Feeds have none), as one non-dismissible `role="status"` block (48px
minimum, 16px/8px padding, a 16px icon or spinner, wrapping 14px text, the action at the end); the auto-refresh bar sits
over the header's lower edge in `.reading-list-progress`. A ResizeObserver on the page's `IonHeader` adds each change of
the header's height to the list's `scrollTop` when it is above 0, before paint, so the rows on screen stay still; at the
top they move with it (A-8). While the page is hidden (another tab, the reader over it) the header has no box and its
measurements are ignored; a slot that came or went meanwhile is made up for when the page shows again, from the scroll
position last seen while it was visible. `src/ui/pages/AiConnect.tsx` is the consent step: the disclosure (`strings.ai.disclosure`) with Agree and
continue (`agreeToDisclosure`: `recordDeviceConsent()`, then a run) and Not now, and, once agreed, Test key
(`testAnalysisKey()`: the two sample articles through the saved connection, SET-03 below; a pass calls `testPassed()`,
a failure shows a catalog message and changes nothing). With no saved connection the agreed page shows the connect form
(AI-03, below) with its own Test key on the typed values. The key field is SET-02 and the model field SET-04 (both
below). `getArticle` returns `categoryKey`,
`analysisAttempts` and `analysisError` (aliased), and the reader shows a 20px category line 8px under the byline, above
its status slot (`ReaderCategoryLine`, plain text, no retry): the full category name with `pricetagOutline`, "Waiting for a
category" with `hourglassOutline` while pending and AI is on, "Not categorized" with `alertCircleOutline` after 3 attempts
with an error, and no line with AI off and no category, nor for an unclassified, not failed article too old to be sent
(`categoryState` takes its `sortKey` and `now`). Every status or saved event invalidates the active queries under
`ARTICLE_QUERY_KEY` only, never a list; categories reach rows only through `patchArticleInLists`, and rows carry no
pending or failed label.

Each article is analyzed at most once, in token-bounded batches (AI-06). A stored result is final and never sent again,
whatever its prompt or taxonomy version (D-23): `pending` has no version condition, and the controller's single
flight sends no article twice. `src/core/analysis/batching.ts` (exported from `src/core`) has `estimateTokens(text)`
(UTF-8 bytes / 3, rounded up; `TextEncoder` only inside the function) and `planBatches(articles, limits)`, which walks
the prompt items in order and closes a batch at `limits.maxItems` or before the item whose
`estimateTokens(JSON.stringify(item))` would take it past `limits.maxInputTokens` (`CLOUD_LIMITS` 20 / 8,000, `CUSTOM_LIMITS` 8 / 2,500); an
item over the limit by itself goes alone, and nothing is dropped or reordered. `runAnalysis` reads a window of
`provider.limits.maxItems * 2` pending articles and sends only the first batch `planBatches` makes from the chosen
items. Before every pending read it calls the analysis repository's `reuseByLink({ promptVersion, taxonomyVersion })`
with `PROMPT_VERSION` / `TAXONOMY_VERSION` until it copies fewer than `REUSE_LIMIT` (500), and reports the copies through
`onSaved`; a copy is not a stored reply, so it resets no streak. `reuseByLink` is one transaction on the write queue,
with no request: it copies a stored result (category, language, provider, model, versions, analyzed time and country)
to an unclassified article of a followed feed with fewer than `MAX_ATTEMPTS` attempts, from a donor (any classified
article, a saved one of a removed feed too) with the same non-null `link`, `article_classification.source_country`
equal to the article's feed's `source_country` (null matches null) and the current versions, when the link occurs once
in the donor's feed and once in the article's feed; it deletes the article's `analysis_state` row, copies to at most
500 articles per call and returns the copied `{ id, categoryKey }`. `PendingArticle.linkSharedInFeed` is true when
another article of the same feed has the same non-null link. The run groups the window by `(link, country)`, never an
article with a null link or `linkSharedInFeed`, and widens each group with `pendingTwins(items)`: every unclassified
article of a followed feed with attempts left and the same link and country, whose link occurs once in its feed and that
is not older than `MAX_ANALYSIS_AGE_MS` at `now` (`pendingTwins(items, now)`), whatever its due time or place in the
queue. A group is one request item sent as its newest member (sort key, then
id); every member is marked, saved with the item's result, failed or refunded together, each with its own `nextAt`
from its own attempts and its own `REJECTED` mark; the item goes alone if any member must, counts as already rejected
if any member is marked `REJECTED`, and `barrenStep` gets the ids of every member. `rejectionStep(streaks, items,
rememberedAlone)` takes the member ids of each request item, so a lone item of several articles is rejected alone,
not isolated again. Copying and grouping never cross a different country, an older version, a null link, a link
repeated within one feed, a removed feed or an article with 3 attempts. Both lookups go through `idx_articles_link`, a
plain index on `articles.link` (migration `0014_articles_link`).

Article text cannot alter the analysis instructions, and every reply is validated before use (AI-07). Hidden text
never leaves the device (D-17): `payload.ts` has `visibleText(raw)`, which removes HTML comments and `script`, `style`
and `template` elements with their bodies, only when closed (an unclosed one stays text, and the tag name must be
followed by whitespace, `/` or `>`), turns tab, line feed, vertical tab, form feed and carriage return into spaces,
removes every `\p{Cc}`, `\p{Cf}`, `\p{Co}` and `\p{Default_Ignorable_Code_Point}` character (zero-width, ZWJ/ZWNJ,
bidi overrides, tag characters; never `\p{Cn}`) and collapses whitespace, with no normalization; and
`promptLink(link)`, which runs `withoutUserinfo`, decodes each percent-escape run that is valid UTF-8 with its
invisible characters removed, keeps ASCII percent-encoded (so only non-ASCII text such as an Arabic slug appears
decoded), leaves an invalid run as it was, removes raw invisible characters and cuts at 500 code points.
`toPromptInput` sends `truncate(visibleText(title), 300)` and `promptLink(link)`. `plainText` in
`src/core/feed/parse.ts` removes comments and script, style and template bodies before the tag removal, by the same
rule, in linear time (an opener with no closer later in the text is skipped without searching); both use
`withoutHiddenMarkup` in `src/core/feed/hiddenText.ts`, the one definition of those patterns. Markup that only appears
after entity decoding (a double-escaped comment) is still stored as literal text and removed by `visibleText` when
sent; titles stored before are not rewritten. `fixtures/feeds/rss2-hidden-text.xml` carries each hidden construct in
its titles and links. `runAnalysis` passes every `ok` reply through `validateItems` with the refs it sent, before
`judge` and the save, adding the new `rejected` and `coerced` counts to the provider's own, so an unsent or repeated
ref, a category that is not a key and a malformed `lang` are handled the same whatever the provider did.

Choosing the AI backend exists (SET-01). Settings starts with an AI analysis section: one `IonItem button`
(`sparklesOutline`, "AI analysis", a chevron) that opens `AI_SETTINGS_PATH` (`/settings/ai`, full screen, Back to
Settings), with an end `IonNote` (`.settings-ai-note`, 14px): nothing until the backend and the connection are read, "Off" when the effective
backend is No AI, else "Paused" while `useAnalysisStatus().condition` is `consent`, `missing-key`, `auth`, `quota`,
`bad-request`, `redirect`, `bad-address`, `unusable`, `cap` or `offline`, else the saved connection's provider name
(`strings.ai.providers`: Anthropic, OpenAI, OpenAI-compatible). `src/ui/pages/AiAnalysis.tsx` starts with "Analyze
articles with", an `IonRadioGroup` (`name="ai-backend"`) holding its own `IonListHeader`, so Ionic names the group
after the header on every render (an `aria-labelledby` from React is dropped at the next render), with No AI first (the default) and Own API key, each a 16px
name over 14px medium helper text inside the radio's label, which wraps in full (`.ai-backend-option::part(label)`
undoes Ionic's ellipsis). The effective backend is Own API key only when `ai.backend` is `own-key` and a connection
is saved; anything else, `own-key` with no connection too, shows No AI, and the stored value is not rewritten. Until
both are read no radio is checked. `src/ui/aiQuery.ts` reads them as session queries (`AI_BACKEND_QUERY_KEY`,
`AI_CONNECTION_QUERY_KEY`) through the analysis service's `readAnalysisBackend` / `readSavedConnection`, and
`useEffectiveBackend()` combines them; whatever later saves or removes a connection or changes the backend
(the connect form, Remove API key) must set or invalidate those two queries. Choosing the checked option does nothing; Own API key with no saved connection
writes nothing, puts the group back on No AI and pushes `AI_CONNECT_PATH`; with a connection, a switch applies at
once both ways with no confirmation: `useSetAiBackend` shows it, then calls `setAnalysisBackend(backend)` in
`src/services/analysis/index.ts`, which awaits `setAiBackend` and then calls `analysisSettingsChanged()` without
awaiting it (so a switch to No AI publishes `off` and a switch back starts a run). It never touches the consent
record, the connection, the key or a stored category. A failed write puts the previous choice back and shows "Couldn't
save. Try again." (`tests/e2e/ai-settings.spec.ts`). After the daily limit and before Remove API key, the page always shows
"What is sent" (SET-07, `strings.ai.disclosure.sectionTitle`), with No AI, with no connection and with one, paused or
not, and waits for no query: `DisclosureSection` in `src/ui/components/Disclosure.tsx`, an `IonList
className="ai-analysis-list"` whose block (`.disclosure-block`: the `--ion-background-color-step-50` surface, radius
8px, 16px padding, 16px side margins) wraps in full. Its text is the `Disclosure` component from the same file
(`intro`, `listHeader`, the four items, `notSent`, `linkNote`, `when`, `cost`, `terms`), which the connect page's
consent step also renders under its heading; neither page has its own copy (`tests/e2e/disclosure.spec.ts`). These
strings describe what `toPromptInput` sends: a change to the payload changes them and raises `CONSENT_VERSION` in
the same change.

The API key is stored securely, masked and bound to its origin (SET-02). `src/platform/secretStore.ts` keeps it in one
secure-storage entry, `ai.apiKey`, holding `{ origin, key }`: `writeApiKey(origin, key)` replaces it, `readApiKey(origin)`
returns the key only when the stored origin is `origin` and the key is a non-empty string (a missing entry, a plain string,
malformed data, another origin or any plugin error is null), `hasApiKeyFor(origin)` says whether one is kept, and
`deleteApiKey()` removes it; nothing there logs or puts a key into an error. `src/services/analysis/connection.ts` has
`PROVIDER_ORIGINS` (Anthropic `https://api.anthropic.com`, OpenAI `https://api.openai.com`, no Google), `connectionOrigin`
(the provider's origin, or a compatible server's base-URL origin, or null when it does not parse) and `needsKey`. The
controller's key gate is `readKeyPresent(connection)`, wired to `hasSavedKey(connection)` in
`src/services/analysis/index.ts`, so a key saved for another origin, or a connection with no origin, reads as
`missing-key`; the gate order is unchanged. After consent, `AiConnect` shows the key field above Test key while a saved
connection needs a key (where Enter key and Check key lead): an `IonInput` "API key" with `type="password"`,
`autocomplete="off"`, `autocorrect` off and no spellcheck or reveal button, the helper "Leave empty to keep the saved key."
when `useKeySaved(connection)` (`AI_KEY_SAVED_QUERY_KEY` in `src/ui/aiQuery.ts`, a yes/no only) finds one, and Save key
(48px, like Test key), disabled while the trimmed value is empty, a save runs or a key test runs (Test key is disabled
during a save); the field is a form, so the keyboard's action key saves too. `saveAnalysisKey(key)` writes it for the
saved connection's origin and calls `analysisConnectionChanged()` without awaiting it; the page then empties the field,
clears the last Test key result and shows "API key saved", or "Couldn't save the key. Try again." with the field kept. The typed key lives only in the field's state, emptied after a
save and in `useIonViewWillLeave`; no code reads the stored key back into the UI. The AI analysis page ends, only while a
connection is saved, with Remove API key (outlined danger, `trashOutline`, 48px above it and 48px tall); after the "Remove
API key?" alert (Keep key, Remove key), `removeAnalysisKey()` runs `deleteApiKey()`, `setAiBackend('none')`,
`setConnection(null)`, then `analysisSettingsChanged()` without awaiting it; the page sets `AI_BACKEND_QUERY_KEY` and
`AI_CONNECTION_QUERY_KEY`, invalidates `AI_KEY_SAVED_QUERY_KEY` and shows "API key removed", or on any failure "Couldn't
remove the key. Try again." with nothing changed on screen. The consent record and stored categories stay. For a saved
connection with no key (a keyless compatible server, AI-03) the same button and alert use `strings.ai.removeConnection`
("Remove connection", "Remove connection?", "Connection removed", …) instead, since there is no key to delete.
`capacitor.config.ts` sets `loggingBehavior: 'none'`, so the bridge logs no plugin call in any build.
`tests/build/analysis-config.test.ts` guards that, `CapacitorHttp.enabled: false` and the backup allow-lists (exactly the
two includes in `backup_rules.xml` and in both sections of `data_extraction_rules.xml`). `tests/e2e/api-key.spec.ts` checks
that a canary key reaches only `capacitor-storage_ai.apiKey`, never other storage, the console, the page text or labels, or
the OPML export.

Connecting your own API key exists (AI-03): Anthropic, OpenAI or an OpenAI-compatible base URL (no Google, D-26),
through `ai`, `@ai-sdk/anthropic`, `@ai-sdk/openai` and `@ai-sdk/openai-compatible`, pinned exactly. Transport:
`HttpPostPort` in `src/platform/httpPort.ts` and `httpPost` in `src/platform/http.ts`, a JSON POST over
`CapacitorHttp.request` (`responseType: 'text'`, `disableRedirects: true`, 15 s connect timeout, the caller's read
timeout; parsed JSON data comes back as text) that never throws or logs and reads only a native error's `code`
(`SocketTimeoutException` is a sent timeout; `UnknownHostException`, `ConnectException` and `SSLHandshakeException` an
unsent network error; anything else a sent one); outside the app it makes no request and reports `network`, not sent.
`createLlmFetch(allowedOrigin, readTimeoutMs, post)` in `src/services/analysis/llmFetch.ts` (no Capacitor) is the
`fetch` every provider gets: it refuses another origin (scheme, host or port) or any method but POST with
`LlmTransportError` `blocked-url`, not sent, before posting; drops the SDK's `user-agent` and `content-type` and sends
`User-Agent: feed-reader`; turns any 3xx into `redirect` and a status outside 200 to 599 into `network`; and drops
`content-length`, `content-encoding` and `transfer-encoding` from the reply. Its errors carry only the kind.
`buildModel(config, post)` in `src/services/analysis/models.ts` (its `model` is never a string, so nothing routes
through AI Gateway) uses only `createAnthropic`, `createOpenAI` (the Responses model, `store: false` on every call) and
`createOpenAICompatible` (wrapped with `extractJsonMiddleware()`, temperature 0, `supportsStructuredOutputs` only in
`json_schema` mode, the default when no `jsonMode` is stored); named providers read for 60 s, compatible servers for
180 s. `DEFAULT_MODELS` (`claude-haiku-5-5`, `gpt-6-luna`) is in `connection.ts`: only these default models get
Anthropic's disabled thinking with low effort, or OpenAI's `reasoningEffort: 'none'` with temperature 0; every other
model, every compatible one included, gets 4,000 tokens of output headroom over `maxOutputTokensFor(items)` (`200 + 60 *
items`, `src/core/analysis/batching.ts`). `src/services/analysis/classifyBatch.ts` sets `AI_SDK_LOG_WARNINGS = false`;
`classifyBatch(built, articles, jsonMode)` makes one `generateText` call (`instructions: SYSTEM_PROMPT`, `prompt:
userPrompt(articles)`, `Output.object` over `wireJsonSchema(false)` validating only the `Envelope`, or in `text` mode no
output setting and the outermost `{…}` of the text; `maxRetries: 0`; no tools, timeout or streaming), reads usage and
the finish reason before the output and passes the items through `validateItems`; `cloudProvider(config, post)` wraps
it as an `AnalysisProvider`. Failures keep only codes, never provider text: 401/403 `auth`; 402, or a 429 with the
no-credit marker, `quota`; another 429 (with `retryAfterMs` from `retry-after`) and 529 `rate-limit`; any other 4xx
(400, 404, 413, 422 …) `bad-request` (all unbilled); any other 5xx `server`, billed; transport `network` / `timeout` billed as sent, `redirect`
unbilled, `blocked-url` an unbilled `bad-request`; a `length` finish `truncated`, `content-filter` `refused`, empty or
non-JSON text `invalid-output` and anything else `unknown`, all billed. Only `models.ts` and `classifyBatch.ts` import
the SDK, and `providerFactory.ts` loads `classifyBatch.ts` with `import()`, so the SDK is a lazy chunk. In the app
`createProvider` (`src/services/analysis/providerFactory.ts`, re-exported from `index.ts`) reads the key with
`readApiKey(connectionOrigin(connection))` only when the connection needs one and passes it to `providerWithKey(connection,
apiKey)`, which also takes a typed key: it gives none when a needed key is missing or a compatible base URL fails
`checkBaseUrl`, and never falls back to another provider or model; the fake is the only provider in the browser. `checkBaseUrl(input)` in `src/services/analysis/baseUrl.ts` (D-18)
trims and parses with `new URL`, accepts only http(s), gives `has-credentials` for a user name, password, query or
fragment, and allows http only for `localhost`, 127/8, 10/8, 172.16/12, 192.168/16, 169.254/16, `[::1]` and `*.local`
hosts as the parser normalizes them (`0x7f.1` is 127.0.0.1; `127.0.0.1.nip.io` and 100.64/10 are public), else
`public-http`; it returns the base URL without trailing slashes and `cleartext`. `isValidConnection` uses it, so a saved
disallowed address gives `bad-address` and no request. After consent with no saved connection, `AiConnect` shows
`ConnectForm` (`.ai-connect-form`, fields 16px apart): Provider (an `IonRadioGroup`, nothing preselected; the other
fields appear once one is chosen), for compatible the Base URL (`type="url"`, checked on blur and on submit:
`addressInvalid`, `addressExtras` or `addressHttp` under it, editing hiding the last check; the cleartext warning block
shows, in the text colour, as soon as the typed address is a local http one), the API key (masked like SET-02's; required for Anthropic and OpenAI, optional as
`keyOptionalLabel` for compatible; emptied whenever the provider changes, so a key typed for one is never saved for
another), the required Model (SET-04, below), and Turn on analysis, disabled until the required
fields are filled and valid and while a save runs; the keyboard's action key submits. `connectAnalysis(input, jsonMode)` in
`src/services/analysis/index.ts` runs `writeApiKey(origin, key)` when a key was typed, `setConnection` (the typed
model; no `jsonMode` for Anthropic and OpenAI; for compatible the checked base URL and the `jsonMode` its passing
test found, SET-03 below; `hasKey` when a key was typed; `draftConnection(input)` in `connection.ts` builds it),
`setAiBackend('own-key')`, then `analysisConnectionChanged()` without awaiting it, and throws on refused input or a
failed step. The page then sets `AI_BACKEND_QUERY_KEY` and `AI_CONNECTION_QUERY_KEY`, invalidates
`AI_KEY_SAVED_QUERY_KEY`, empties the key, shows "Analysis is on" and goes back (else to `AI_SETTINGS_PATH`), keeping
the form on screen during the transition; a failure shows "Couldn't save the connection. Try again." with the fields
kept. A saved connection keeps the key field and Test key. The typed key lives only in the form's state, emptied after a
save and in `useIonViewWillLeave`. `tests/e2e/ai-connect.spec.ts` covers the browser flow and
`tests/services/analysis/providers.test.ts` the three providers over a fake native POST.

Choosing the model per provider exists (SET-04). The connect form shows the Model field (`ion-input.ai-connect-model`)
for every provider, after the API key, in `src/ui/components/ModelField.tsx`. It is pre-filled with the provider's
`DEFAULT_MODELS` entry (`connection.ts`, re-exported from `index.ts`) for Anthropic and OpenAI, and starts empty with
the placeholder for compatible, which has no default. For Anthropic and OpenAI a 14px medium line
(`.ai-connect-recommended`) reads "Recommended low-cost model: {model}"; while the trimmed value is non-empty and not
the default, "Other models may cost more." (`.ai-connect-other-model`) and a clear Use recommended model button
(`.ai-connect-use-recommended`, locked with the rest of the form) show under it, and the button puts the default back.
`ConnectForm` keeps each provider's typed model in its own state (`models`, a record per provider) while it is mounted,
so switching provider and back shows the value left there; nothing is stored until a connection is saved. The model
is required for every provider (`errors.modelRequired` once touched or on submit, Test key and Turn on analysis
disabled). `ConnectInput` carries the trimmed `model` for every provider, and `draftConnection` uses it, giving null
when it is empty, so the key test, the saved connection and the runs use the typed model; the default typed exactly
still gets `buildModel`'s low-cost options. Editing the model or Use recommended model clears the last test result
and its pass. The model of a saved connection is not editable: remove the key and connect again.

Usage figures exist (SET-05). The `usage_ledger` table (migration `0015_usage_ledger`: `day` as the device-local
`YYYY-MM-DD`, `provider_id`, and `input_tokens`, `output_tokens`, `reserved_tokens`, `requests`, `articles`, primary key
`(day, provider_id)`) is written only by `createUsageRepo` in `src/data/repos/usage.ts`, on the write queue: `reserve({ day,
providerId, tokens, dailyCap })` adds an estimate to `reserved_tokens` and 1 to `requests` when it fits under the daily cap
(SET-06, below),
`settle({ day, providerId, reserved, articles }, settlement)` with `actual` (adds the reported input and output, removes
the booking), `release` (removes it) or `keep` (leaves it counted as an estimate), always adding `articles`, and
`addArticles` for results copied by link. `localDay(now)` gives the day; `dayUsage(day)` and `monthUsage('YYYY-MM')` sum
every provider into `{ articles, tokens, estimated, requests }` (tokens = input + output + reserved, estimated =
reserved, 0 with no rows), and `hasRows()` says whether anything was recorded. `requestEstimate(prompts,
outputHeadroom)` in `src/core/analysis/batching.ts` is `estimateTokens(SYSTEM_PROMPT + userPrompt(prompts)) +
maxOutputTokensFor(n) + outputHeadroom`. `runAnalysis` (dep `usage`, which the controller gets from
`ControllerDeps.getUsageRepo`) reserves every request on `localDay(now())` under `provider.id` before `markStarted`, and
settles it on that same day with `settlementOf(outcome)`: `actual` when the outcome has usage, else `release` for an
unbilled failure, else `keep`, with `articles` the rows stored from the reply (every group member); every
`reuseByLink` copy is counted with `addArticles`. A key test (SET-03, below) reserves and settles each of its attempts the
same way, one booking per request, with 0 articles. `analysisUsage(now)` in `src/services/analysis/index.ts` returns `{ today, month, hasRows }`; the figures
never leave the device. `useAnalysisUsage()` in `src/ui/aiQuery.ts` (`AI_USAGE_QUERY_KEY`, no retry) is refetched on every
entry to the AI analysis page and invalidated on every `subscribeAnalysis` event while it is mounted. The page shows the
Usage section after the backend picker and before Remove API key, only when a connection is saved or the ledger has
rows, and nothing until it is read or when the read failed: an `IonListHeader` "Usage", then Today and This month
(`.ai-usage-group`, a 14/500 title), each with Articles analyzed and Tokens used (`formatNumber`, the catalog's
`Intl.NumberFormat`), a 14px medium "Includes {count} estimated" under Tokens used while that group's estimate is above 0 (the value
column, `.ai-usage-value`, takes at most 55% of the row, so at large text the estimate wraps, not the label),
and the help text (`strings.ai.usage`).

The daily token cap exists (SET-06). `DEFAULT_DAILY_CAP` (200,000, D-14) and `MIN_DAILY_CAP` (20,000, which the largest
booking, about 15,000 tokens, always fits) are in `src/core/analysis/dailyCap.ts` (exported from `src/core`). The cap spans
every provider and is the Preferences key `ai.dailyCap` (`getDailyCap`/`setDailyCap`): anything unset, not ASCII digits,
below `MIN_DAILY_CAP` or above `Number.MAX_SAFE_INTEGER` reads as the default. The usage repository's `reserve({ day,
providerId, tokens, dailyCap })` is one transaction on the write queue: it sums the day's input + output + reserved over
every provider and, when that plus `tokens` is above `dailyCap`, writes nothing and returns false; otherwise it books as
before and returns true (reaching the cap exactly is allowed, and two concurrent reservations never both take the last
room). There is no other booking writer. `RunDeps.dailyCap` is read before every booking, so a lowered cap applies to the
next batch; a refused reservation makes `runAnalysis` return `{ kind: 'cap', needed, streaks }` (`needed` = the refused
estimate) before `markStarted` and the provider call, so no attempt counts and nothing is sent; `reuseStored` still runs
before it, and no share of the cap is held back (D-29). The controller's cap gate is `readRoomUnderCap(needed)`, wired in
`src/services/analysis/index.ts` to `dayUsage(localDay(now)).tokens + needed <= getDailyCap()` (`ControllerDeps.readDailyCap`
feeds the run); `needed` is the booking the last run refused, kept in memory with its day, else 1 (any room left). A `cap`
result is not stored in `ai.pause` (its streaks are, with reason null), sets `overCap`, so the status is `cap` while
pending > 0, and arms a timer at the next local midnight; a raised cap or a new day therefore resumes analysis with
nothing to clear, and no provider pause or hold is cleared by a cap change. `setDailyTokenCap(value)` in the service
awaits `setDailyCap` and calls `analysisSettingsChanged()` without awaiting it, so a raised cap sends at once;
`readDailyTokenCap()` reads it into `useDailyCap()` (`AI_DAILY_CAP_QUERY_KEY` in `src/ui/aiQuery.ts`, a session value
set after a save). A key test reserves each attempt with the stored cap and returns `{ ok: false, kind: 'cap' }` without
that request when refused, which `AiConnect` shows as `ai.test.errors.cap`. The AI analysis page has a Daily token limit section
(`.ai-limit`, 24px under Usage, before Remove API key), only with a saved connection and once the cap is read: an
`IonInput` (`fill="outline"`, stacked label "Daily token limit", `inputmode="numeric"`, pre-filled with the cap as plain
digits, the helper "Analysis pauses for the day when this limit is reached.") and a filled 48px Save limit in a form (the
keyboard's action key saves), disabled while the value equals the stored cap, is invalid or a save runs. `parseDailyLimit`
in `src/ui/dailyLimit.ts` trims and accepts ASCII digits from `MIN_DAILY_CAP` to the safe integer; anything else shows "Enter
a whole number of at least 20,000.". A save shows "Limit saved", or "Couldn't save the limit. Try again." with the stored
cap kept. Under Today in Usage, once the cap is read, a determinate `IonProgressBar` (`min(1, tokens / cap)`) and "{used}
of {limit} tokens today" (`.ai-usage-limit`). Change limit pushes `AI_LIMIT_PATH` (`/settings/ai?focus=limit`, in
`src/ui/tabBar.ts`); the page, shown with that marker, scrolls the section into view and focuses its input. The
first-setup `ConnectForm` shows "Daily limit: {limit} tokens. You can change it in AI analysis." (14px medium,
`.ai-connect-limit-note`) above Turn on analysis once a provider is chosen. The cap bounds the estimates checked before a
request, not the reported spend, so a batch reporting more than its estimate can end the day above it; the next booking is
then refused (`tests/e2e/ai-usage.spec.ts`).

One tap tests the API key and model (SET-03). `src/services/analysis/testConnection.ts` (no Capacitor) has
`SAMPLE_ARTICLES`, two fixed, hand-written English articles with `https://example.com/…` links (titles with "cup" and
"election", so the fake gives sport and politics), each sent with a fresh random ref per request, and
`testConnection(kind, deps)` (`providerFor(jsonMode)`, the usage repository, `dailyCap`, `newRef`, `now`). Each attempt
is one request: it reserves `requestEstimate(samples, provider.outputHeadroom)` on `localDay(now)` under the cap (refused:
`cap`, nothing sent) and settles with `settlementOf(outcome)` and 0 articles. It passes only when the reply is `ok` and
its `results` hold both sample refs; a missing ref, `invalid-output` and `truncated` are `unusable`, other kinds pass
through. Anthropic and OpenAI get exactly one attempt. A compatible server walks the ladder `json_schema` →
`json_object` → `text` (`JSON_MODE_LADDER`), moving on only after `bad-request`, `invalid-output` or a missing ref; any
other failure, `cap` or a pass stops it, the last attempt's result is returned and a pass gives the mode that worked.
`testAnalysisDraft(input)` in `index.ts` tests the form's typed values (`draftConnection`, the typed key through
`providerWithKey`) with no write to Preferences or secure storage and no controller call; it returns a failure with no
request or booking without consent, offline (`isOnline()` false: `offline`) and for input the form should have refused or
no provider (`null`). `testAnalysisKey()` runs the same test on the saved connection with the same consent and offline
gates; after a pass it reads the connection again and, when it was removed or replaced meanwhile (`sameConnection` in
`connection.ts`: kind, base URL, model and `hasKey`), writes nothing and skips `testPassed()`; otherwise, when the mode
that worked differs from the stored `jsonMode`, it saves it with `setConnection` before `testPassed()`, and `AiConnect` invalidates `AI_CONNECTION_QUERY_KEY` after every pass. The connect page is split into
`src/ui/components/ConnectForm.tsx` (with `ProviderRadios.tsx` and `BaseUrlField.tsx`), `SavedKeyField.tsx` (SET-02's key
field) and `KeyTestResult.tsx`, the one result line and `testError` mapping both flows use (`errors.unknown` for
`unknown`, a null kind and a thrown error; every other kind its own message; never provider text, an address or a
key). After the limit note `ConnectForm` shows the help line "Testing sends two sample articles and uses a few tokens."
(`.ai-connect-test-help`), Test key (outline, 48px, in `.ai-connect-test` with its result line) and then Turn on
analysis, the only filled button; Test key is disabled exactly when Turn on analysis is. Turn on analysis saves only
values that passed a test: if they have not, it runs the same test first, shows its result and saves only on a pass,
with the mode found. Editing the provider, base URL, key or model clears the result and forgets the pass. Leaving the
page (`useIonViewWillLeave`) while a test runs makes its end a no-op: no result shown, and a save-initiated test saves
nothing. While either test runs, an indeterminate `IonProgressBar` sits in the connect page's `IonHeader` under the
toolbar, every input, radio and button on the page is disabled, the result line reads "Testing the key and model…"
(`role="status"`) and, for a compatible server only, "A local model can take a few minutes." (`.ai-connect-slow`) under it.

Articles older than 72 hours are not analyzed (user addition to SET-05; it replaces D-13's "every stored article").
`MAX_ANALYSIS_AGE_MS` (72 h) in `src/data/repos/analysis.ts`: an article whose `COALESCE(published_at, fetched_at)` is more
than that before now is too old; exactly 72 h, or a future date, is not. `pending`, `countPending`, `nextDueAt` and
`pendingTwins` add `sortKey >= now - MAX_ANALYSIS_AGE_MS` on the same sort-key expression (the queue is a range read of
`idx_articles_sort_key`), so a too-old article is never sent, marked, counted as pending (the status is not `cap`,
`offline` or `retry-later` for it) nor arms a timer. `reuseByLink`, `countFailed`, `sweepStuck`, `saveResults`, `fail`,
`refund` and `clearWaits` have no age condition: a too-old article can still get a result copied by link (counted in
Articles analyzed), a failed one stays failed, a reply in flight is saved, and no `analysis_state` row is deleted or
rewritten. The reader shows no category line for it (above). E2E specs that analyze the January 2026 fixtures pin the page
clock near them (`page.clock.install({ time: FIXTURE_CLOCK })`); the fixture dates are never changed.

Articles in any language are analyzed as written (AI-02). Nothing is translated or detected on the device, and
the feed language is never sent; the provider returns each article's `lang`, stored as `detected_lang`.
`fixtures/feeds/rss2-multiscript.xml` (Arabic with an emoji, a 300+ code-point Chinese title, Hindi, Spanish with a
decomposed accent, mixed Latin and Arabic) is in the corpus, and the `runAnalysis: any language (AI-02)` test runs it
with `rss2-shift-jis.xml` and `rss2-windows-1251.xml` through `runAnalysis`: each title arrives as
`truncate(visibleText(title), 300)`, every request is one `planBatches` batch, and each row stores the answered
category and language. Per-language quality is measurable in `evals/` (Node only, outside `src/`): `dataset.ts` loads
and validates `evals/data/*.jsonl` with Zod and hashes the files; `scoring.ts` (pure) gives accuracy per language,
script and set with counts, parallel consistency, unverified items against their proposal apart, open items,
invariants, stability, injection hits against the proposed pass mark, cost and latency, and `baselineSummary`;
`harness.ts` `runEval` sends items through `toPromptInput`, fresh random refs, `planBatches`, `requestEstimate` and
`provider.analyze` (3 mixed runs, 1 grouped by source country, attack cases in batches of 8, 3 clean and 3 attacked)
with a token stop; `nodeHttpPost.ts` is an `HttpPostPort` over Node fetch with `recordingPost`, which never records
headers; `liveConfig.ts` reads only `EVAL_` variables; `categorization.eval.ts` is the live run, skipped unless
`EVAL_LIVE=1`. The hand-written fixtures are `slice0`, `parallel` (15 scenarios in Italian, English, Spanish, Arabic,
Chinese and Hindi), `boundary`, `open` (Q1 to Q17) and `hard`, all `unverified`; `tests/evals/` covers them. The live
run and labeling are in `docs/runbooks/ai-evaluation.md`.

Browsing by category exists (LIST-06). `ArticleView` gains `{ kind: 'category'; category: CategoryKey }`;
`viewPredicate(db, view)` gives it an `EXISTS` on `view_classification` (an alias of `article_classification`)
matching the article id and the bound key, a primary-key lookup per row with no join, index or migration, so
`listWhere` (`listVisible`, `neighbor`), `countUnread` and `markAllRead` treat it like All (the `visible` predicate,
Unread only and `since`) and the list keeps `idx_articles_sort_key` order without a temporary sort. The repository's
`categoryCounts()` (`countByCategory` in the article service) is one `GROUP BY category_key` query over the visible
articles joined to `article_classification`, returning per key `{ total, unread }` (aliases `count_category_key`,
`category_total`, `category_unread`); uncategorized articles and empty categories are absent. `viewKey` keys a
category list `['readingList', 'category', key, order]` (plus `since` with Unread only on), with
`refetchOnWindowFocus: false`; `listPath` of a category is `/list`, so its reader is `/list/article/:id`; `isSameView`
matches two category views only with the same key. The chip row is `CategoryChips`
(`src/ui/components/CategoryChips.tsx`), a second 56px `IonToolbar` in `ReadingListPage`'s header between the title
toolbar and the analysis status slot, rendered only when the page gets `categories` (only `Home`, the List tab), a
feed exists and `useAnalysisStatus().condition` is not `off`, `consent` or `missing-key` (D-22, D-32). It holds a
`fieldset` (a group named "Categories", `strings.categoryRow.label`) scrolling sideways on one line: All, then one
native `button type="button" aria-pressed data-chip` per `CATEGORY_KEYS` entry around a non-interactive 32px
`IonChip`. The selection is `Home`'s state (All on every start, kept across tab switches and the reader); a tap on
another chip runs the page's `selectCategory`, which scrolls the list to the top and sets a fresh `since`; the selected
chip is scrolled into view (instantly under reduced motion); when the row goes (AI turned off, key removed, consent
needed, no feeds) the selection returns to All (A-10). The ⋮ menu (now `ListMenu.tsx`) and Mark all as read with its
Undo apply to the selected category. `useCategoryCounts` (`CATEGORY_COUNTS_QUERY_KEY`, outside `READING_LIST_QUERY_KEY`)
reads All's `countUnread` and `categoryCounts`; `chipState` in `src/ui/categoryChipState.ts` gives each chip its
`aria-hidden` count (none at 0, `999+` above 999) and its accessible name from `strings.categoryRow` (exact number), and
dims (`--ion-color-medium` text) a category with no articles, or with all read while Unread only is on; All is never
dimmed, and unknown counts show the name alone. `refreshCategoryCounts` re-reads them after the reader's `openArticle`,
a row swipe read/unread, Mark all as read, Undo, a `done` refresh (`useRefreshAll`) and each analysis `saved` event
(`AppShell`), and `CategoryChips` refetches them in `useIonViewWillEnter`; none of these touches a list. On each `saved`
event `reloadEmptyCategoryLists` invalidates only category lists whose first page is empty, so a non-empty list never
moves (A-4). `pickListEmptyState` takes `category: { total, pending }` for a category view: with no rows, All caught up
when Unread only is on and the category has articles, else `categoryPending` ("No {category} articles yet",
`hourglassOutline`) while analysis has pending articles, else `categoryEmpty` ("No {category} articles",
`pricetagOutline`), both with an outline Show all articles that selects All; `ListEmptyState`
(`src/ui/components/ListEmptyState.tsx`) renders every kind. The reader on `/list/article/:id` (route view All)
uses a stored category context too, so Next and Previous walk the category it was opened from; a reload or deep
link falls back to All (`tests/e2e/category.spec.ts`).

Without an AI backend the app is a plain reader (DIST-05): every article is listed, unanalyzed ones included, with no
chip row and no status slot, and nothing is sent to a provider (the controller stops at its backend gate). Removing
the key returns to this and keeps the stored category tags. The one pointer to AI setup is `AiSetupCard`
(`src/ui/components/AiSetupCard.tsx`, D-22): an `IonCard` inside `ReadingListPage`'s `IonContent`, above the first row
or the list's empty state, scrolling away with the list. It shows only on the List tab's All view, when
`useEffectiveBackend().backend` is `none`, the dismissal (`useSetupDismissed`, `AI_SETUP_DISMISSED_QUERY_KEY`, Preferences
key `ai.setupDismissed`, true only for the stored `'true'`) is false and a feed exists; never while one of these loads,
and never over the first-run state. Set up AI pushes `AI_CONNECT_PATH`; Don't show again sets the query data, then
stores the dismissal (`dismissSetupCard`; a failed write hides it for the session only). `connectAnalysis` stores the
dismissal too, after the connection and backend (a failed write there is ignored), and `ConnectForm` sets the query
data, so a key that was ever connected hides the card for good. The card reports its height with its margins;
`ReadingList` takes it as `scrollMargin` (0 on Saved and feed pages): the virtualizer gets it, row transforms subtract
it, and the insert anchor subtracts it from `scrollTop`, so with the card still on screen new rows just appear under it
(`tests/e2e/ai-setup.spec.ts`).

Native-feel basics are in place (DIST-02): system back gesture, themed status
bar, splash screen, edge-to-edge layout, the app theme and a placeholder icon.

## Stack

Capacitor 8 (Android), Ionic React 9, React 19, Vite 8, TypeScript ~6.0,
`@capacitor-community/sqlite` with Drizzle ORM (`sqlite-proxy`), `feedsmith`,
`@mozilla/readability` + `dompurify`, Vercel AI SDK 7 + Zod 4, TanStack Query,
Zustand, TanStack Virtual, Vitest, Playwright, Biome. Node 22 or newer.

## Commands

Prerequisites: Node 22+. JDK 21 is required for Android builds; older or newer
JDKs fail with Capacitor 8's Gradle 8.14.3. Point Gradle at it with `JAVA_HOME` or
with `org.gradle.java.home=<path to JDK 21>` in `~/.gradle/gradle.properties`. The
Android SDK (platform 36, build-tools 36), found through `ANDROID_HOME` or
`android/local.properties`. Run `npx playwright install chromium` once for
`npm run e2e`.

Run everything from the repo root.

| What                    | Command                                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------------------------- |
| Set up a fresh checkout | `npm ci`                                                                                                 |
| Dev server (browser)    | `npm run dev -- --port <port> --strictPort`                                                              |
| Unit tests              | `npm test`                                                                                               |
| Type-check              | `npm run typecheck`                                                                                      |
| Lint changed files      | `npm run lint -- <files>` (Biome, never `--write`)                                                       |
| Web build               | `npm run build`                                                                                          |
| Core bundle check       | `npm run check:core` (bundles `src/core` for the Background Runner)                                      |
| E2E (web layer)         | `E2E_PORT=<port> npm run e2e` (port optional, default 5173)                                              |
| Android debug build     | `npm run build && npx cap sync android && (cd android && ./gradlew assembleDebug)`                       |
| Android release bundle  | `npm run build && npx cap sync android && (cd android && ./gradlew bundleRelease) && npm run check:16kb` |
| 16 KB check             | `npm run check:16kb -- <aab-or-apk>`                                                                     |
| New migration           | `npm run db:generate` (after changing `src/data/schema.ts`)                                              |
| Live AI evaluation      | `npm run eval:live` (developer only, with your own keys; never run by factory agents or unattended jobs) |

A change is done when `npm test`, `npm run typecheck`, `npm run build`,
`npm run check:core` and the lint of the changed files pass. Run the Android
debug build too when the change touches `android/`, `capacitor.config.ts` or
native plugins.

Release signing: the release build is signed with the Play App Signing upload
key. Set `FEED_READER_UPLOAD_STORE_FILE`, `FEED_READER_UPLOAD_STORE_PASSWORD`,
`FEED_READER_UPLOAD_KEY_ALIAS` and `FEED_READER_UPLOAD_KEY_PASSWORD` in
`~/.gradle/gradle.properties`; without them `bundleRelease` fails. The AAB lands at
`android/app/build/outputs/bundle/release/app-release.aab`. Raise `versionCode` in
`android/app/build.gradle` by hand before each Play upload.

## Browser dev mode

Reviewers and the builder look at the app in a desktop Chromium at phone size,
not on a device, so `npm run dev` must give a working app in a plain browser:

- `src/platform/` has web stand-ins for the native adapters: `jeep-sqlite` for
  the database and fixtures for HTTP now; the share adapter
  (`src/platform/share.ts`, except `shareFile`, below) and the haptics adapter
  (`src/platform/haptics.ts`) are no-ops in the browser. Secure storage's web build keeps its entries in
  `localStorage` under the prefix `capacitor-storage_` (dev only), and a no-op for the background runner comes with
  that feature.
- Real feed URLs fail in a browser because of CORS. The web HTTP adapter serves
  the fixture corpus in `fixtures/feeds/` for `https://fixtures.local/<file>`
  URLs (through the dev server only, so fixtures never reach `dist/`), so flows
  like "add a feed" can be exercised with those. A missing fixture is a 404, a
  fixture route a Playwright test answers with another error status keeps that
  status, and `https://fixtures.local/favicon.ico` serves the favicon fixture.
  Every other URL fails as a network error.
- `rss2-summary-only.xml` links its items to the `article-*.html` fixtures for full-text extraction:
  `article-full.html` (an article page with navigation and a footer), `article-windows-1251.html`
  (windows-1251, declared only by its meta charset), `article-consent-wall.html` (a cookie wall, which
  must count as failed) and `article-missing.html`, which does not exist (a 404).
- The `site-*.html` fixtures exercise feed autodiscovery: one feed, two feeds (the
  picker), many feeds (picker overflow) and no feed. No common feed path (`/feed`,
  `/rss.xml`, …) exists as a fixture, so every common-path probe on
  `fixtures.local` is a 404.
- The OPML file picker (`src/platform/filePicker.ts`) works in the browser through the
  plugin's web implementation, a hidden `<input type="file">`, which Playwright drives
  with its `filechooser` event. The OPML fixtures are `fixtures/feeds/*.opml`, outside
  the `.xml` feed corpus.
- Export OPML downloads the file in the browser: `writeCacheFile` returns a
  `data:text/x-opml` URI and `shareFile` clicks an anchor with `download` set to the file
  name, which Playwright sees as a `download` event. On a device they write to the cache
  and open the share sheet.
- The browser database is `jeep-sqlite`, persisted in IndexedDB, so it survives a
  reload; a fresh browser profile starts empty. `sql.js` is pinned to 1.11.0 in
  `package.json` `overrides`, because jeep-sqlite 2.8 only works with that wasm.
- Settings stored through the Preferences adapter (`src/platform/preferences.ts`)
  persist in `localStorage` in the browser, so they also survive a reload.
- The AI backend in dev mode is a deterministic fake. Never put a real API key
  into the app or the repo. Analysis runs in the browser when `localStorage` holds
  `CapacitorStorage.ai.backend` = `own-key`, `CapacitorStorage.ai.connection` = a connection as JSON (for example
  `{"kind":"compatible","baseURL":"http://localhost:1234/v1","model":"local-model","hasKey":false}`) and
  `capacitor-storage_ai.consent` = `1` (this phone's consent record, in secure storage). `CapacitorStorage.ai.dailyCap`
  sets the daily token cap (digits, at least 20,000; 200,000 when unset). The backend has a UI (the
  AI analysis page, `/settings/ai`), the connection has one (the connect form on `/settings/ai/connect`; tests may
  still seed it), and the consent record is set through the connect page's Agree and continue. A connection that needs a key (a cloud provider, or `hasKey: true`)
  also needs `capacitor-storage_ai.apiKey` = `{"origin":"<the connection's origin>","key":"<any made-up text>"}`
  (for example `{"origin":"https://api.anthropic.com","key":"sk-fake"}`), which the connect form and the connect page's API key
  field write; a key for another origin reads as missing. The fake never reads the key. The fake (`src/services/analysis/fakeProvider.ts`) never touches
  the network: it appends each batch it receives to `localStorage` key `fake.ai.calls` (a JSON array of batches) and categorizes by title words (cup,
  match, football: sport; council, election, government, parliament: politics; chip, software, phone, app: tech;
  else other). `localStorage` key `fake.ai.mode` makes it answer like a failing provider, with the billed flag that
  provider would report: `ok` (default), `auth`, `quota`, `rate-limit` (retry-after 2 minutes), `bad-request`,
  `redirect`, `network` and `server` (none billed), `timeout` (billed, no usage reported, so its booking stays an
  estimate) and `refused` (billed, with usage), `unusable` (a reply with no
  items), `slow` (answers after 1.5 s) and `expensive` (a large token count). An analysis run starts on load, on a
  `visibilitychange` to visible, on the window's `online` and `offline` events, after a refresh and after an added
  feed. The fake ignores `jsonMode`, so a compatible key test passes at `json_schema` unless `fake.ai.mode` makes it
  fail; mode `unusable` walks all three ladder steps (three recorded batches). Offline, secure storage's web code cannot load on first use, so a run started offline in a fresh page reads
  no consent record and shows the consent banner; on a device it reads normally.
- `CapacitorStorage.ai.setupDismissed` = `true` hides the List tab's AI setup card for good. `playwright.config.ts`
  sets `use.storageState` to an inline state that stores it for `http://localhost:<port>`, so no other spec sees the
  card; `tests/e2e/ai-setup.spec.ts` clears it with an empty storage state (`{ cookies: [], origins: [] }`).

View pages at 412×915 (a common Android phone size), in light and dark mode:
`agent-browser --session <name> set viewport 412 915` and
`agent-browser --session <name> set media dark` (or `light`).

## Rules

- `src/core/` is pure TypeScript: no DOM, no `window`, no `@capacitor/*`. Only
  `src/platform/` imports Capacitor plugins, and only `src/platform/filePicker.ts` imports
  `@capawesome/capacitor-file-picker`.
- Only `src/platform/files.ts` imports `@capacitor/filesystem`. The FileProvider
  (`android/app/src/main/res/xml/file_paths.xml`) grants only the cache's `exports/`
  directory, so files to share are written only there (`writeCacheFile`). Exported files
  carry no username or password from any URL (`withoutUserinfo`).
- Native HTTP goes through the `CapacitorHttp` direct API in `src/platform/http.ts`.
  Global fetch patching stays off. It follows redirects only to http/https targets
  and refuses an https→http downgrade with a network error. Native requests store and send no
  cookies: `MainActivity` replaces the cookie handler that Capacitor's always-loaded
  `CapacitorCookies` plugin installs with a `CookiePolicy.ACCEPT_NONE` one, and clears the
  WebView cookie store on start.
- Feed bodies are decoded from bytes through `src/core/feed/decode.ts`, never read
  as response text. Every parser fix adds a fixture to `fixtures/feeds/`: `.xml` for
  feeds that must parse, other extensions for negative cases.
- Re-fetches only insert new articles. A known article's row (same feed and identity
  key) is never updated, replaced or deleted by ingest, so its analysis results and
  overrides survive: no `INSERT OR REPLACE`, `onConflictDoUpdate` or delete-and-reinsert
  on `articles`. Only the feed repository's `removeFeed` and `pruneRemovedFeeds` delete
  articles, never ingest. The feed's own row is written by a refresh only in its health
  columns, through `recordFetchResult`, and in a NULL `favicon` / `site_url`, through
  `fillMissingMetadata`, which never overwrites a stored value; by an OPML import only as new
  rows, through `insertFeeds`; and by Feed settings only in `custom_title`
  (`setCustomTitle`), `url` / `url_key` / `language` (`updateFeedUrl`), `full_article` (`setFullArticle`),
  `source_country` / `source_country_chosen` (`setSourceCountry`) and `removed_at` (`removeFeed`).
  `language` is also written by the add (`insertWithArticles`) and filled while NULL by a refresh
  (`fillLanguage`); an import saves none. `source_country` is the app's suggestion, saved by the add and
  import and recomputed by `setSuggestedCountry`, only while `source_country_chosen` is false: once the
  user chooses a country, including no country, no suggestion path ever overrides it;
  article rows stay insert-only. The identity key format (`articleIdentityKey`) must not change without
  a migration that rewrites the stored keys.
- A feed with `removed_at` set is gone for the user: every list of the All and feed views
  (and any future one, such as retention, BG-05) must exclude its articles, through the
  article repository's `visible` predicate; only Saved and the reader show them. Feed
  finders return followed feeds only.
- Read-state writers (the reader, mark-all and its Undo, row swipes, and reader
  paging, which marks each article it opens read through `openArticle` / `setRead`)
  go through the repository's `setRead` for one article, or its bulk writers
  `markAllRead` and `markUnreadMany` for many, and update the list with
  `patchArticleInLists` or `patchArticlesInLists`. They never invalidate or
  refetch the reading list to show a read change.
- Saved-state writers (the reader's Save, row swipes) go through the repository's
  `setStarred` (the service's `setArticleSaved`) and update the lists with
  `patchArticleInLists`, like read state. They never invalidate or refetch a list to
  show a saved change, so an unsaved row stays on Saved until that list loads again.
- Article lists are virtualized with TanStack Virtual (bound to `IonContent`'s
  `getScrollElement()`) and paged from SQLite with keyset queries (`LIMIT` plus a
  `WHERE` on the sort key and id, never `OFFSET`) that an index answers without a
  temporary sort. Never load all articles into memory or render them all.
- Reader Next/Prev and any future list build their WHERE with `listWhere` in
  `src/data/repos/articles.ts`, the predicate builder `listVisible` uses, so paging
  never walks rows the list does not show.
- The reading list hides only positively filtered articles (a `force_hide`
  override, or a `matched = 1` verdict for an enabled, non-deleted criterion
  without a `force_show` override). Pending and failed articles stay visible.
- Without an AI backend there is one dismissible setup card (`AiSetupCard`) and no other prompt, toast, badge or
  notification about AI, and no plain-reader feature is withheld.
- Give every selected column a unique name (alias with `.as()`): the SQLite plugin
  returns rows keyed by column name, so duplicates such as two `title` columns
  collapse on a device and in the browser, though not in the better-sqlite3 tests.
- drizzle-kit writes broken SQL for expression indexes: for one, generate the
  migration with `npx drizzle-kit generate --custom` and write the `CREATE INDEX`
  by hand, keeping the snapshot in step with the schema (see `0002_*`).
- Only the WebView writes to SQLite. Schema changes are Drizzle migrations
  generated with `drizzle-kit generate`, forward-only; never edit a merged migration.
- Article pages are fetched only from `src/services/reader/`, when the reader opens an article or Try
  again is tapped, or when a refresh prefetches the new articles of a feed set to Always fetch full
  article: a plain GET of the article link with only the Accept header (`ACCEPT_HTML`), never a
  User-Agent override, Referer, cookies, paywall-markup stripping, AMP, archive or cache mirrors.
  `article_content` is written only by ingest (insert) and the article repository's `saveExtraction`.
- Article images are fetched only through `src/services/images/`, when the user taps the reader's "Load
  images" bar or an image placeholder, when the reader opens an article with Load images automatically
  on, or for the list thumbnails of rendered rows while Load images automatically is on (never with it
  off): a plain GET with only the Accept header (`ACCEPT_IMAGE`), never a Referer, cookies or anything that
  identifies the article. Tracking pixels are never fetched. Only `data:image/` URIs from sniffed raster
  bytes are rendered on an `img`. `image_cache` is written only by `createImageCacheRepo`.
- Feed and page HTML is untrusted. Every render goes through `sanitizeArticleHtml`
  (DOMPurify on a detached `DOMParser` document) into `ReaderNode`s, which
  `ArticleBody` renders as React elements; never `innerHTML` or
  `dangerouslySetInnerHTML`. Relative URLs are resolved in code with `new URL`,
  never through a `<base>` in the live document (CSP `base-uri 'none'` stays). A
  link tap never navigates the WebView: it opens the link sheet. Titles and list
  text are rendered as text, never through `innerHTML`.
- The production `index.html` carries a strict Content-Security-Policy meta tag,
  injected at build time by the `content-security-policy` plugin in
  `vite.config.ts`; the dev server has none. Any change to the policy (for example
  remote images or `'wasm-unsafe-eval'` in later phases) is deliberate, updates
  `tests/build/csp.test.ts` and is checked on a device. Never make feed or page
  content work by loosening `script-src`.
- API keys live only in secure storage (Keystore). They are never logged,
  exported, or included in Android backups. Only `src/platform/secretStore.ts` imports
  `@aparajita/capacitor-secure-storage`; this phone's AI consent record lives there too, never in Preferences.
  A key is bound to the origin it was saved for (`{ origin, key }`, read only through `readApiKey(origin)` with
  `connectionOrigin`), so it is never sent to another host. The UI only asks whether a key exists and never
  shows, reads back or passes on the key. `capacitor.config.ts` keeps `loggingBehavior: 'none'`.
- LLM calls go only through `createLlmFetch` over `httpPost`, pinned to the connection's origin, with redirects
  disabled; never the global `fetch`, `HttpPort.get` or another origin. Only `src/services/analysis/models.ts` and
  `classifyBatch.ts` import `ai` or `@ai-sdk/*`, only `providerFactory.ts` loads `classifyBatch.ts`, with `import()`, and nothing
  imports `gateway`, a Google provider or calls `registerTelemetry` (`tests/build/analysis-config.test.ts`). A
  compatible base URL must pass `checkBaseUrl` (D-18) before it is saved and before every run, because
  `network_security_config.xml` allows cleartext app-wide. Targeting API 37 or higher will need Android's
  local-network permission for LAN servers.
- Only `toPromptInput` in `src/core/analysis/payload.ts` builds what is sent for an article (ref, title,
  link without userinfo, the feed's country; D-10, D-11): the title goes through `visibleText`
  and the link through `promptLink`. Every batch is planned by `planBatches`, and every reply
  passes `validateItems` in `runAnalysis`, whatever the provider did, and `judge` before
  anything is stored. A stored result is never
  sent again; results are copied only by `reuseByLink`. `article_classification` and `analysis_state`
  are written only by the analysis repository.
- `usage_ledger` is written only by the usage repository (`src/data/repos/usage.ts`). Every request to a provider,
  the key test's too, reserves its `requestEstimate` through `reserve` before it is sent, which refuses a booking over
  the daily cap (`ai.dailyCap`); nothing is sent when it refuses. Every reserved request is settled on its booking day
  once it ends.
- Android backup is an allow-list in `android/app/src/main/res/xml/backup_rules.xml`
  and `data_extraction_rules.xml`. It covers the SQLite databases and
  `CapacitorStorage.xml` only. Never add secure storage, the SQLite passphrase
  prefs or the background-runner KV to it.
- Every UI string comes from the English string catalog:
  - The catalog lives in `src/ui/strings/en.ts`. UI code imports `strings`,
    `format` and `plural` from `src/ui/strings`, never `en.ts` itself.
  - Placeholders are written `{name}` and filled with `format`; never build text
    by joining strings. Counts use `plural`.
  - `src/core` and services return error codes or kinds, never user-facing
    English text. The UI maps them to catalog strings.
  - When an Ionic component has built-in English text (for example `IonSelect`
    `cancelText`/`okText`, `IonBackButton` `text`, `IonSearchbar` `placeholder`),
    pass a catalog string explicitly.
  - Biome's `noJsxLiterals` (text inside JSX) and the guard test
    `tests/ui/strings-guard.test.ts` (literal text props) enforce this.
  - Dates use `Intl`.
- Use Ionic components in Material ("md") mode and theme through Ionic CSS
  variables; no hard-coded colours.
- Dependencies: only packages from `STACK.md`, within its version ranges.
  `react-router-dom` stays on `~6.30` (Ionic 9 breaks on 7+).
- No analytics, trackers or network calls other than feeds, article pages,
  article images (as above) and the AI provider the user chose.
- Evaluation fixtures in `evals/data/*.jsonl` are hand-written: invented outlets and people (no real private
  persons, no copied publisher text), links only on hosts ending in `.example`, `labels` `{ A: null, B: null }` and
  `status: "unverified"` until native readers label them (no model labels anything), `proposal` the key the current
  `SYSTEM_PROMPT` rules give, `acceptable` every key an open reading allows, and about 25% of each language and set
  `holdout`. Real feed samples go only in the git-ignored `evals/data/local/`; run output stays in the git-ignored
  `evals/.runs/`.
- New logic in `core` and `data` gets Vitest tests. Repositories are tested
  against `better-sqlite3` with the same Drizzle schema.

## Theme and system UI

- The brand colour `#C2410C` is defined twice: as the Ionic primary in
  `src/ui/theme/theme.css` (with its dark-mode tone) and as `@color/brand` in
  `android/app/src/main/res/values/colors.xml` (icon background and the circle
  behind the splash mark). Keep the two in sync.
- The splash background is `@color/splash_background`, the page background
  (`values/` light, `values-night/` dark), not the brand colour: Android fills the
  window with it alone when it brings the app back after a dark-mode switch.
- On Android 12+ the Material You accent replaces the Ionic primary at startup
  (`src/ui/theme/dynamicColor.ts`, backed by the app-local `DynamicColorPlugin`).
  Elsewhere the brand primary stays, and it also stays when the read fails, takes
  longer than a second or returns a malformed colour, so the splash never sticks.
- The app draws edge-to-edge. Pages rely on Ionic's `--ion-safe-area-*`
  variables: the first toolbar in `IonHeader` clears the status bar, and
  `theme.css` pads the end of `IonContent` on pages without a footer or tab bar.
  Never hard-code status or navigation bar heights.
- Back handling: `src/platform/backButton.ts` registers the Capacitor
  `backButton` listener, and `src/ui/AppShell.tsx` sends the app to the
  background on a tab root (`ionBackButton`, priority 1, tab paths in
  `src/ui/tabBar.ts`) and on any other page with nothing to pop (priority -1).
  Open overlays close first, and pages pushed inside a tab pop first, through
  Ionic's own handlers. A new tab adds its root path to `TAB_PATHS`. Full-screen
  routes (`isFullScreenRoute` in `src/ui/tabBar.ts`, such as the reader) hide the
  tab bar.
- The splash stays up until `AppShell` has rendered and calls `hideSplash()`
  from `src/platform/splash.ts`.
- `MainActivity` follows night mode on every configuration change and resume:
  it brings the activity theme up to date and hands the change to the WebView,
  whose `prefers-color-scheme` comes from that theme. It also resets the bar icon
  style from the system night mode then, so the app re-applies its own.
- The app theme (Light, Dark or System, READ-04) drives the `ion-palette-dark`
  class on `<html>` and the bar icon style through `setSystemBarsDark` in
  `src/platform/systemBars.ts`, the only `SystemBars` caller. `AppShell`
  re-applies the theme on every resume (`onResume`), and `applyTheme` on every
  system scheme change, because `MainActivity` resets the bars from the system
  night mode then. Dark overrides use `:root.ion-palette-dark`, never a
  `prefers-color-scheme` media query.
- The launcher icon is a placeholder: one vector file,
  `android/app/src/main/res/drawable/ic_launcher_foreground.xml`, also used by
  the splash.

## What only a human can check

Background refresh, secure storage, on-device AI (Gemini Nano), the share
sheet, haptics, the system back gesture, splash screen and status bar, release signing
and Play Console uploads need a real device or account. The live AI evaluation (`npm run eval:live`, the
developer's own keys) and the native-reader labeling of `evals/data/` are human steps too
(`docs/runbooks/ai-evaluation.md`). When an acceptance
criterion depends on one of them, the builder verifies what it can in the
browser and in tests, and lists the device check under "Needs device check" in
`build.md`. The release keystore is never in the repo: the release build reads
its path and passwords from `~/.gradle/gradle.properties`.
