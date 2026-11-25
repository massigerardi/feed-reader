// English source catalog. Every UI string lives here, grouped by screen or feature.
// Placeholders are written {name}; counts use a PluralForms object with plural().
export const en = {
  app: {
    name: 'feed-reader',
  },
  common: {
    back: 'Back',
    view: 'View',
    undo: 'Undo',
  },
  tabs: {
    list: 'List',
    saved: 'Saved',
    feeds: 'Feeds',
  },
  feeds: {
    title: 'Feeds',
    addButton: 'Add feed',
    row: {
      unread: {
        one: '1 unread',
        other: '{count} unread',
      },
      updated: 'Updated {time}',
      neverUpdated: 'Not updated yet',
      failed: 'Last update failed',
      stale: {
        one: 'No new articles in 1 day',
        other: 'No new articles in {count} days',
      },
    },
  },
  readingList: {
    moreOptions: 'More options',
    newestFirst: 'Newest first',
    oldestFirst: 'Oldest first',
    unreadOnly: 'Unread only',
    markAllRead: 'Mark all as read',
    markedAllRead: {
      one: 'Marked 1 article as read',
      other: 'Marked {count} articles as read',
    },
    markAllReadFailed: "Couldn't mark articles as read.",
    undoMarkAllReadFailed: "Couldn't mark the articles as unread.",
    row: {
      read: 'Read',
      saved: 'Saved',
    },
    swipe: {
      markRead: 'Read',
      markUnread: 'Unread',
      save: 'Save',
      unsave: 'Unsave',
    },
  },
  emptyStates: {
    firstRun: {
      heading: 'Start with your news sources',
      body: 'Add a news site or feed, or import the feed list from another reader (OPML file).',
      addFeed: 'Add feed',
    },
    allCaughtUp: {
      heading: 'All caught up',
      body: "You've read everything here. Pull down to check for new articles.",
      showRead: 'Show read articles',
    },
    noArticles: {
      heading: 'No articles yet',
      body: 'Pull down to check your feeds for new articles.',
    },
    saved: {
      heading: 'Nothing saved yet',
      body: 'Swipe right on an article, or tap Save while reading, to keep it here.',
    },
    feedNotFound: {
      heading: 'Feed not found',
      body: 'This feed is no longer in your list.',
    },
  },
  addFeed: {
    title: 'Add a feed',
    urlLabel: 'Website or feed URL',
    urlPlaceholder: 'https://example.com',
    add: 'Add feed',
    cancel: 'Close',
    adding: 'Looking for a feed…',
    alreadyFollowing: 'You already follow this feed',
    picker: {
      title: 'Choose a feed',
      found: {
        one: '1 feed found on {site}',
        other: '{count} feeds found on {site}',
      },
      typeRss: 'RSS',
      typeAtom: 'Atom',
      typeRdf: 'RDF',
      typeUnknown: 'Feed',
      untitled: 'Untitled feed',
      add: 'Add feed',
      changeUrl: 'Change URL',
      line: '{type} · {url}',
    },
    errors: {
      invalidUrl: 'Enter a valid web address, like https://example.com/feed.xml.',
      network: "Couldn't reach this address. Check the URL and your connection.",
      notFound: 'No feed found at this address. Check the URL.',
      httpError: 'The server returned an error ({status}). Try again later.',
      noFeedFound: "No feed found on this site. Paste the feed's RSS or Atom URL instead.",
      unparseable: "This address doesn't contain a readable RSS or Atom feed.",
      tooLarge: 'This feed is too large to add (over 5 MB).',
      saveFailed: "Couldn't save the feed. Try again.",
    },
  },
  refresh: {
    newArticles: {
      one: '1 new article',
      other: '{count} new articles',
    },
    feedsFailed: {
      one: '1 feed failed to update',
      other: '{count} feeds failed to update',
    },
    summary: '{newArticles} · {feedsFailed}',
    offline: "You're offline. Connect to the internet to check for new articles.",
  },
  reader: {
    byline: 'By {author}',
    noText: "There's no text for this article. Share the link to read it elsewhere.",
    notAvailable: 'This article is no longer available.',
    embeddedMedia: 'Embedded media',
    share: 'Share',
    shareTitle: 'Share article',
    markUnread: 'Mark as unread',
    markedUnread: 'Marked as unread',
    save: 'Save',
    unsave: 'Remove from saved',
    previous: 'Previous article',
    next: 'Next article',
    nextFailed: "Couldn't load the next article.",
  },
  linkSheet: {
    share: 'Share link',
    copy: 'Copy link',
    copied: 'Link copied',
    copyFailed: "Couldn't copy the link.",
  },
};

// Plural forms picked by Intl.PluralRules; `other` is the fallback.
export type PluralForms = {
  zero?: string;
  one?: string;
  two?: string;
  few?: string;
  many?: string;
  other: string;
};

type CatalogShape<T> = {
  [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends PluralForms
      ? PluralForms
      : CatalogShape<T[K]>;
};

// The shape every locale file must match, with string leaves instead of literal types.
export type Catalog = CatalogShape<typeof en>;
