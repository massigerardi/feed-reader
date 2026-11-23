import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// User-facing props that must take a catalog string, never a quoted literal.
const TEXT_PROPS = [
  'placeholder',
  'label',
  'aria-label',
  'title',
  'alt',
  'header',
  'subHeader',
  'message',
  'helperText',
  'errorText',
  'cancelText',
  'okText',
  'doneText',
  'text',
];

// Matches prop="..." and prop='...', also wrapped in braces: prop={'...'} or prop={`...`}.
const LITERAL_PROP = new RegExp(`(?<![\\w-])(${TEXT_PROPS.join('|')})=\\{?\\s*["'\`]`, 'g');

// Returns "line:prop" for each text prop given a quoted string literal.
function findLiteralProps(source: string): string[] {
  return source
    .split('\n')
    .flatMap((line, i) => [...line.matchAll(LITERAL_PROP)].map((match) => `${i + 1}:${match[1]}`));
}

function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return tsxFiles(path);
    }
    return entry.name.endsWith('.tsx') ? [path] : [];
  });
}

describe('string literal guard', () => {
  it('flags literal text props in the self-check', () => {
    expect(findLiteralProps('<IonInput placeholder="Feed URL" />')).toEqual(['1:placeholder']);
    expect(findLiteralProps("<IonInput\n  label='URL'\n/>")).toEqual(['2:label']);
    expect(findLiteralProps('<img alt={"Logo"} aria-label={`Logo`} />')).toEqual([
      '1:alt',
      '1:aria-label',
    ]);
  });

  it('passes catalog props and layout props in the self-check', () => {
    expect(findLiteralProps('<IonInput placeholder={strings.feed} />')).toEqual([]);
    expect(findLiteralProps('<IonButton slot="end" fill="clear" subtitle={x} />')).toEqual([]);
    expect(findLiteralProps('<div data-text="x" />')).toEqual([]);
  });

  it('finds no literal text props in src', () => {
    const root = join(import.meta.dirname, '../..');
    const offenders = tsxFiles(join(root, 'src')).flatMap((file) =>
      findLiteralProps(readFileSync(file, 'utf8')).map((hit) => `${relative(root, file)}:${hit}`),
    );
    expect(offenders).toEqual([]);
  });
});
