import { describe, expect, it } from 'vitest';
import { type AddFeedFailure, addFeedErrorMessage } from '../../src/ui/addFeedMessages';
import { strings } from '../../src/ui/strings';

const failures: AddFeedFailure[] = [
  { kind: 'invalid-url' },
  { kind: 'network' },
  { kind: 'not-found' },
  { kind: 'http-error', status: 503 },
  { kind: 'html-page' },
  { kind: 'unparseable' },
  { kind: 'too-large' },
  { kind: 'save-failed' },
];

describe('add-feed messages', () => {
  it('maps each result code to its catalog string', () => {
    const { errors } = strings.addFeed;
    expect(failures.map(addFeedErrorMessage)).toEqual([
      errors.invalidUrl,
      errors.network,
      errors.notFound,
      'The server returned an error (503). Try again later.',
      errors.htmlPage,
      errors.unparseable,
      errors.tooLarge,
      errors.saveFailed,
    ]);
  });

  it('uses the exact D-15 and D-16 wording', () => {
    expect(addFeedErrorMessage({ kind: 'html-page' })).toBe(
      "This looks like a web page, not a feed. Paste the site's RSS/Atom feed URL.",
    );
    expect(strings.addFeed.alreadyFollowing).toBe('You already follow this feed');
  });

  it('gives every code and the already-following toast a distinct, non-empty message', () => {
    const messages = [...failures.map(addFeedErrorMessage), strings.addFeed.alreadyFollowing];
    expect(messages.every((message) => message.trim() !== '')).toBe(true);
    expect(new Set(messages).size).toBe(messages.length);
  });
});
