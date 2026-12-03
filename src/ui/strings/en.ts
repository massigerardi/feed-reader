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
  // The List tab's category chips; the names are each chip's accessible name.
  categoryRow: {
    label: 'Categories',
    all: 'All',
    chipUnread: {
      one: '{category}, 1 unread',
      other: '{category}, {count} unread',
    },
    chipNoUnread: '{category}',
    chipAllRead: '{category}, no unread articles',
    chipEmpty: '{category}, no articles',
    overflowCount: '999+',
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
    categoryPending: {
      heading: 'No {category} articles yet',
      body: 'Analysis is still sorting your articles.',
    },
    categoryEmpty: {
      heading: 'No {category} articles',
      body: 'Articles in this category will show up here.',
    },
    showAll: 'Show all articles',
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
    category: {
      pending: 'Waiting for a category',
      failed: 'Not categorized',
      done: 'Category: {category}',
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
    ai: 'AI analysis',
    aiOff: 'Off',
    aiPaused: 'Paused',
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
  aiStatus: {
    analyzing: {
      one: 'Analyzing articles · 1 left',
      other: 'Analyzing articles · {count} left',
    },
    consent: 'Analysis paused: agree again to what is sent from this phone.',
    review: 'Review',
    missingKey: 'Analysis paused: enter your API key again.',
    enterKey: 'Enter key',
    auth: 'Analysis paused: your API key was rejected.',
    checkKey: 'Check key',
    quota:
      'Analysis paused: your provider account is out of credit. Add credit, then test the key.',
    testKey: 'Test key',
    badRequest: 'Analysis paused: the provider rejected the request. Check the model and address.',
    redirect: 'Analysis paused: the address redirected the request. Check the base URL.',
    badAddress: "Analysis paused: this base URL isn't allowed. Check the address.",
    unusable: "Analysis paused: the model's replies couldn't be used. Try another model.",
    cap: "Analysis paused: today's token limit is reached. It resumes tomorrow.",
    changeLimit: 'Change limit',
    offline: "Analysis paused: you're offline. It resumes when you're back online.",
    retryLater: "The provider isn't responding. Analysis will retry later.",
  },
  // The List tab's one card while no AI backend is set up (D-22).
  setupCard: {
    heading: 'Sort your news by category',
    body: 'Connect your own AI provider key and each article gets a category. Your provider bills you for use.',
    setUp: 'Set up AI',
    dismiss: "Don't show again",
  },
  ai: {
    title: 'AI analysis',
    saveFailed: "Couldn't save. Try again.",
    backend: {
      header: 'Analyze articles with',
      none: 'No AI',
      noneHelp: 'Plain reader. No articles are sent to an AI provider. No cost.',
      ownKey: 'Own API key',
      ownKeyHelp:
        'Article titles, links and feed country codes are sent to the provider you choose. The provider bills your key.',
    },
    providers: {
      anthropic: 'Anthropic',
      openai: 'OpenAI',
      compatible: 'OpenAI-compatible',
    },
    connect: {
      title: 'Connect your key',
      keyLabel: 'API key',
      keepKey: 'Leave empty to keep the saved key.',
      saveKey: 'Save key',
      keySaved: 'API key saved',
      keySaveFailed: "Couldn't save the key. Try again.",
      providerHeader: 'Provider',
      compatibleHelp: 'OpenRouter, Groq, a server on your network and others',
      addressLabel: 'Base URL',
      addressPlaceholder: 'https://openrouter.ai/api/v1',
      cleartext:
        "This address isn't encrypted. Others on this network could read your key and the data sent.",
      keyOptionalLabel: 'API key (leave empty if your server needs none)',
      modelLabel: 'Model',
      modelPlaceholder: 'Model name from your provider',
      recommended: 'Recommended low-cost model: {model}',
      otherModel: 'Other models may cost more.',
      useRecommended: 'Use recommended model',
      turnOn: 'Turn on analysis',
      turnedOn: 'Analysis is on',
      saveFailed: "Couldn't save the connection. Try again.",
      limitNote: 'Daily limit: {limit} tokens. You can change it in AI analysis.',
      testHelp: 'Testing sends two sample articles and uses a few tokens.',
      errors: {
        addressInvalid: 'Enter a web address, like https://openrouter.ai/api/v1.',
        addressExtras: 'Remove any username, password, ? or # part from the address.',
        addressHttp:
          'Use an https:// address. http:// works only for addresses on your local network.',
        keyRequired: 'Enter your API key',
        modelRequired: 'Enter a model name',
      },
    },
    usage: {
      header: 'Usage',
      today: 'Today',
      month: 'This month',
      articles: 'Articles analyzed',
      tokens: 'Tokens used',
      estimated: 'Includes {count} estimated',
      ofLimit: '{used} of {limit} tokens today',
      help: "Tokens are the units your provider bills. Estimates cover requests whose real count hasn't arrived.",
    },
    limit: {
      label: 'Daily token limit',
      help: 'Analysis pauses for the day when this limit is reached.',
      save: 'Save limit',
      saved: 'Limit saved',
      invalid: 'Enter a whole number of at least {min}.',
      saveFailed: "Couldn't save the limit. Try again.",
    },
    remove: {
      button: 'Remove API key',
      header: 'Remove API key?',
      message:
        'Analysis stops and the key is deleted from this phone. Categories already assigned are kept.',
      confirm: 'Remove key',
      keep: 'Keep key',
      done: 'API key removed',
      failed: "Couldn't remove the key. Try again.",
    },
    // The same action for a saved connection with no key (a keyless compatible server).
    removeConnection: {
      button: 'Remove connection',
      header: 'Remove connection?',
      message: 'Analysis stops. Categories already assigned are kept.',
      confirm: 'Remove',
      keep: 'Keep',
      done: 'Connection removed',
      failed: "Couldn't remove the connection. Try again.",
    },
    disclosure: {
      consentTitle: 'Before you turn on analysis',
      sectionTitle: 'What is sent',
      intro:
        'To sort articles into categories, feed-reader sends data from your phone straight to the AI provider you choose.',
      listHeader: 'Sent for each article:',
      itemTitle: 'Its title',
      itemLink: 'Its web link, with any username and password removed',
      itemCountry: "The feed's country code, if it has one",
      itemRef: 'A temporary code that matches the answer to the article',
      notSent: 'Article text, summaries, feed names and feed addresses are not sent.',
      linkNote: 'A link from a private feed can contain personal codes added by the publisher.',
      when: 'Every article stored on this phone from the feeds you follow is analyzed, newest first, then new articles as they arrive.',
      cost: 'Your provider bills your key for this. A daily token limit caps the use.',
      terms: 'Your provider handles this data under its own terms.',
      agree: 'Agree and continue',
      decline: 'Not now',
    },
    test: {
      button: 'Test key',
      running: 'Testing the key and model…',
      slow: 'A local model can take a few minutes.',
      ok: 'The key and model work.',
      errors: {
        auth: 'The provider rejected this key. Check it and try again.',
        quota: 'The provider account is out of credit. Add credit, then test again.',
        rateLimit: 'The provider is limiting requests. Wait a minute, then test again.',
        badRequest: "The provider didn't accept the request. Check the model name and address.",
        redirect: 'The address redirected the request. Enter the final API address.',
        network: "Couldn't reach the provider. Check your connection and the address.",
        offline: "You're offline. Connect to the internet to test the key.",
        timeout: 'The provider took too long to answer. Try again.',
        server: 'The provider had an error. Try again later.',
        unusable: "The model's reply couldn't be used. Choose another model.",
        refused: 'The model declined the test. Choose another model.',
        cap: "Today's token limit is reached. Raise the limit or test again tomorrow.",
        unknown: 'The test failed. Try again.',
      },
    },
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
