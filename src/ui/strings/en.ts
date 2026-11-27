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
    tryAgain: 'Try again',
    settings: 'Settings',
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
      options: 'Options for {feed}',
    },
    menu: {
      importOpml: 'Import OPML',
      exportOpml: 'Export OPML',
    },
  },
  feedSettings: {
    title: 'Feed settings',
    nameLabel: 'Name',
    nameHelper: 'Leave empty to use the name from the feed.',
    urlLabel: 'Feed URL',
    urlRequired: 'Enter a feed URL',
    save: 'Save changes',
    saving: 'Checking the feed…',
    saved: 'Feed updated',
    fullArticleHeader: 'Full article',
    fullArticle: 'Always fetch full article',
    fullArticleHelper:
      "Downloads the full page of new articles when feeds refresh, so they're ready to read offline. Uses more data.",
    statusHeader: 'Status',
    lastChecked: 'Last checked',
    lastNewArticle: 'Last new article',
    lastError: 'Last error',
    never: 'Never',
    none: 'None',
    stale:
      'No new articles in {days} days. The site may have stopped publishing or moved its feed.',
    remove: 'Remove feed',
    removeHeader: 'Remove feed?',
    removeMessage: 'Remove {feed}? Its articles will be deleted; saved articles are kept.',
    removeConfirm: 'Remove feed',
    keepFeed: 'Keep feed',
    removed: '{feed} removed',
    removeFailed: "Couldn't remove the feed. Try again.",
    countryHeader: 'Source country',
    countryLabel: 'Country',
    countryNone: 'No country (international)',
    countrySuggested: 'Suggested',
    countryHelp:
      "Tells home news from world news, and is sent to your AI provider with this feed's articles. Changes apply only to articles analyzed afterwards.",
    countryNoneHelp:
      "With no country, this feed's news is never filed under Country, and its politics goes to World.",
    countryPicker: {
      title: 'Source country',
      search: 'Search countries',
      noMatch: 'No country matches "{query}". Try another spelling or clear the search.',
      keep: 'Keep current country',
    },
    countrySaveFailed: "Couldn't save the country. Try again.",
  },
  // The analysis categories by key: the full names, for headings and accessible names.
  categories: {
    politics: 'Politics',
    world: 'World',
    country: 'Country',
    society: 'Society',
    economy: 'Economy',
    tech: 'Tech',
    science: 'Science',
    health: 'Health',
    sport: 'Sport',
    culture: 'Culture/Cinema',
    music: 'Music',
    entertainment: 'Entertainment/Gossip',
    other: 'Other',
  },
  // The short names that fit the 112px reading-list row's tag.
  categoriesShort: {
    politics: 'Politics',
    world: 'World',
    country: 'Country',
    society: 'Society',
    economy: 'Economy',
    tech: 'Tech',
    science: 'Science',
    health: 'Health',
    sport: 'Sport',
    culture: 'Culture',
    music: 'Music',
    entertainment: 'Gossip',
    other: 'Other',
  },
  feedErrors: {
    network: "Couldn't reach the site.",
    notFound: 'Feed not found (404).',
    http: 'The server returned an error ({status}).',
    unparseable: "The feed couldn't be read.",
    tooLarge: 'The feed is too large (over 5 MB).',
  },
  readingList: {
    moreOptions: 'More options',
    newestFirst: 'Newest first',
    oldestFirst: 'Oldest first',
    unreadOnly: 'Unread only',
    markAllRead: 'Mark all as read',
    feedSettings: 'Feed settings',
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
      importOpml: 'Import OPML',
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
  opml: {
    importing: 'Importing feeds…',
    summaryHeader: 'Import finished',
    done: 'Done importing',
    imported: {
      one: '1 feed added',
      other: '{count} feeds added',
    },
    duplicates: {
      one: '1 already followed',
      other: '{count} already followed',
    },
    invalid: {
      one: '1 skipped (not a valid feed address)',
      other: '{count} skipped (not a valid feed address)',
    },
    errorHeader: "Couldn't import this file",
    errorUnreadable:
      "This file doesn't look like an OPML feed list. Export your feeds from your other reader as OPML and try again.",
    errorEmpty: "This file doesn't contain any feeds.",
    exportTitle: 'Export feeds',
    exportFailed: "Couldn't export your feeds. Try again.",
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
    loadingFull: 'Loading full article…',
    extractionFailed: "Couldn't load the full article. Showing the summary from the feed.",
    offlineSummary: "You're offline. Showing the summary from the feed.",
    textSettings: 'Text and theme',
    images: {
      bar: "Images aren't loaded",
      load: 'Load images',
      tapToLoad: 'Tap to load images',
      failed: 'Image unavailable',
    },
  },
  textSheet: {
    title: 'Text and theme',
    theme: 'Theme',
    light: 'Light',
    dark: 'Dark',
    system: 'System',
    textSize: 'Text size',
    smaller: 'Smaller text',
    larger: 'Larger text',
  },
  settings: {
    title: 'Settings',
    appearance: 'Appearance',
    theme: 'Theme',
    themeLight: 'Light',
    themeDark: 'Dark',
    themeSystem: 'System default',
    readerTextSize: 'Reader text size',
    textPreview: 'Articles will look like this.',
    images: 'Images',
    loadImages: 'Load images automatically',
    loadImagesHelper:
      "When off, images load only when you tap them, so image hosts can't see what you read.",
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

// Plural forms have only plural-category keys, so a group such as categories, which has an `other`
// entry among others, stays a group.
type CatalogShape<T> = {
  [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends PluralForms
      ? Exclude<keyof T[K], keyof PluralForms> extends never
        ? PluralForms
        : CatalogShape<T[K]>
      : CatalogShape<T[K]>;
};

// The shape every locale file must match, with string leaves instead of literal types.
export type Catalog = CatalogShape<typeof en>;
