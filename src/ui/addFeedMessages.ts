// Catalog messages for the add-feed result codes the service returns.
import type { AddFeedResult } from '../services/feeds/addFeed';
import { format, strings } from './strings';

export type AddFeedFailure = Exclude<
  AddFeedResult,
  { kind: 'added' } | { kind: 'already-following' } | { kind: 'candidates' }
>;

export function addFeedErrorMessage(result: AddFeedFailure): string {
  const { errors } = strings.addFeed;
  switch (result.kind) {
    case 'invalid-url':
      return errors.invalidUrl;
    case 'network':
      return errors.network;
    case 'not-found':
      return errors.notFound;
    case 'http-error':
      return format(errors.httpError, { status: String(result.status) });
    case 'no-feed-found':
      return errors.noFeedFound;
    case 'unparseable':
      return errors.unparseable;
    case 'too-large':
      return errors.tooLarge;
    case 'save-failed':
      return errors.saveFailed;
  }
}
