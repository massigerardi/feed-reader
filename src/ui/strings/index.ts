// The only import point for UI text. Plain TS: no React, DOM or Capacitor.
import { type Catalog, en, type PluralForms } from './en';

export type { Catalog, PluralForms };

export const locale = 'en';

export const strings: Catalog = en;

const numberFormat = new Intl.NumberFormat(locale);
const pluralRules = new Intl.PluralRules(locale);

// Replaces {name} placeholders with params; a placeholder with no param stays as it is.
export function format(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    if (!Object.hasOwn(params, name)) {
      return placeholder;
    }
    const value = params[name];
    return typeof value === 'number' ? numberFormat.format(value) : value;
  });
}

// Picks the plural form for count, falling back to `other`, then formats it with {count}.
export function plural(
  forms: PluralForms,
  count: number,
  params: Record<string, string | number> = {},
): string {
  const form = forms[pluralRules.select(count)] ?? forms.other;
  return format(form, { ...params, count });
}
