import { readdirSync, readFileSync } from 'node:fs';
import { type NormalizedFeed, parseFeedBody } from '../../../src/core';

export const FIXTURES_DIR = new URL('../../../fixtures/feeds/', import.meta.url);

export function fixtureNames(extension: string): string[] {
  return readdirSync(FIXTURES_DIR)
    .filter((name) => name.endsWith(extension))
    .sort();
}

export function readFixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(name, FIXTURES_DIR)));
}

// Parses a fixture as if fetched from https://fixtures.local/<name>, like the web HTTP adapter.
export function parseFixture(name: string, contentType?: string) {
  return parseFeedBody({
    body: readFixture(name),
    url: `https://fixtures.local/${name}`,
    contentType,
  });
}

// Parses a fixture that must succeed and returns its feed.
export function feedOf(name: string): NormalizedFeed {
  const result = parseFixture(name);
  if (!result.ok) {
    throw new Error(`${name} did not parse: ${result.error}`);
  }
  return result.feed;
}
