// Catalog messages for a feed's last fetch error: the result code a refresh records in its health
// columns, with the HTTP status for an http-error.
import { format, strings } from './strings';

export function feedErrorMessage(code: string, status: number | null): string {
  const { feedErrors } = strings;
  switch (code) {
    case 'network':
      return feedErrors.network;
    case 'not-found':
      return feedErrors.notFound;
    case 'http-error':
      return format(feedErrors.http, { status: String(status) });
    case 'too-large':
      return feedErrors.tooLarge;
    default:
      // unparseable, html-page, save-failed and any code a later version records.
      return feedErrors.unparseable;
  }
}
