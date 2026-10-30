/**
 * RFC-4122 v4 UUID that works in every context.
 *
 * `crypto.randomUUID()` is only exposed in a secure context (HTTPS or
 * localhost/127.0.0.1). The app is also opened over a plain-HTTP LAN/WSL IP,
 * where the method is `undefined` and calling it crashes hydration. Fall back
 * to `getRandomValues` (available in insecure contexts) and, only as a last
 * resort, `Math.random`.
 *
 * Nuxt auto-imports this from `app/utils/`, so callers use `uuid()` directly.
 */
export function uuid(): string {
  const c = globalThis.crypto as Crypto | undefined;

  if (typeof c?.randomUUID === 'function') {
    return c.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (typeof c?.getRandomValues === 'function') {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  // RFC 4122: version 4, variant 1.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
