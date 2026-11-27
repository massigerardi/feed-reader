// Localized country names for the source-country setting. Only the code list is bundled
// (ISO_COUNTRIES); names come from Intl.DisplayNames, with the code itself where it has none.
import { ISO_COUNTRIES } from '../core';
import { locale } from './strings';

const regionNames = new Intl.DisplayNames(locale, { type: 'region', fallback: 'none' });
const collator = new Intl.Collator(locale);

export function countryName(code: string): string {
  return regionNames.of(code) ?? code;
}

// Lowercased, without accents and with typographic apostrophes as straight ones, so a search ignores
// all three ("cote d'ivoire" finds Côte d’Ivoire).
export function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[\u2018\u2019]/g, "'")
    .toLocaleLowerCase(locale);
}

export type Country = { code: string; name: string; key: string };

// Every country, by localized name.
export const COUNTRIES: readonly Country[] = ISO_COUNTRIES.map((code) => {
  const name = countryName(code);
  return { code, name, key: searchKey(name) };
}).sort((a, b) => collator.compare(a.name, b.name));
