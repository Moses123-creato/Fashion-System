# Storefront — Shop Development Spec

**For:** the agent building the storefront shop
**Scope:** `/shop`, `/shop/[id]`, quick-view popup, cart, checkout, payment, order, customer, payment-record intake into Ella
**Status:** landing page done. Shop is next.
**Rule:** Ella (Stockflow) is the source of truth. The storefront displays and forwards. It never owns data, never computes money, never stores a price.

---

## 0. What Exists In Ella Today (Use It, Do Not Rebuild It)

| Route | Auth | Status | What it does |
|---|---|---|---|
| `GET /api/public/products` | none | ✅ live | Public catalogue. One call, most of what the shop needs |
| `GET /api/media/file/:id` | none | ✅ live | Serves image/video bytes. Public media only |
| `POST /api/media/upload` | staff session | ✅ live | Staff upload. **Never called by the storefront** |
| `POST /api/media/reorder` | staff session | ✅ live | `orderedIds[0]` becomes the primary photo |
| `GET /api/products` | session | ✅ live | Full list **including cost price**. ⛔ NEVER call from the storefront |
| CORS | — | ⛔ **missing** | Zero headers exist. Build-blocking. §1.1 |
| `GET /api/public/products/:id` | none | ⛔ missing | Optional — §4.2 covers the fallback |
| `GET /api/public/settings` | none | ⛔ missing | §12 |
| `POST /api/public/checkout/preview` | key | ⛔ missing | §8.2 |
| `POST /api/public/orders` | key | ⛔ missing | §8.4 |
| `POST /api/public/orders/:orderNumber/confirm` | key | ⛔ missing | §9.3 |
| `POST /api/public/waitlist` | key | ⛔ missing | §11 |
| variants in public feed | — | ⛔ missing | §3.3 |
| `stockStatus` in public feed | — | ⛔ missing | §3.4 |
| `orders`/`order_items`/`customers`/`addresses`/`payments`/`waitlist` tables | — | ⛔ missing | §10 |

**Build every storefront page against these shapes even where the Ella endpoint does not
exist yet.** Stub it locally with the exact JSON below. The Ella side then drops in without
a single storefront edit.

---

## 0.5 House Rules — Follow These On Every Page

These five rules apply to `/shop`, `/shop/[id]`, `/cart`, `/checkout`, and every page you
add later. If a page breaks one of them, the page is wrong.

```
RULE 1 — Fetch once, on the server.
         Every page calls getCatalogue() (or getSettings()). ⛔ Never fetch in a
         client component. ⛔ Never fetch per card, per tile, or per variant.

RULE 2 — Derive, don't request.
         Filters, search, sort, facets, quick view, cart names — all computed from
         the one payload already in memory. ⛔ Zero extra network requests.

RULE 3 — The URL is the state.
         ?q=…&category=…&maxPrice=…&sort=… — shareable, back-button-safe, works on
         a cold load. ⛔ Never hold view state in React state only.

RULE 4 — Every field that can be null, handle as null.
         image, description, category, variants, stockStatus. ⛔ Never render a
         broken image, a blank string, or "undefined" on screen.

RULE 5 — One helper per concern, imported everywhere.
         mediaUrl() for images · format() for money · getCatalogue() for data ·
         zod schema for input. ⛔ Never inline a second copy.
```

Every new page starts from this block and swaps only the rendering:

```tsx
// Every shop page opens exactly like this.
export const revalidate = 60;

export default async function Page() {
  const [catalogue, settings] = await Promise.all([getCatalogue(), getSettings()]);
  return <CatalogueShell catalogue={catalogue} settings={settings}>{/* page */}</CatalogueShell>;
}
```

---

## 1. ⛔ Blockers — Ella Side, Must Ship Before The Store Goes Live

### 1.1 CORS — zero headers exist ⚠️ HARD BLOCKER

`server/` contains **no** `Access-Control-*` headers at all. The storefront is on a
different origin, so the browser blocks `fetch('https://ella.pages.dev/api/public/products')`
before a byte arrives. The grid renders empty with no console error you can act on.

Create `server/middleware/cors.ts`:

```ts
export default defineEventHandler((event) => {
  const path = getRequestURL(event).pathname;
  if (!path.startsWith('/api/')) return;

  const origin = getHeader(event, 'origin');
  if (!origin) return;

  const ALLOWED = (process.env.STOREFRONT_ORIGINS ?? '')
    .split(',').map(s => s.trim()).filter(Boolean);
  if (!ALLOWED.includes(origin)) return;          // exact match, ⛔ never '*'

  setHeaders(event, {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Stockflow-Key',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',                             // ⛔ required or caches leak origins
  });

  if (getMethod(event) === 'OPTIONS') {
    setResponseStatus(event, 204);
    return '';
  }
});
```

Ella env: `STOREFRONT_ORIGINS=https://yourstore.com` (comma-separated for several shops).

**Verify before anything else works:**
```bash
curl -i -H "Origin: https://yourstore.com" https://ella.pages.dev/api/public/products | grep -i access-control
# must show: Access-Control-Allow-Origin: https://yourstore.com
```

### 1.2 Write authentication ⛔

Reads are public. Writes are not. An unauthenticated order endpoint lets anyone forge a
paid order and empty your client's stock.

| Route | Auth |
|---|---|
| `GET /api/public/*` | none |
| `GET /api/media/file/:id` | none |
| `POST /api/public/orders`, `/confirm`, `/waitlist` | **`X-Stockflow-Key` required** |

```ts
const key = getHeader(event, 'x-stockflow-key');
if (key !== process.env.STOCKFLOW_PUBLIC_WRITE_KEY) {
  throw createError({ statusCode: 401, message: 'Invalid storefront key' });
}
```

- One key per tenant, stored in Ella's `settings`.
- The storefront holds it **server-only**. ⛔ Never `NEXT_PUBLIC_`.
- Rate limit the write routes (60/min per IP).
- ⛔ Never return this key from any Ella endpoint.

---

## 2. Project Structure

```
src/
├── app/
│   ├── shop/
│   │   ├── page.tsx              # grid, filters, search, sort, sold-out state
│   │   └── [id]/page.tsx         # detail, gallery, video, variant picker
│   ├── cart/page.tsx
│   ├── checkout/
│   │   ├── page.tsx              # form + Ella totals                [CLIENT]
│   │   └── success/page.tsx      # receipt. Fulfils NOTHING         [SERVER]
│   ├── waitlist/success/page.tsx
│   └── api/
│       ├── checkout/preview/route.ts    # storefront server → Ella
│       ├── orders/route.ts              # storefront server → Ella
│       └── webhooks/paystack/route.ts   # THE fulfilment trigger
├── components/
│   ├── CatalogueShell.tsx        # RULE 1–5 wrapper, shared by every page
│   ├── product/Card.tsx  QuickView.tsx  Gallery.tsx  VariantPicker.tsx
│   ├── product/Filters.tsx  SearchBar.tsx  SoldOutBadge.tsx
│   ├── cart/LineItem.tsx  CartDrawer.tsx  Summary.tsx
│   ├── checkout/Form.tsx  DeliveryFields.tsx  OrderTotals.tsx
│   └── waitlist/NotifyForm.tsx
└── lib/
    ├── stockflow.ts              # ⛔ the ONLY file that knows Ella exists
    ├── types.ts                  # ⛔ every Ella response shape, one place
    ├── money.ts                  # ⛔ the ONLY place naira ↔ kobo
    ├── cart.ts                   # zustand + persist
    ├── validation.ts             # zod, every form and payload
    ├── paystack.ts
    └── resend.ts
```

```bash
npx create-next-app@latest store --ts --tailwind --app --eslint --src-dir --use-npm
cd store && npx shadcn@latest init
npm i zod react-hook-form @hookform/resolvers zustand motion resend
```

⛔ Do **not** install: any ORM, any database client, `hls.js`, the Paystack SDK.
`gsap` + `lenis` are landing-page only — the shop has **no** scroll animation.

---

## 3. The Public Feed Contract — `GET /api/public/products`

This is the single most important contract. Everything on the shop page derives from it.

### 3.1 Full response shape (target — includes variants and stock)

```jsonc
{
  "businessName": "Ella",
  "currency": "NGN",
  "count": 2,
  "products": [
    {
      "id": "prod_abc123",
      "sku": "EG-001",
      "name": "Satin Evening Gown",
      "description": "Full-length, adjustable straps. Silk satin.",
      "price": 450000,                     // ⛔ integer, whole naira. Parent price.
      "unit": "piece",
      "category": "Evening Gowns",          // may be null
      "image": "/api/media/file/med_111",   // may be null
      "gallery": [                          // may be []. ORDER IS AUTHORITATIVE.
        "/api/media/file/med_111",
        "/api/media/file/med_112"
      ],
      "stockStatus": "in_stock",            // 'in_stock' | 'low_stock' | 'out_of_stock'
      "hasVariants": true,
      "variants": [
        { "id": "var_s", "name": "Small",  "sku": "EG-001-S", "price": 450000, "inStock": true },
        { "id": "var_m", "name": "Medium", "sku": "EG-001-M", "price": 450000, "inStock": true },
        { "id": "var_l", "name": "Large",  "sku": "EG-001-L", "price": 480000, "inStock": false }
      ]
    }
  ]
}
```

### 3.2 What is guaranteed, every request

| Rule | Detail |
|---|---|
| Only sellable | `isActive === true` **and** `productType === 'finished_good'` |
| Only public media | `visibility === 'public'` and `deletedAt IS NULL` |
| Secrets stripped | `costPrice`, `marginPercent`, `supplierId`, `stockMin` **do not exist** in the response |
| Prices | `Math.round(sellingPrice)` → **whole naira integer**. Never a float |
| Exact stock hidden | ⛔ `stockQuantity` is **never** sent, product or variant. Only the flags below |
| Order | Products sorted by `name`. `gallery` sorted by `position`, so `gallery[0]` is the primary photo |
| Nullable | `description`, `unit`, `category`, `image` may be `null`. `gallery` may be `[]` |

### 3.3 `variants` — sizes, colours, anything variable ⛔ MUST BE ADDED

`product_variants` **already exists in Ella** with its own `price`, `sku` and
`stockQuantity`. The public feed returns **none** of it. Without this, a clothing store
cannot sell a size, and the cart's `variantId` points at nothing.

Rules — no ambiguity:

| Rule | Value |
|---|---|
| Emitted when | The product has ≥1 variant row |
| When empty | `variants: []` and `hasVariants: false`. ⛔ Never `null`, never omit the key |
| `price` | That variant's own `price`, else fall back to the parent `sellingPrice`. Whole naira |
| `inStock` | `variant.stockQuantity > 0`. A size is selectable or it is not — ⛔ the count is never sent |
| Ordering | Alphabetical by `name`, so S/M/L renders in order |
| Never exposed | `costPrice`, `marginPercent`, `barcode`, `taxId`, `supplierId` |

**Price display rule when variants have different prices:**
`price` on the card is the parent's. If any variant price differs from it, the card shows
`"From ₦450,000"`. ⛔ Never show the range `₦450,000–₦480,000` on a card — it reads as
a bargaining chip and confuses the buy decision.

### 3.4 `stockStatus` — must be added ⛔

The feed carries no stock count today, so a sold-out gown stays buyable until someone
pays and gets a `409`. That is the exact support complaint the storefront exists to remove.

Derivation — computed server-side by Ella, never by the storefront:

```
if product.variants.length > 0:
    available = sum(variant.stockQuantity)
else:
    available = product.stockQuantity

if available <= 0                                  -> 'out_of_stock'
else if available <= product.stockMin              -> 'low_stock'      (stockMin defaults 0)
else                                                -> 'in_stock'
```

`stockMin` is staff-controlled in Ella. A client who wants "only 2 left" badges sets
`stockMin` to 3. ⛔ The storefront never sees `stockMin` and never does this math.

### 3.5 Media URLs are RELATIVE — prefix them ⚠️

The endpoint returns `/api/media/file/med_111`. The storefront runs on a **different
domain**, so a relative URL 404s against your own host.

```ts
// lib/stockflow.ts — one helper, imported by every component
const SF         = process.env.STOCKFLOW_API_URL!;    // server only
const SF_PUBLIC  = process.env.STOCKFLOW_PUBLIC_URL!; // safe for <img src>

export const mediaUrl = (p: string | null): string | null =>
  p ? (p.startsWith('http') ? p : `${SF_PUBLIC}${p}`) : null;
```

⛔ Prefix at **render time**. Never bake a prefixed URL into stored state — if Ella moves,
every stored image breaks at once.

### 3.6 `GET /api/media/file/:id`

- Raw bytes, correct `content-type`
- `cache-control: public, max-age=31536000, immutable` → cache hard, lazy-load freely
- `404` for `visibility === 'private'` and for anything in Trash
- `302` redirect if the row has no stored bytes (a pasted external URL)
- **Video is `video/mp4` or `video/webm` — NOT HLS.** A plain
  `<video controls playsInline preload="metadata" />` plays in every browser.
  ⛔ Do not install `hls.js`. ⛔ Do not write a player. Any older note saying `.m3u8` is
  wrong for this backend.

### 3.7 Money units — the conversion table

| Where | Unit | ₦450,000 gown is |
|---|---|---|
| Ella DB `sellingPrice` | `real`, naira | `450000` |
| Public feed `price` | **integer naira** | `450000` |
| `/preview` totals | **integer kobo** | `45000000` |
| Paystack `amount` | **integer kobo** | `45000000` |

```ts
// lib/money.ts — the ONLY place conversion happens
export const toKobo   = (naira: number) => Math.round(naira * 100);
export const fromKobo = (kobo: number)   => kobo / 100;
export const format   = (naira: number, currency = 'NGN') =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency, maximumFractionDigits: 0 })
    .format(naira);
```

⛔ **The storefront never converts a total.** It displays `fromKobo(totals.totalKobo)` and
nothing more. The only conversion it does itself is a per-line estimate for the bag.

---

## 4. The Shop Page — `/shop`

### 4.1 Fetch once, on the server

```tsx
// lib/stockflow.ts
export async function getCatalogue(): Promise<Catalogue> {
  try {
    const res = await fetch(`${SF}/api/public/products`, {
      headers: { 'X-Stockflow-Key': process.env.STOCKFLOW_API_KEY ?? '' },
      next: { revalidate: 60, tags: ['catalogue'] },
    });
    if (!res.ok) throw new Error(`catalogue ${res.status}`);
    return await res.json();
  } catch {
    // ⛔ Browsing must survive an Ella outage. Serve the last good payload.
    return unstable_cache(lastKnownGood, ['catalogue-fallback'], { revalidate: 3600 })();
  }
}

// app/shop/page.tsx
export const revalidate = 60;              // Ella changes land within 60s
```

### 4.2 Derive everything from that payload

⛔ No extra requests. The payload has name, price, category, image, gallery, variants and
stockStatus — that is the grid, the filters, the search, the sort, **and** the quick view.

```ts
// lib/catalogue.ts
export function deriveFacets(products: Product[]) {
  const cats = [...new Set(products.map(p => p.category).filter(Boolean))].sort() as string[];
  const prices = products.map(p => p.price);
  return { categories: cats, minPrice: Math.min(...prices), maxPrice: Math.max(...prices) };
}

export function filterProducts(
  products: Product[],
  f: { q: string; categories: string[]; maxPrice?: number; inStockOnly: boolean; sort: SortKey }
): Product[] {
  const q = f.q.trim().toLowerCase();
  let out = products.filter(p =>
    (!q || p.name.toLowerCase().includes(q)
        || (p.sku ?? '').toLowerCase().includes(q)
        || (p.category ?? '').toLowerCase().includes(q)) &&
    (f.categories.length === 0 || (p.category != null && f.categories.includes(p.category))) &&
    (f.maxPrice == null || p.price <= f.maxPrice) &&
    (!f.inStockOnly || p.stockStatus !== 'out_of_stock')
  );
  const cmp: Record<SortKey, (a: Product, b: Product) => number> = {
    featured:    (a, b) => a.name.localeCompare(b.name),
    'price-asc': (a, b) => a.price - b.price,
    'price-desc':(a, b) => b.price - a.price,
    'name-asc':  (a, b) => a.name.localeCompare(b.name),
  };
  return out.sort(cmp[f.sort]);
}
```

⚠️ URL is the state: `?q=gown&category=Evening+Gowns&maxPrice=500000&inStock=1&sort=price-asc`.
⛔ Omit a param when it is at its default — never send `?category=`.

### 4.3 Controls — exact required behaviour

| Control | Behaviour |
|---|---|
| Search | Debounced 250 ms. Matches `name`, `sku`, `category`. `aria-label` on the input |
| Category | Multi-select chips from `deriveFacets`. ⛔ Never `undefined` — omit the param |
| Price | Max slider, bounds from `minPrice`/`maxPrice` |
| In stock only | Toggle. Defaults **on** — sold-out pieces are noise by default |
| Sort | `featured` (default), `price-asc`, `price-desc`, `name-asc` |
| Result count | "12 pieces", always visible, `aria-live="polite"` |
| Empty | "No pieces match." + Clear filters. ⛔ Never a blank page |
| Image | `mediaUrl(p.image)`. `p.image` may be `null` → branded placeholder tile |

### 4.4 Card — exact anatomy

```
┌─────────────────────────┐
│  [image or placeholder] │   mediaUrl(p.image), loading="lazy" below the fold
│                         │   out_of_stock → image desaturated + "Sold out" badge
├─────────────────────────┤
│  Satin Evening Gown     │   p.name
│  Evening Gowns          │   p.category ?? omitted entirely
│  From ₦450,000          │   "From " only when variant prices differ (§3.3)
│  ● ● ●   S M L          │   only when hasVariants — shows range of sizes
└─────────────────────────┘
```

- ⛔ Whole card is a link to `/shop/[id]`. Nested interactive elements inside an `<a>` are
  invalid HTML — if the card needs a real button (quick view), do **not** wrap the card in
  an anchor. Make the image+title the link, the eye icon a sibling `<button>`.
- ⛔ `low_stock` → show "Only a few left" in the accent colour. Never a number.
- ⛔ `out_of_stock` → card still renders and still links. Never hide it. A customer
  searching for a sold-out gown should reach a page with a **waitlist form**, not a 404.

---

## 5. Product Detail — `/shop/[id]`

### 5.1 Load pattern

```tsx
// app/shop/[id]/page.tsx
export const revalidate = 60;

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const catalogue = await getCatalogue();
  const product = catalogue.products.find(p => p.id === id || p.sku === id);
  if (!product) notFound();                 // ⛔ not an error state page — 404 is correct
  return <ProductView product={product} currency={catalogue.currency} />;
}
```

⛔ Reuse the catalogue payload. ⛔ Do **not** call a per-product endpoint. If Ella later adds
`GET /api/public/products/:id`, swap `find` for the fetch — nothing else changes, because
every component takes a `Product` prop.

### 5.2 Element contract

| Element | Rule |
|---|---|
| Gallery | `product.gallery` **in array order**. `gallery[0]` is the primary photo — matches Ella's `position` |
| Fallback | `gallery` empty → use `image`. Both missing → placeholder. ⛔ Never render a broken `<img>` |
| Media 404 | Gallery slot skipped on error, index re-renders. ⛔ Never a permanent broken frame |
| Video | `video/mp4` or `video/webm` → `<video controls playsInline preload="metadata">`. ⛔ No HLS |
| Zoom | Click to enlarge; pinch and swipe on mobile |
| Variants | `hasVariants` → render `VariantPicker` (§5.3). Never → hide the picker entirely |
| Price | Selected variant's `price`, else `product.price` |
| Add to Bag | Disabled when `stockStatus === 'out_of_stock'`, or when a variant is selected and `!inStock`. Disabled buttons need a visible reason |
| Waitlist | Shown when `stockStatus === 'out_of_stock'` — §11 |
| Share | Copy link + native share sheet when available |
| SEO | `generateMetadata` → title, description, `openGraph.image = mediaUrl(image)` |

### 5.3 VariantPicker — required behaviour

```tsx
// Only the labels and the flag. ⛔ Never a stock number.
{product.variants.map(v => (
  <button
    key={v.id}
    type="button"
    disabled={!v.inStock}
    aria-pressed={selected === v.id}
    className={v.inStock ? '' : 'line-through opacity-40 cursor-not-allowed'}
    onClick={() => setSelected(v.id)}
  >{v.name}</button>
))}
```

| Rule | Detail |
|---|---|
| Default selection | ⛔ **none selected.** Forcing a default hides the choice and causes wrong-size returns |
| Selected state | `aria-pressed` + a visible ring. Colour alone is not enough |
| Out-of-stock size | `disabled` + `line-through`. Still rendered — the customer must see the size exists |
| Price change | Selecting a size updates the displayed price to `variant.price` |
| Add to Bag | ⛔ Disabled with the message "Choose a size" until one is selected |
| Cart key | Added with `variantId: selected`. ⛔ Never `variantId: undefined` for a variant product |
| `variants: []` | Picker not rendered at all, and the cart stores `variantId: null` |

---

## 6. Quick-View Popup ⛔ no scroll animation on the shop

```tsx
'use client';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

const dur = useReducedMotion() ? 0 : 0.2;

<AnimatePresence>
  {active && (
    <motion.div className="fixed inset-0 z-50" role="dialog" aria-modal="true"
      aria-label={product.name}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: dur }}
      onClick={close}>
      <motion.div onClick={e => e.stopPropagation()}
        initial={{ y: 24, scale: 0.97 }} animate={{ y: 0, scale: 1 }}
        exit={{ y: 24, scale: 0.97 }}
        transition={{ duration: dur, ease: [0.16, 1, 0.3, 1] }}>
        {/* image, name, price, VariantPicker, quantity, Add to Bag */}
      </motion.div>
    </motion.div>
  )}
</AnimatePresence>
```

| Rule | Detail |
|---|---|
| Data | ⛔ Renders from the **already-loaded payload**. Zero network requests |
| Scroll lock | `document.body.style.overflow = 'hidden'` while open, restored on close |
| Keyboard | `Esc` closes · focus trap · focus returns to the card that opened it |
| Reduced motion | `useReducedMotion()` → duration `0`. ⛔ Do not hand-roll a media query here |
| Sold out | `stockStatus === 'out_of_stock'` → Add to Bag becomes "Notify me when back" → §11 |
| After adding | Cart drawer opens. ⛔ Do not navigate away |
| Gallery | `gallery[0]` only. ⛔ No full gallery in the popup — it is a quick look, not a product page |

⛔ **No Lenis, no ScrollTrigger anywhere under `/shop`.** Popup motion only.

---

## 7. Cart

### 7.1 The only rule

```ts
// lib/cart.ts
export interface CartItem {
  productId: string;
  variantId: string | null;    // ⛔ explicitly null, never undefined, never ''
  quantity: number;            // ⛔ 1–99, clamped on every write
}
```

⛔ **No price. No name. No image. No variant name. No total.** Storing any of them means a
customer edits one number in devtools and the site agrees with them. Everything displayable
is resolved from the live catalogue on every render.

### 7.2 Store

```tsx
'use client';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

const clamp = (q: number) => Math.max(1, Math.min(99, Math.trunc(q)));

export const useCart = create<Cart>()(
  persist(
    (set) => ({
      items: [],
      add: (item) => set(s => {
        const qty = clamp(item.quantity);
        const i = s.items.findIndex(
          x => x.productId === item.productId && x.variantId === item.variantId
        );
        if (i < 0) return { items: [...s.items, { ...item, quantity: qty }] };
        const items = [...s.items];
        items[i] = { ...items[i], quantity: clamp(items[i].quantity + qty) };
        return { items };
      }),
      setQuantity: (productId, variantId, quantity) => set(s => ({
        items: quantity <= 0
          ? s.items.filter(x => !(x.productId === productId && x.variantId === variantId))
          : s.items.map(x =>
              x.productId === productId && x.variantId === variantId
                ? { ...x, quantity: clamp(quantity) } : x),
      })),
      remove: (productId, variantId) => set(s => ({
        items: s.items.filter(x => !(x.productId === productId && x.variantId === variantId)),
      })),
      clear: () => set({ items: [] }),
      prune: (validKeys: string[]) => set(s => ({
        items: s.items.filter(x => validKeys.includes(`${x.productId}:${x.variantId ?? ''}`)),
      })),
    }),
    { name: 'storefront-cart', skipHydration: true }   // ⛔ required
  )
);
```

**Identity of a line is `productId` + `variantId`.** Two sizes of the same gown are two
lines. ⛔ Merging them is how a customer receives the wrong size.

⛔ `skipHydration: true` — the server has no `localStorage`. Without it you get a hydration
mismatch and a broken first render on every single page load.

⛔ Rehydrate on mount only:
```tsx
useEffect(() => { useCart.persist.rehydrate(); }, []);
```

### 7.3 Hydrate names, prices and variants from the catalogue

```tsx
const catalogue = await getCatalogue();               // server
const items     = useCart(s => s.items);              // client

const lines = items.map(i => {
  const p = catalogue.products.find(x => x.id === i.productId);
  if (!p) return null;                                // ⛔ deleted or deactivated in Ella
  const v = i.variantId ? p.variants.find(x => x.id === i.variantId) : null;
  if (i.variantId && !v) return null;                 // ⛔ that size was removed
  return {
    ...i,
    name: p.name,
    variantName: v?.name ?? null,
    image: mediaUrl(p.image),
    unitPrice: v?.price ?? p.price,                   // ⛔ variant price wins
    lineTotal: (v?.price ?? p.price) * i.quantity,
  };
}).filter(Boolean);

const dropped = items.length - lines.length;
if (dropped > 0) {
  toast.info(dropped === 1
    ? 'An item in your bag is no longer available. We removed it.'
    : `${dropped} items in your bag are no longer available. We removed them.`);
  useCart.getState().prune(
    catalogue.products.flatMap(p =>
      p.variants.length
        ? p.variants.map(v => `${p.id}:${v.id}`)
        : [`${p.id}:`]
    )
  );
}
```

⛔ `dropped > 0` is a **normal** path, not an error. Prices change, products get
deactivated, sizes sell out. ⛔ Never render a blank line and ⛔ never silently change the
total — tell the customer.

### 7.4 Totals

The bag shows an **estimate**: `format(lines.reduce((s, l) => s + l.lineTotal, 0))`.

⛔ **The charged amount is always Ella's**, returned by `POST /api/public/checkout/preview`
(§8.2). If the estimate and Ella's total differ, **Ella's number wins**, and the customer
sees the difference before paying — never after.

⛔ Delivery is never estimated locally. It comes from Ella's `totals.deliveryKobo`.

---

## 8. Checkout — Form, Validation, Authoritative Totals

### 8.1 Order of operations — do not reorder

```
1.  Customer fills and submits the form
2.  YOUR server validates with zod (§8.3)
3.  YOUR server POSTs { items, delivery, sessionId } → Ella /api/public/checkout/preview
4.  Ella re-reads every product and variant, recomputes every total, checks stock,
    applies delivery pricing
5.  Ella returns authoritative totals + a signed previewToken
6.  YOUR server initialises Paystack with Ella's totalKobo (§9.1)
7.  Customer pays on Paystack
8.  Paystack fires the signed webhook to YOUR server (§9.2)
9.  YOUR server verifies the signature → POSTs /api/public/orders (§9.3)
10. YOUR server sends the confirmation email (§9.5)
```

⛔ Step 4 is the entire point. Skip it and someone buys a ₦450,000 gown for ₦1.
⛔ Step 8's **order creation** happens only after payment succeeds. ⛔ A `pending` order is
never created before Paystack initialise — it would flood Ella with abandoned carts.
⛔ Only the webhook fulfils. Not the success page. Not the browser redirect. A customer can
close the tab before the success page loads.

### 8.2 `POST /api/public/checkout/preview` ⛔ to build in Ella

**Auth:** `X-Stockflow-Key`. **Idempotent:** yes, safe to retry.

Request:
```json
{
  "sessionId": "sess_9f3a",
  "currency": "NGN",
  "items": [
    { "productId": "prod_abc123", "variantId": null,   "quantity": 2 },
    { "productId": "prod_def456", "variantId": "var_m", "quantity": 1 }
  ],
  "delivery": { "city": "Lagos", "state": "Lagos", "postcode": "100001" }
}
```

Response `200`:
```jsonc
{
  "ok": true,
  "previewToken": "ptok_eyJ…",        // signed, 15-minute expiry
  "currency": "NGN",
  "lines": [
    { "productId": "prod_abc123", "variantId": null, "name": "Satin Evening Gown",
      "sku": "EG-001", "variantName": null,
      "quantity": 2, "unitPriceKobo": 45000000, "lineTotalKobo": 90000000 },
    { "productId": "prod_def456", "variantId": "var_m", "name": "Lace Midi Dress",
      "sku": "LD-002", "variantName": "Medium",
      "quantity": 1, "unitPriceKobo": 12000000, "lineTotalKobo": 12000000 }
  ],
  "totals": {
    "subtotalKobo":  102000000,
    "taxKobo":          0,
    "deliveryKobo":  500000,
    "discountKobo":      0,
    "totalKobo":    102500000
  },
  "delivery": {
    "feeKobo": 500000,
    "freeAboveKobo": 20000000,       // null = never free
    "leadDays": 2
  }
}
```

Response `409` — stock problem. **Ella's number is absolute:**
```json
{
  "ok": false,
  "error": "INSUFFICIENT_STOCK",
  "unavailable": [
    { "productId": "prod_def456", "variantId": "var_m", "name": "Lace Midi Dress",
      "variantName": "Medium", "requested": 3, "available": 1 }
  ]
}
```
Storefront behaviour: show what is actually available, offer the reduced quantity, **keep
the bag**. ⛔ Never auto-reduce without telling the customer.

Response `404` — a product or variant was deleted or deactivated. Name it, drop it, do not
silently change the total.

Response `401` — bad storefront key. Storefront surfaces a "try again" error. ⛔ Never
continue to payment.

Response `503` — Ella is down. **Fail fast.** ⛔ Never take a payment you cannot verify.

| Rule | Detail |
|---|---|
| Units | ⛔ **All kobo integers.** Never naira, never a float |
| Prices | Ella re-reads live. ⛔ The client's `price` in the request is ignored — there is no price field in the request at all |
| Stock | Checked on `variant.stockQuantity` when `variantId` is set, else `product.stockQuantity` |
| Delivery | Ella applies §12 pricing. ⛔ The storefront never computes it |
| Tax | From the product's `taxId`. `taxKobo: 0` when no tax is configured |
| `previewToken` | HMAC-signed by Ella over the totals, 15-minute expiry. ⛔ Rejects a tampered total at order time |

### 8.3 Form validation (zod, your server)

```ts
// lib/validation.ts
export const checkoutSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email:    z.string().trim().toLowerCase().email().max(200),
  phone:    z.string().trim().min(7).max(24),
  address:  z.string().trim().min(5).max(300),
  city:     z.string().trim().min(2).max(80),
  state:    z.string().trim().min(2).max(80),
  postcode: z.string().trim().max(20).optional().or(z.literal('')),
  notes:    z.string().trim().max(500).optional().or(z.literal('')),
});

export const waitlistSchema = z.object({
  productId: z.string().min(1),
  email:     z.string().trim().toLowerCase().email().max(200),
  name:      z.string().trim().max(120).optional(),
  phone:     z.string().trim().max(24).optional(),
});
```

⛔ Validate **before** any network call. ⛔ Never `z.string().email()` without `.toLowerCase()`
— `Ada@Example.com` and `ada@example.com` become two customers.
⛔ Errors: `aria-invalid` + `aria-describedby`, and the message is text — never colour alone.

### 8.4 Checkout form UI contract

| Element | Rule |
|---|---|
| Layout | Single page. ⛔ No wizard, no multi-step |
| Fields | name, email, phone, address, city, state, postcode (optional), notes (optional) |
| Delivery method | Read-only display from Ella's `delivery.leadDays`. ⛔ The storefront does not offer choices it cannot fulfil |
| Totals panel | Subtotal, delivery, tax, **total**. ⛔ Every figure from `/preview`, never from the cart |
| Loading | Disable the submit button while `/preview` is in flight. ⛔ Double-submit creates two Paystack initialises |
| Retry | Paystack unreachable → show a clear error, **the bag is untouched** |
| Disabled state | Out of stock → submit disabled with the specific reason, not a generic "error" |

---

## 9. Payment, Webhook, And What Gets Recorded

### 9.1 Paystack initialise

```ts
const ref = crypto.randomUUID();              // ⛔ server-generated, unique

const res = await fetch('https://api.paystack.co/transaction/initialize', {
  method: 'POST',
  headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
             'Content-Type': 'application/json' },
  body: JSON.stringify({
    reference: ref,
    amount:    totals.totalKobo,               // ⛔ integer kobo, straight from Ella
    currency:  totals.currency,
    email,
    metadata:  { previewToken: totals.previewToken, sessionId },
    // ⚠️ metadata is size-limited (~500 chars). Names and SKUs ONLY.
  }),
});
const { data } = await res.json();
return Response.json({ authorizationUrl: data.authorization_url, reference: ref });
```

⛔ The amount is Ella's. ⛔ Never recompute. ⛔ Never add delivery here.
⛔ No addresses in `metadata` — the storefront never receives it back.

### 9.2 Webhook — the critical part

```ts
// app/api/webhooks/paystack/route.ts
import { createHmac, timingSafeEqual } from 'node:crypto';

const body = await request.text();               // ⚛️ RAW body, never request.json()
const sig  = request.headers.get('x-paystack-signature');

const expected = createHmac('sha512', process.env.PAYSTACK_SECRET_KEY!)
  .update(body).digest('hex');

const valid = !!sig && sig.length === expected.length &&
  timingSafeEqual(Buffer.from(sig), Buffer.from(expected));

if (!valid) return new Response('invalid signature', { status: 401 });

const event = JSON.parse(body);
if (event.event !== 'charge.success') return new Response('ignored', { status: 200 });

await createOrderInElla({
  previewToken:     event.data.metadata.previewToken,
  sessionId:        event.data.metadata.sessionId,
  orderNumber:      `ord_${event.data.reference.replace(/-/g, '').slice(0, 12)}`,
  paymentReference: event.data.reference,
  amountPaidKobo:   event.data.amount,        // ⛔ Paystack's number, never ours
  paidAt:           event.data.paid_at,
  channel:          event.data.channel,       // 'card' | 'bank' | 'ussd'
});

await sendConfirmationEmail(/* §9.5 */);       // ⛔ never before
return new Response('ok', { status: 200 });
```

⛔ **Three things break this silently:**
1. Use the **raw** body. `await request.json()` destroys the bytes and the hash fails.
2. Algorithm is **SHA512**, not SHA256.
3. `timingSafeEqual`, never `===` — a plain compare leaks the signature through timing.

⛔ If the Ella call fails → return **non-200** so Paystack retries with backoff. A silent
`200` loses the order permanently.
⛔ Record the order **before** sending email. If Resend is down, the sale must still exist.
⛔ Return `200` **fast** after validation.

### 9.3 `POST /api/public/orders` ⛔ to build in Ella

**Auth:** `X-Stockflow-Key`. Called **only** from a verified webhook, after payment succeeded.

Request:
```jsonc
{
  "orderNumber":      "ord_7c2f9a1e4b",   // idempotency key, ⛔ UNIQUE
  "previewToken":     "ptok_eyJ…",        // proves the total was Ella's own
  "paymentReference": "7c2f9a1e-…",       // ⛔ UNIQUE — this is what blocks double-write
  "paymentProvider":  "paystack",
  "channel":          "card",
  "amountPaidKobo":   102500000,          // ⛔ Paystack's figure, not our calculation
  "paidAt":           "2026-10-18T09:12:44Z",
  "currency":         "NGN",
  "sessionId":        "sess_9f3a",
  "customer": {
    "name": "Ada Nwosu", "email": "ada@example.com", "phone": "08012345678",
    "address": "12 Admiralty Way", "city": "Lagos", "state": "Lagos", "postcode": "100001"
  }
}
```

⛔ **Line items are NOT sent.** Ella rebuilds them from `previewToken`. The storefront cannot
add, remove or reprice a line after payment — that is the whole point of the signed token.

Response `201`:
```json
{ "ok": true, "orderNumber": "ord_7c2f9a1e4b", "status": "paid",
  "customerId": "cus_9f2", "paymentId": "pay_441", "totals": { "totalKobo": 102500000 } }
```

Response `200` — **already processed.** Same `orderNumber` or same `paymentReference` seen
before. Returns the existing order, creates nothing.
⛔ This is what makes Paystack's retries safe. A webhook delivered five times creates
exactly one order, one payment, one stock movement, one customer.

**What Ella does inside this one call, in this order:**

```
1.  Dedupe check  → paymentReference already seen? return 200, do nothing
2.  Verify token  → invalid/expired previewToken? 400, create nothing
3.  Verify amount → amountPaidKobo < token.totalKobo?  → see rule below
4.  Upsert customer                      → §10.3
5.  Insert order         status 'paid'   → §10.1
6.  Insert order_items   snapshot names, SKUs, unit prices as PAID
7.  Insert payments row                   → §10.4
8.  Write stock_movements  type 'out', reason 'storefront sale'  → §10.5
9.  Commit everything together (D1: db.batch, ⛔ db.transaction fails on D1)
```

**Amount-mismatch rule — no ambiguity:**

| Condition | Action |
|---|---|
| `amountPaidKobo === token.totalKobo` | Proceed. Normal path |
| `amountPaidKobo > token.totalKobo` | Record the actual amount, flag `amountMismatch = true`, proceed. Client overpaid by a rounding naira |
| `amountPaidKobo < token.totalKobo` | ⛔ **Do not mark paid.** Insert `payments` row `status: 'failed'` with the real amount, set order `status: 'payment_review'`, leave stock untouched, return `200`. Surface it in Ella's dashboard for the client to refund or chase |

⛔ Ella never trusts `amountPaidKobo` from the storefront alone — it is cross-checked
against the signed `previewToken` total.

### 9.4 `GET /api/public/orders/:orderNumber` — optional

For the success page and later customer order history.
⛔ Return only `orderNumber`, `status`, `placedAt`, `totals`, and a coarse item summary
(names + quantities). ⛔ Never return cost price, margin, supplier, or internal notes.
⛔ Rate-limited. Public access is by unguessable `orderNumber` **plus** the email used, or
a signed token from the webhook. ⛔ `orderNumber` alone is not sufficient authorisation.

### 9.5 Success page and email

```ts
// Verify with Paystack for display. ⛔ Fulfils nothing.
const res = await fetch(`https://api.paystack.co/transaction/verify/${ref}`, {
  headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
});
```

Copy: **"Payment received — we're preparing your order."**
⛔ Never "Order confirmed". Only the webhook confirms.

```ts
const resend = new Resend(process.env.RESEND_API_KEY!);
await resend.emails.send({
  from: 'orders@yourdomain.com', to: email,
  subject: `Order ${orderNumber} received`, html,
});
```

⛔ Email is **not** on the critical path. On failure: log it and move on. ⛔ Never retry
inside the webhook — a retry can exceed Paystack's timeout and cause duplicate delivery.
⛔ Clear the cart **after** the redirect, on mount. Never before — a failed redirect would
lose the bag.

---

## 10. What Ella Records — The Data Model

These tables do not exist. Create them. Money is **integer kobo** in every one of them.

### 10.1 `orders`

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | `ord_…` |
| `order_number` | text **UNIQUE** | Human reference, shown to the customer |
| `customer_id` | text FK → customers | |
| `status` | text | `pending` · `paid` · `payment_review` · `fulfilled` · `cancelled` · `refunded` |
| `channel` | text | `storefront` |
| `payment_provider` | text | `paystack` |
| `subtotal_kobo` | integer | |
| `tax_kobo` | integer | |
| `delivery_kobo` | integer | |
| `discount_kobo` | integer | default `0` |
| `total_kobo` | integer | What the customer was charged |
| `currency` | text | `NGN` |
| `session_id` | text | The anonymous storefront session — §13 |
| `notes` | text | Customer note from checkout |
| `amount_mismatch` | boolean | default false — §9.3 |
| `placed_at` | integer ts | |
| `fulfilled_at` | integer ts | null until shipped |

⛔ `total_kobo` is the Paystack figure, not a recomputation. ⛔ Never store the cart.

### 10.2 `order_items`

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `order_id` | text FK → orders | |
| `product_id` | text FK → products | |
| `variant_id` | text FK → product_variants | null when the product has no variants |
| `product_name` | text | ⛔ **Snapshot.** A renamed product must not rewrite history |
| `variant_name` | text | ⛔ Snapshot. `"Medium"` |
| `sku` | text | ⛔ Snapshot |
| `quantity` | integer | |
| `unit_price_kobo` | integer | ⛔ **Snapshot of what was paid**, never the live price |
| `line_total_kobo` | integer | |

⛔ Snapshot every name and price. A price change six months later must not alter a closed
order, and analytics reporting depends on this.

### 10.3 `customers` + `addresses` ⛔ automatic customer recording

The storefront has no accounts. The customer record is created **from the checkout form**,
inside the same `POST /api/public/orders` call that creates the order.

`customers`:

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | `cus_…` |
| `name` | text | |
| `email` | text | **stored lowercase**, used as the primary match key |
| `phone` | text | **stored normalised** — digits only, no `+`, no leading `0`, no `234` prefix |
| `notes` | text | staff-only |
| `first_order_at` | integer ts | set once on create |
| `last_order_at` | integer ts | updated on every order |
| `order_count` | integer | default `1`, incremented |
| `total_spent_kobo` | integer | default `amountPaidKobo`, incremented |

`addresses`:

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `customer_id` | text FK | |
| `line1`, `city`, `state`, `postcode` | text | |
| `is_default` | boolean | exactly one default per customer |
| `created_at` | integer ts | |

**Upsert rule — exactly this order, no guessing:**

```
1. Normalise:  email = email.trim().toLowerCase()
               phone = phone.replace(/\D/g,'').replace(/^0/,'').replace(/^234/,'')

2. Match by email (case-insensitive).
   FOUND  -> same customer. Go to step 4.

3. No email match. Match by normalised phone.
   FOUND  -> same customer. Go to step 4. ⚠️ also set their email if they had none.

4. No match on either. CREATE a new customer + set first_order_at.

5. Update on the existing record:
   name      -> overwrite only if the incoming name is non-empty
   email     -> overwrite only if empty on the record
   phone     -> overwrite only if empty on the record
   ⛔ NEVER overwrite a non-empty field with an empty one

6. Address:
   if the normalised address differs from every address already on file
      -> insert a new addresses row, mark it default, unset the previous default
   else
      -> reuse it, do nothing

7. last_order_at = now;  order_count += 1;  total_spent_kobo += amountPaidKobo
```

| Situation | Result |
|---|---|
| Same email, second order | **One** customer, `order_count = 2` |
| Same email + a new address | **One** customer, two addresses, newest is default |
| Same email + new phone | Phone updated only if it was previously empty |
| Same phone, no email match | Same customer, email filled in |
| Different email, same phone | Phone match wins → same customer |
| Different email **and** different phone | **New** customer. ⛔ Never guess these are the same person |
| Email only, no phone in the record | Email match wins |

⛔ **Email wins over phone** when they disagree about who this is. ⛔ Store `email` unique —
a unique index turns a race between two simultaneous checkouts into a clean error rather
than a duplicate customer.

⛔ The storefront never reads `customers`. It never sees an id before the order. The upsert
is entirely Ella's job inside the order call.

### 10.4 `payments` ⛔ automatic payment recording

Recorded in the same `POST /api/public/orders` call, **after** the order and the customer.

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | `pay_…` |
| `order_id` | text FK → orders | |
| `customer_id` | text FK | denormalised for fast reporting |
| `provider` | text | `paystack` |
| `reference` | text **UNIQUE** | Paystack's reference. ⛔ This index is the double-charge guard |
| `amount_kobo` | integer | ⛔ **Paystack's `amount`, never the calculated total** |
| `currency` | text | `NGN` |
| `status` | text | `succeeded` · `failed` · `refunded` |
| `channel` | text | `card` · `bank` · `ussd` · `qr` |
| `paid_at` | integer ts | Paystack's `paid_at`, not `now()` |
| `raw_payload` | text | JSON of the Paystack event, for disputes and reconciliation |

| Rule | Detail |
|---|---|
| One row per successful charge | ⛔ One order can have many payment rows over its life (a retry, a partial, a refund). It can never have **two `succeeded` rows for the same reference** |
| Insert order | Order first, then payment. ⛔ A payment row must never point at a missing order |
| Dedup | ⛔ `UNIQUE(reference)`. A duplicate insert throws → the handler catches it and returns the existing order with `200` |
| Amount | ⛔ Always Paystack's. If it disagrees with the order total, `amountMismatch` is set on the order |
| Refund | Later phase. Writes `status: 'refunded'` **and** a stock movement of `type: 'return'`. ⛔ Never deletes the payment row |

### 10.5 `stock_movements` — the side effect that makes it real

The existing table. Written by the same order call:

| Column | Value |
|---|---|
| `productId` | the ordered product |
| `variantId` | the ordered variant, or null |
| `type` | `'out'` |
| `quantity` | **negative**, `-(quantity ordered)` |
| `stockBefore` / `stockAfter` | Ella reads current stock inside the same batch |
| `reason` | `'storefront sale'` |
| `reference` | the `orderNumber` — ⛔ lets you find the sale in the movement history |
| `createdAt` | now |

⛔ **Stock is reduced exactly once per order, inside the same batch as the order insert.**
⛔ On a duplicate webhook the dedupe check returns before any movement is written.

⛔ Never let the storefront write a stock movement directly. Only an order may move stock.

### 10.6 `waitlist`

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `product_id` | text FK | |
| `email` | text | lowercased |
| `name`, `phone` | text | optional |
| `created_at` | integer ts | |

`UNIQUE(product_id, email)` — idempotent. ⛔ If the customer later buys, the row stays; it
is a marketing list, not an order.

---

## 11. Waitlist — "Notify Me When It's Back"

**Ella endpoint to build — `POST /api/public/waitlist`**, auth `X-Stockflow-Key`.

```json
{ "productId": "prod_abc123", "email": "ada@example.com",
  "name": "Ada Nwosu", "phone": "08012345678" }
```
→ `201 { "ok": true }` · `200` if already on the list · `404` if the product is unknown.

UI contract:

- Appears only when `stockStatus === 'out_of_stock'` — on the card, on the product page,
  and in the quick-view popup where it replaces Add to Bag.
- ⛔ A quiet inline form. One required field (email), name and phone optional and collapsed.
- ⛔ No modal. ⛔ No page navigation. Inline success message, focus moved to it,
  `aria-live="polite"`.
- ⛔ It must work with JavaScript alone — a customer on a slow connection must not lose the
  form.

---

## 12. `GET /api/public/settings` ⛔ to build in Ella

The storefront needs store-wide facts it must not guess. Delivery rules in particular have
**nowhere to live today** — the `settings` table has no delivery field at all, so the client
has no answer to "what do I charge for delivery?" on day one.

Response:
```jsonc
{
  "businessName": "Ella",
  "currency": "NGN",
  "supportEmail": "hello@yourstore.com",
  "supportPhone": "08012345678",
  "delivery": {
    "feeKobo": 500000,              // flat fee, 0 = free always
    "freeAboveKobo": 20000000,      // null = never free
    "leadDays": 2,
    "areas": ["Lagos", "Abuja"]     // null = ships nationwide
  },
  "returns": { "windowDays": 7, "policyUrl": "/returns" },
  "social": { "instagram": "…", "facebook": "…" }
}
```

**Add these columns to Ella's `settings` table:** `delivery_fee_kobo`, `free_delivery_above_kobo`,
`delivery_lead_days`, `delivery_areas` (JSON), `support_email`, `support_phone`.

**Delivery pricing rule — Ella applies it in `/preview`, the storefront never does:**

```
if freeAboveKobo is set AND subtotalKobo >= freeAboveKobo  ->  deliveryKobo = 0
else                                                       ->  deliveryKobo = feeKobo
```

⛔ If `delivery.areas` is a non-null array and the customer's `state` is not in it, `/preview`
returns `403 { error: 'OUT_OF_DELIVERY_AREA', state }` and the storefront says
"Sorry, we don't deliver to {state} yet." ⛔ Never charge for a delivery you cannot make.

⛔ `businessName` and `currency` also arrive inside the catalogue payload (§3.1). Both
sources must agree; `/settings` is the authority and is fetched separately so editing a
delivery fee does not invalidate the catalogue cache.

---

## 13. "Understanding the User" — Without Accounts

⛔ **The storefront has no login, no password, no customer table of its own.** Identity
belongs to Ella. A password-reset flow on a storefront is a support burden with no upside.

Three layers, all free:

| Layer | Mechanism | What it buys |
|---|---|---|
| **Session** | `sessionId` in `localStorage`, generated once on first visit, sent on `/preview` and `/orders`. Stored on `orders.session_id` | Repeat visitors become recognisable; an abandoned bag can later be tied to a person |
| **Cart** | Persisted bag survives reload and browser close | Intent, and how long it sat there |
| **Identity** | name + email + phone + address from the checkout form, upserted into Ella's `customers` (§10.3) | From the first order you know who they are, where to deliver, and how to reach them |

```ts
// lib/session.ts — generated once, never sent anywhere except Ella
export function getSessionId(): string {
  const KEY = 'storefront-session';
  let id = localStorage.getItem(KEY);
  if (!id) {
    id = `sess_${crypto.randomUUID()}`;
    localStorage.setItem(KEY, id);
  }
  return id;
}
```

⛔ Never fingerprint. ⛔ Never track across sites. ⛔ No third-party pixels without consent.
⛔ `sessionId` is random and carries no personal data. Clear it with the cart after a
successful order.

**Later, not now:** magic-link sign-in so a customer can see past orders. It still lives in
Ella — the storefront only ever holds the link token.

---

## 14. Publishing Without Redeploying — The Whole Point

This already works. **No storefront change is ever needed.**

```
Staff uploads a photo in Ella
  → POST /api/media/upload  (productId, visibility=public, files[])
  → product_media row created, position auto-increments to the end
  → status 'ready', url '/api/media/file/<id>'
        ↓
Storefront next fetches GET /api/public/products (≤60s later)
  → new media already in product.gallery, in position order
  → image[0] remains the primary photo
        ↓
Customer sees the new photo
```

| Staff action in Ella | Storefront effect | Code change |
|---|---|---|
| Upload a new photo | Appears in that product's gallery, at the end | ⛔ none |
| Drag to reorder in Media | `gallery[0]` = new primary photo | ⛔ none |
| Change a price | New price in the grid within 60 s | ⛔ none |
| Add a size in a variant | Appears in the picker within 60 s | ⛔ none |
| Set `stockMin` | `stockStatus` flips to `low_stock` | ⛔ none |
| Set a product inactive | Vanishes from the shop within 60 s | ⛔ none |
| Delete to Trash | Photo 404s → gallery skips it, placeholder if empty | ⛔ none |
| Mark media **private** | 404s on the storefront immediately | ⛔ none |
| Add a product | Appears in the grid within 60 s | ⛔ none |

⛔ `visibility` is a **safety boundary**, not a preference. `private` = internal reference
(fabric weave, zip type, label). Those bytes are refused by `GET /api/media/file/:id`.
⛔ Never build a "promote to public" path in the storefront.
⛔ `stale-if-error`: if Ella is down, the last good catalogue keeps serving. Browsing must
never hard-fail. **Checkout still fails fast** — never take a payment you cannot verify.
⛔ Grid `stockStatus` is advisory. `POST /preview` returning `409` is the authority.

---

## 15. Environment

```bash
# ── Server only. ⛔ Never NEXT_PUBLIC_ ──────────────────────────
STOCKFLOW_API_URL=https://ella.pages.dev
STOCKFLOW_API_KEY=sk_store_…        # write key for /orders /confirm /waitlist
PAYSTACK_SECRET_KEY=sk_live_…
RESEND_API_KEY=re_…

# ── Safe in the browser ─────────────────────────────────────────
NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY=pk_live_…
NEXT_PUBLIC_SITE_URL=https://yourstore.com
STOCKFLOW_PUBLIC_URL=https://ella.pages.dev   # image src prefix
```

⛔ Any secret with `NEXT_PUBLIC_` is visible in devtools to every visitor. A leaked
`PAYSTACK_SECRET_KEY` means someone issues refunds from your client's account. A leaked
`STOCKFLOW_API_KEY` means anyone can forge paid orders.
⛔ `.env.local` in `.gitignore`. Verify before the first commit.

**On Ella:** `STOREFRONT_ORIGINS=https://yourstore.com` (§1.1) and a `STOCKFLOW_PUBLIC_WRITE_KEY`.

**Every storefront gets its own key.** Onboarding client #2 must not break client #1.

---

## 16. Failure Handling

| What breaks | Do this |
|---|---|
| Ella down, browsing | Serve last good catalogue. `stale-if-error` |
| Ella down at checkout | ⛔ Fail fast. **Never** take a payment you cannot verify |
| `409` insufficient stock | Show what is available, offer the reduced quantity, keep the bag |
| `403` out of delivery area | "We don't deliver to {state} yet." Disable submit |
| `404` product gone at checkout | Name it, drop it, do not silently change the total |
| `401` bad storefront key | Surface "try again". ⛔ Never continue to payment |
| Paystack unreachable | Clear error, **do not lose the bag** |
| Invalid webhook signature | `401`, process nothing |
| Duplicate webhook | Ella dedupes on `paymentReference` → `200` fast, nothing written |
| Ella down when webhook fires | Return **non-200** so Paystack retries |
| Underpayment (§9.3) | Order → `payment_review`, stock untouched, surfaced in Ella |
| Resend down | Log, move on. The order is already recorded |
| `image` is `null` | Placeholder tile. ⛔ Never assume an image exists |
| Gallery empty | Fall back to `image`, then placeholder |
| Variant list empty | Picker hidden; cart stores `variantId: null` |
| Variant removed from Ella | Line dropped on hydrate, customer told |
| Video will not play | Poster fallback. ⛔ It is mp4/webm, not HLS |
| Media 404s (trashed/private) | Skip that gallery slot and re-render |

---

## 17. Mobile + Accessibility

⛔ **Mobile first.** This audience is on phones and slow data.
- Tap targets ≥ 44 px. Sticky "Add to Bag". Sheet-style cart, not a desktop dropdown.
- ⛔ No horizontal scroll at 360 px. Test it.
- `sizes` set on every `next/image`; `loading="lazy"` below the fold, priority on the hero only.

Accessibility:
- Quick view and cart drawer: focus trap, `Esc`, focus restored to the trigger
- Gallery thumbnails are real `<button>`s with `aria-label`
- Variant buttons use `aria-pressed`; disabled sizes stay visible with `line-through`
- Form errors: `aria-invalid` + `aria-describedby`, text not colour alone
- Every image has real `alt` — the product name is the fallback
- `aria-live="polite"` on the result count and on the waitlist success message
- ⛔ Honour `prefers-reduced-motion`: `Lenis`/`ScrollTrigger` landing page only,
  `useReducedMotion()` on the shop

---

## 18. Definition Of Done

**Contracts wired**
- [ ] CORS verified from the real storefront origin (`curl` shows the header)
- [ ] `GET /api/public/products` returns `variants` and `stockStatus`
- [ ] `GET /api/public/settings` returns delivery config
- [ ] Every write route requires `X-Stockflow-Key`; GET routes require nothing
- [ ] `mediaUrl()` prefixes every image — ⛔ zero relative URLs reach `<img src>`

**Catalogue**
- [ ] Consumed on the server, `revalidate: 60`, `stale-if-error` fallback
- [ ] Search, category, price, in-stock toggle, sort — all in the URL
- [ ] Grid, card, quick view render from the single payload, zero extra requests
- [ ] `image: null` and `gallery: []` both render a placeholder
- [ ] Video plays as plain `<video>`. ⛔ No hls.js anywhere

**Variants**
- [ ] Variant picker renders only when `hasVariants`; ⛔ never a default selection
- [ ] Out-of-stock sizes visible but `disabled`
- [ ] Selecting a size changes the displayed price
- [ ] Cart line identity is `productId` + `variantId`; two sizes = two lines
- [ ] ⛔ No stock number ever reaches the storefront

**Sold-out**
- [ ] `out_of_stock` → badge, disabled Add to Bag, waitlist form
- [ ] ⛔ The product still renders and still links — never hidden, never a 404
- [ ] `low_stock` → "Only a few left", no number

**Cart**
- [ ] Persists across reload. `skipHydration: true` + manual `rehydrate()`
- [ ] Stores `productId`, `variantId`, `quantity` **only**
- [ ] Names, images, variant names, prices resolved live from the catalogue
- [ ] Prunes deleted products and removed sizes, and tells the customer
- [ ] Estimate shown; ⛔ charged amount always from `/preview`

**Checkout**
- [ ] `zod` validates before any network call; email lowercased
- [ ] `/preview` before Paystack initialise; Ella's totals are authoritative
- [ ] `409` / `403` / `404` / `401` each handled with a specific, human message
- [ ] Delivery comes from Ella. ⛔ Never computed locally

**Payment**
- [ ] Paystack amount is an **integer kobo** from Ella, never recomputed
- [ ] Webhook: raw body, HMAC **SHA512**, `timingSafeEqual`. Invalid → `401`
- [ ] Ella call failure → **non-200** so Paystack retries

**What Ella records**
- [ ] One `orders` row, idempotent on `orderNumber` **and** `paymentReference`
- [ ] `order_items` snapshot names, SKUs and prices as paid
- [ ] ⛔ **Customer auto-created or matched** — one customer per email, phone as fallback
- [ ] Repeat order increments `order_count` and `total_spent_kobo`, never duplicates
- [ ] ⛔ **One `payments` row**, `UNIQUE(reference)`, amount = Paystack's figure
- [ ] Stock reduced exactly once, same batch, with `reference = orderNumber`
- [ ] Underpayment → `payment_review`, stock untouched
- [ ] Order recorded **before** email. Email failure never blocks the sale
- [ ] Success page says "Payment received", ⛔ never "Order confirmed"

**Publishing**
- [ ] Staff upload in Ella → photo in the storefront gallery within 60 s, no redeploy
- [ ] Reorder in Ella → new `gallery[0]` is the primary photo
- [ ] Price change, new variant, `stockMin` change all reach the site within 60 s
- [ ] `isActive: false` removes the product within 60 s
- [ ] Private/trashed media 404s and is skipped

**Security**
- [ ] All four secrets server-only, ⛔ zero `NEXT_PUBLIC_` prefixes
- [ ] One storefront key per tenant; client #2's key does not affect client #1
- [ ] `.env.local` gitignored
- [ ] No price, name or stock trusted from the browser

**Quality**
- [ ] Works at 360 px with no horizontal scroll
- [ ] Quick view: Esc, focus trap, focus restore, reduced motion
- [ ] Every image has real alt text
- [ ] No scroll animation anywhere under `/shop`

---

## 19. Build Order

| # | Task | Blocked by |
|---|---|---|
| 1 | Scaffold, stack, env, `lib/stockflow.ts`, `lib/money.ts`, `lib/types.ts`, `lib/session.ts` | — |
| 2 | `getCatalogue()` + `getSettings()` + `mediaUrl()` + `CatalogueShell` | 1 |
| 3 | Shop page: grid, cards, facets, filters, sort, sold-out state | 2 |
| 4 | Product detail + gallery + video + variant picker + waitlist | 3 |
| 5 | Quick-view popup | 4 |
| 6 | Cart store + bag page + cart drawer | 4 |
| 7 | Checkout form + zod + totals panel | 6 |
| 8 | `/preview` call + `409`/`403`/`404`/`401` handling | 7 — ⛔ needs §8.2 |
| 9 | Paystack initialise | 8 |
| 10 | Webhook + signature verification | 9 |
| 11 | `POST /orders` call | 10 — ⛔ needs §9.3 |
| 12 | Success page + Resend email | 11 |
| 13 | Waitlist endpoint + form | 4 — ⛔ needs §11 |
| 14 | Reduced motion, a11y, error-state pass | all |

⛔ Steps 1–7 need **nothing** from anyone. Build them now.
⛔ Steps 8, 11, 13 need Ella's endpoints. **Stub them with the exact JSON in §8.2, §9.3 and
§11** so the storefront finishes first and Ella drops in with no storefront edit.
⛔ CORS (§1.1) and write auth (§1.2) must be live before any browser test passes.

---

## 20. Appendix — The Patterns To Copy

Every new page or component reuses these. ⛔ Never write a second version.

**Data**
```ts
export const getCatalogue  = () => sfGet<Catalogue>('/api/public/products');
export const getSettings   = () => sfGet<Settings>('/api/public/settings');
export const previewOrder  = (body: PreviewRequest) => sfPost<PreviewResponse>('/api/public/checkout/preview', body);
export const createOrder   = (body: OrderRequest)    => sfPost<OrderResponse>('/api/public/orders', body);
export const joinWaitlist  = (body: WaitlistRequest) => sfPost<{ ok: true }>('/api/public/waitlist', body);
```
Every one goes through `sfGet` / `sfPost`, which attach `X-Stockflow-Key`, never cache writes,
and throw `StockflowError(status, body)` on non-2xx.

**Money**
```ts
format(fromKobo(totals.totalKobo))   // ⛔ display
toKobo(price)                        // ⛔ estimates only, never a charge
```

**Images**
```tsx
<Image src={mediaUrl(p.image) ?? PLACEHOLDER} alt={p.name} />
```

**Currency**
```ts
format(price, catalogue.currency)    // ⛔ never hardcode 'NGN' in a component
```

**Business name**
```ts
settings.businessName                // ⛔ never hardcode a business name anywhere
```

**A null-tolerant field**
```tsx
{p.category && <span className="text-sm text-muted-foreground">{p.category}</span>}
{p.description?.trim() || <p className="text-muted-foreground">Details on request.</p>}
```
⛔ Never render `{p.category}` bare. ⛔ Never render the string "null".