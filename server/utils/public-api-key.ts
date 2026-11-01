import { createError, type H3Event } from 'h3';

/**
 * Storefront API-key gate (roadmap B9, hardened in B10).
 *
 * The read side of `/api/public/*` is world-readable on purpose. The write side
 * is not: an anonymous `POST` could open orders and move stock. Every write
 * request must carry `X-Stockflow-Key`.
 *
 * Storage is a **hash**, never the key. `NUXT_STOREFRONT_KEY_HASHES` holds one or
 * more comma-separated SHA-256 hex digests, so two keys can be live at once and
 * rotation needs no downtime:
 *
 *     printf %s "$NEW_KEY" | sha256sum | cut -d' ' -f1
 *
 * The presented key is hashed and compared in constant time. Comparing digests
 * rather than the raw secret means the comparison cannot leak a prefix.
 *
 * ⚠️ B10 replaces the env var with an `api_keys` table (scopes, `lastUsedAt`,
 * rotation lineage, per-key rate limiting). Endpoints will not change: they all
 * go through this function.
 *
 * ⚠️ This key belongs in the Next.js **server** environment only. A key in
 * `NEXT_PUBLIC_*` is a public key, and a public key is no key at all.
 */

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value)
  );

  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** Length-independent, branch-free comparison of two hex digests. */
function digestsMatch(a: string, b: string): boolean {
  if (a.length !== b.length) return false;

  let difference = 0;

  for (let index = 0; index < a.length; index += 1) {
    difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }

  return difference === 0;
}

function configuredHashes(event: H3Event): string[] {
  const configured = useRuntimeConfig(event).storefrontKeyHashes;

  if (typeof configured !== 'string') return [];

  return configured
    .split(',')
    .map((hash) => hash.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Throw `401` unless the request proves it holds a storefront key.
 *
 * Fails closed: when no hash is configured, every write is refused. A missing
 * variable must not quietly open the order endpoint to the internet.
 */
export async function requireStorefrontKey(event: H3Event): Promise<void> {
  const hashes = configuredHashes(event);

  if (!hashes.length) {
    // Loud in the server log, silent to the caller: a stranger learns nothing
    // about the deployment's configuration.
    console.warn(
      '[public-api] NUXT_STOREFRONT_KEY_HASHES is not set — refusing storefront writes'
    );

    throw createError({ statusCode: 401, message: 'A storefront API key is required' });
  }

  const presented = getHeader(event, 'x-stockflow-key')?.trim();

  if (!presented) {
    throw createError({ statusCode: 401, message: 'A storefront API key is required' });
  }

  const digest = await sha256Hex(presented);

  if (!hashes.some((hash) => digestsMatch(hash, digest))) {
    throw createError({ statusCode: 401, message: 'Invalid storefront API key' });
  }
}
