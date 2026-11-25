import { describe, expect, it } from 'vitest';
import { feedErrorMessage } from '../../src/ui/feedErrorMessages';
import { strings } from '../../src/ui/strings';

describe('feed error messages', () => {
  it('maps each recorded result code to its catalog string', () => {
    const { feedErrors } = strings;
    expect(feedErrorMessage('network', null)).toBe(feedErrors.network);
    expect(feedErrorMessage('network', null)).toBe("Couldn't reach the site.");
    expect(feedErrorMessage('not-found', null)).toBe('Feed not found (404).');
    expect(feedErrorMessage('too-large', null)).toBe('The feed is too large (over 5 MB).');
    expect(feedErrorMessage('unparseable', null)).toBe("The feed couldn't be read.");
  });

  it('fills in the HTTP status of an http-error', () => {
    expect(feedErrorMessage('http-error', 503)).toBe('The server returned an error (503).');
    expect(feedErrorMessage('http-error', 500)).toBe('The server returned an error (500).');
  });

  it.each(['html-page', 'save-failed', 'something-new'])(
    'reads %s as a feed that could not be read',
    (code) => {
      expect(feedErrorMessage(code, null)).toBe(strings.feedErrors.unparseable);
    },
  );
});
