/**
 * CORS for the storefront (roadmap phase B8).
 *
 * The website runs on a different origin, so the browser refuses to hand the
 * response to JavaScript unless this server names that origin explicitly.
 *
 * Rules:
 *   • Only `/api/public/*` is affected. The admin API is same-origin and must
 *     never be readable by a third-party page.
 *   • The allow-list comes from `NUXT_STOREFRONT_ORIGINS` (comma separated).
 *     Empty means "no cross-origin access", which is the safe default.
 *   • Reads only. When the write endpoints land in B9/B10 they will add their
 *     own method and header allowances.
 *   • An unknown origin gets no CORS headers at all. The response still
 *     succeeds server-side; the browser is what withholds it.
 */

const PUBLIC_PREFIX = '/api/public/';

function allowedOrigins(event: Parameters<typeof useRuntimeConfig>[0]): string[] {
  const configured = useRuntimeConfig(event).storefrontOrigins;

  if (typeof configured !== 'string') return [];

  return configured
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export default defineEventHandler((event) => {
  const { pathname } = getRequestURL(event);

  if (!pathname.startsWith(PUBLIC_PREFIX)) return;

  // The response body differs by caller only through these headers, so any
  // shared cache must key on the origin.
  setHeader(event, 'Vary', 'Origin');

  const origin = getHeader(event, 'origin');

  if (origin && allowedOrigins(event).includes(origin)) {
    setHeader(event, 'Access-Control-Allow-Origin', origin);
    setHeader(event, 'Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    setHeader(event, 'Access-Control-Allow-Headers', 'Content-Type');
    setHeader(event, 'Access-Control-Expose-Headers', 'ETag');
    setHeader(event, 'Access-Control-Max-Age', 600);
  }

  // Preflight: answer here so the request never reaches a route handler.
  if (getMethod(event) === 'OPTIONS') {
    setResponseStatus(event, 204);
    return '';
  }
});
