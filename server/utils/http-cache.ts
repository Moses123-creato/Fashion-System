/**
 * Cache helpers for the unauthenticated public API.
 *
 * The catalogue is read on every page view of the storefront, so it must be
 * cacheable at the edge. Two rules keep that safe:
 *
 *   1. `Cache-Control` is short and revalidates in the background, so a price
 *      change is visible within a minute without stampeding the database.
 *   2. A weak `ETag` lets the storefront revalidate and get a cheap `304`.
 *
 * The tag is derived from the serialised body, so any change to any field —
 * price, stock, a new photo — produces a new tag automatically.
 */

/** FNV-1a, 32-bit. Cheap, dependency-free, stable across runtimes. */
function hash(input: string): string {
  let value = 0x811c9dc5;

  for (let index = 0; index < input.length; index += 1) {
    value ^= input.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }

  return (value >>> 0).toString(16).padStart(8, '0');
}

export interface PublicCacheOptions {
  maxAge?: number;
  staleWhileRevalidate?: number;
}

/**
 * Set caching headers on a public response and return the body, or an empty
 * `304` when the caller already holds this exact version.
 */
export function sendPublicJson<T>(
  event: Parameters<typeof setHeader>[0],
  body: T,
  options: PublicCacheOptions = {}
): T | '' {
  const { maxAge = 60, staleWhileRevalidate = 300 } = options;

  const json = JSON.stringify(body);
  const etag = `W/"${hash(json)}"`;

  setHeader(
    event,
    'Cache-Control',
    `public, max-age=${maxAge}, stale-while-revalidate=${staleWhileRevalidate}`
  );
  setHeader(event, 'ETag', etag);

  if (getHeader(event, 'if-none-match') === etag) {
    setResponseStatus(event, 304);
    return '';
  }

  return body;
}
