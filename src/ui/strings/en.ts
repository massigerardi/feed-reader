// English source catalog. Every UI string lives here, grouped by screen or feature.
// Placeholders are written {name}; counts use a PluralForms object with plural().
export const en = {
  app: {
    name: 'feed-reader',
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
