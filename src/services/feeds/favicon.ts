// A feed's favicon: /favicon.ico on the site's origin, kept only as a sniffed raster or ICO data:
// URI (T-1-12). Shared by adding a feed and the first refresh of an imported one.
import { sniffFaviconType } from '../../core';
import type { HttpPort } from '../../platform/httpPort';
import { bytesToBase64 } from '../bytes';
import { isSuccess } from './fetchFeed';

export const FAVICON_MAX_BYTES = 100 * 1024;

// /favicon.ico on the page's origin as a data: URI, or null. Never blocks adding the feed.
export async function fetchFavicon(http: HttpPort, pageUrl: string): Promise<string | null> {
  const response = await http.get(new URL('/favicon.ico', pageUrl).href, {
    maxBytes: FAVICON_MAX_BYTES,
  });
  if (!response.ok || !isSuccess(response.status)) {
    return null;
  }
  const type = sniffFaviconType(response.body);
  return type === null ? null : `data:${type};base64,${bytesToBase64(response.body)}`;
}
