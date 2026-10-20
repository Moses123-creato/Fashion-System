# Storefront Architecture — Build Document

**For:** the agent building the storefront
**Created:** 2026-10-07
**Status:** DECIDED. Build from this document.
**Read time:** ~15 minutes before you start

> This document covers **the storefront only**. How Stockflow is built is somebody else's
> problem. You consume Stockflow through the API described in §6. You never touch its
> database, never migrate it, never write to it except the two documented endpoints.

---

## 1. What You Are Building

A customer-facing online clothing store:

- Shows products with photos and video
- Takes payment through Paystack
- Sends each paid order to Stockflow for recording
- Emails the customer a confirmation
- Has a landing page with cinematic scroll animation
- Has a shop with a product quick-view popup

**You are building one storefront per client.** The same code, configured differently.

---

## 2. The Five Rules

⚠️ Violating any of these produces a bug that is hard to find later.

### Rule 1 — Stockflow is the source of truth

Products, prices, stock, customers, orders. You display them. You never own them.

⚠️ Never hardcode a product. Never cache a price as truth. Never invent a price.

### Rule 2 — Your storefront has no database

No Postgres. No SQLite. No ORM. Not even a JSON file that acts like one.

What you store locally and why is in §7. Everything else comes from Stockflow.

### Rule 3 — Never trust the browser

The cart holds SKU and quantity. **Prices, totals and stock are always recalculated on
the server.** A customer can edit anything in their own browser; assume they will.

### Rule 4 — Secrets are server-only

Any env var without `NEXT_PUBLIC_` stays on the server. Anything **with** `NEXT_PUBLIC_`
ships to every visitor in the JavaScript bundle, visible in devtools.

### Rule 5 — The webhook is the only fulfilment trigger

Not the success page. Not the browser redirect. **Only the signed webhook.** A customer
can close their browser before the success page loads, and a redirect can be faked.

---

## 3. Stack

### 3.1 Install

```bash
npx create-next-app@latest my-store --ts --tailwind --app --eslint --src-dir --use-npm
cd my-store

npx shadcn@latest init

npm i zod react-hook-form @hookform/resolvers zustand
npm i gsap @gsap/react lenis motion
npm i resend

npm run dev
```

### 3.2 What each package is for

| Package | Purpose |
|---|---|
| `zod` | Validate anything crossing a boundary — checkout payload, API responses |
| `react-hook-form` + `@hookform/resolvers` | Checkout form |
| `zustand` | Cart state |
| `gsap` + `@gsap/react` | **Landing page** scroll animation |
| `lenis` | Smooth scroll, paired with GSAP |
| `motion` | **Shop** product popup, page transitions |
| `resend` | Transactional email |

### 3.3 Deliberately not installed

| Package | Why |
|---|---|
| `pg` / `drizzle-orm` / `drizzle-kit` | You have no database. Rule 2 |
| `better-auth` | Customer identity belongs in Stockflow |
| `@react-email/components` | Plain HTML email templates are simpler to debug |
| Paystack SDK | ⚠️ **Use `fetch`.** The REST API is one POST and one GET. No SDK needed |

⚠️ `gsap`'s ScrollTrigger is **free**. GSAP "Club" plugins are paid — do not import them.

---

## 4. Project Structure

```
src/
├── app/
│   ├── layout.tsx              # fonts, metadata
│   ├── page.tsx                # LANDING PAGE (GSAP + Lenis)
│   ├── shop/
│   │   ├── page.tsx            # product grid
│   │   └── [sku]/page.tsx      # product detail + media gallery
│   ├── checkout/
│   │   ├── page.tsx            # form (react-hook-form + zod)
│   │   └── success/page.tsx    # display only, not fulfilment
│   └── api/
│       ├── webhooks/paystack/route.ts   # THE fulfilment trigger
│       └── orders/route.ts              # proxy to Stockflow if needed
├── components/
│   ├── landing/                # animated hero, sections
│   ├── product/                # card, gallery, popup (Motion)
│   ├── checkout/               # form fields
│   └── ui/                     # shadcn
├── lib/
│   ├── stockflow.ts            # API client (§6)
│   ├── paystack.ts             # payment calls
│   ├── resend.ts               # email
│   ├── cart.ts                 # zustand store (§7)
│   └── validation.ts           # zod schemas
├── types/                      # shared types (§6)
└── store/                      # zustand
```

⚠️ `src/app` is the App Router. `--src-dir` was chosen deliberately.

---

## 5. Routes

| Route | Rendering | Purpose |
|---|---|---|
| `/` | Server + client | Landing. Hero animation, featured products |
| `/shop` | **Server** | Product grid from Stockflow |
| `/shop/[sku]` | **Server** | Product detail, media gallery |
| `/checkout` | Client | Cart + form |
| `/checkout/success` | **Server** | Receipt. ⚠️ Display only |
| `/api/webhooks/paystack` | Route handler | ⚠️ Fulfilment |

⚠️ Shop and product pages render on the **server** so search engines see real content and
the first paint does not wait on JavaScript.

---

## 6. Talking To Stockflow

### 6.1 Client

All Stockflow calls live in `src/lib/stockflow.ts`. Nothing else calls it directly.

```ts
// src/lib/stockflow.ts
const BASE = process.env.STOCKFLOW_API_URL!;   // server only

async function sfFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'X-Stockflow-Key': process.env.STOCKFLOW_API_KEY!,  // never NEXT_PUBLIC_
      'Content-Type': 'application/json',
      ...init?.headers,
    },
    cache: 'no-store',
  });
  if (!res.ok) throw new StockflowError(res.status, await res.text());
  return res.json();
}
```

### 6.2 Products

```ts
export const getProducts = () => sfFetch<Product[]>('/api/public/products');
export const getProduct = (sku: string) =>
  sfFetch<Product>(`/api/public/products/${encodeURIComponent(sku)}`);
```

⚠️ **Only finished goods are returned.** Stockflow filters raw materials out — they are
components, not products for sale. If you receive a raw material, that is a bug to report,
not something to display.

### 6.3 Types

```ts
export interface ProductMedia {
  kind: 'image' | 'video';
  url: string;        // image, or HLS .m3u8 for video
  position: number;
}

export interface Product {
  sku: string;
  name: string;
  description: string;
  sellingPrice: number;      // minor units (kobo) — integer
  currency: string;          // 'NGN'
  stockQuantity: number;
  inStock: boolean;
  categoryName: string | null;
  imageUrl: string | null;   // primary image, may be null
  media: ProductMedia[];
}
```

⚠️ **Prices are integers in minor units.** ₦45,000 is `45000`, not `45000.50`.
⚠️ Format for display only, at the edge: `Intl.NumberFormat`.

⚠️ **`imageUrl` can be null.** Always render a placeholder. Never assume an image exists.

### 6.4 Media

- **Images** — `<img src={url}>`, use `next/image`
- **Video** — `url` is an HLS `.m3u8`. ⚠️ `<video src>` **cannot play HLS** in Chrome or
  Safari desktop. Use `hls.js`, or a player that handles it.

```bash
npm i hls.js
```

⚠️ This trips people up. `<video src="...m3u8">` silently fails outside Safari.

### 6.5 Caching

```ts
export const revalidate = 60;
export default async function ProductPage() {
  const products = await getProducts();  // next: { revalidate }
}
```

⚠️ **Use `stale-if-error`.** If Stockflow is down, serve the last good catalogue rather
than an error page. Browsing must survive an outage.

⚠️ **Stock is never cached for a purchase decision.** Re-fetch live at checkout.

---

## 7. Cart (Zustand)

```ts
// src/lib/cart.ts
interface CartItem { sku: string; quantity: number }
```

**Only SKU and quantity.** ⚠️ No price, no name, no image. All of that is display data
fetched from Stockflow. A stored price is a lie waiting to be edited in devtools.

```ts
export const useCart = create<Cart>()(
  persist(
    (set) => ({
      items: [],
      add: (sku, qty) => set(/* … */),
      remove: (sku) => set(/* … */),
      clear: () => set({ items: [] }),
    }),
    { name: 'storefront-cart' }
  )
);
```

⚠️ `persist` requires `skipHydration: true` or you will get a hydration mismatch — the
server has no `localStorage`.

---

## 8. Checkout

### 8.1 Order of operations — do not reorder

```
1. Client POSTs { items: [{sku, quantity}] } to YOUR server route
2. Server re-fetches every SKU from Stockflow          ← Rule 3
3. Server recalculates every total                     ← never trust the client
4. Server checks stock is sufficient
5. Server creates the order in Stockflow (status pending)
6. Server initialises Paystack with the server total
7. Server returns authorization_url
8. Browser redirects to Paystack
```

⚠️ Steps 2–4 are the whole point. Skip them and someone buys a ₦4.5m gown for ₦1.

### 8.2 Validation

```ts
// src/lib/validation.ts
export const checkoutSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2),
  phone: z.string().min(7),
  address: z.string().min(5),
  city: z.string().min(2),
  state: z.string().min(2),
});
```

### 8.3 Paystack initialise

```ts
const ref = `ord_${crypto.randomUUID()}`;   // server-side, unique

const res = await fetch('https://api.paystack.co/transaction/initialize', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    reference: ref,
    // ⚠️ integer kobo — never a float
    amount: totalKobo,
    email,
    // ⚠️ metadata is size-limited. SKUs and quantities only.
    metadata: { items: [{ sku, quantity }], ref },
  }),
});
```

⚠️ **Amount must be an integer.** `45000.00` in JavaScript becomes `45000`, but a float
like `0.1 + 0.2` will not. Round explicitly.

⚠️ **Metadata is small.** Do not put addresses or descriptions in it. Rebuild the full
order from Stockflow on the webhook.

---

## 9. Webhook — The Critical Part

`src/app/api/webhooks/paystack/route.ts`

### 9.1 Verify the signature — always

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

const secret = process.env.PAYSTACK_SECRET_KEY!;
const body = await request.text();               // ⚠️ RAW body
const signature = request.headers.get('x-paystack-signature');

const expected = createHmac('sha512', secret).update(body).digest('hex');

const valid =
  signature &&
  signature.length === expected.length &&
  timingSafeEqual(Buffer.from(signature), Buffer.from(expected));

if (!valid) return new Response('invalid signature', { status: 401 });
```

⚠️ **Three things will silently break this if you get them wrong:**

1. Must use the **raw** body — `await request.json()` destroys the bytes and the hash fails
2. Algorithm is **SHA512**, not SHA256
3. Use `timingSafeEqual` — a plain `===` leaks the signature through timing

⚠️ **Without this check anyone can POST a fake "payment succeeded" and get goods for free.**

### 9.2 Handle the event

```ts
const event = JSON.parse(body);

if (event.event !== 'charge.success') {
  return new Response('ignored', { status: 200 });   // 200, not an error
}

const ref = event.data.reference;
const email = event.data.customer.email;
const amount = event.data.amount;                     // kobo

// POST to Stockflow. Stockflow dedupes on this reference — a duplicate webhook
// returns success without creating a second order.
await postOrderToStockflow({ … });

// Then send email. Never before.
await sendConfirmation(…);

return new Response('ok', { status: 200 });
```

⚠️ **Order matters.** Record the order first, email second. If Resend is down, the sale
must still exist.

⚠️ **If the Stockflow call fails, return non-200.** Paystack retries with backoff. A
silent `200` loses the order permanently.

⚠️ Return `200` **fast** after validation. Do heavy work after responding where you can.

### 9.3 Order payload

```ts
{
  idempotencyKey: ref,
  paymentReference: ref,
  channel: 'storefront',
  paymentProvider: 'paystack',
  amountPaid: amount,          // from Paystack, not from your cart
  currency: 'NGN',
  customer: { name, email, phone, address },
  items: [{ sku, quantity, unitPrice }],
}
```

⚠️ `amountPaid` comes from **Paystack's webhook**, not from your calculation. If they
differ, Paystack's number is the truth.

---

## 10. Success Page

```ts
export default async function SuccessPage({ searchParams }) {
  const ref = searchParams.get('reference');
  const res = await fetch(`https://api.paystack.co/transaction/verify/${ref}`, {
    headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
  });
  const { data } = await res.json();
  // display only
}
```

⚠️ **This page fulfils nothing.** It is a receipt for the customer's eyes. The customer
can close their browser before it loads and the order is still processed — by the webhook.

⚠️ Say "Payment received — we're preparing your order", not "Order confirmed". Only the
webhook confirms.

---

## 11. Email (Resend)

```ts
import { Resend } from 'resend';
const resend = new Resend(process.env.RESEND_API_KEY);   // server only
```

⚠️ **`RESEND_API_KEY` has no `NEXT_PUBLIC_` prefix.** With one, the key ships to every
visitor and anyone can send email as you.

### Plain HTML, not React Email

```ts
await resend.emails.send({
  from: 'orders@yourdomain.com',
  to: customer.email,
  subject: `Order ${ref} received`,
  html: `<h1>Thank you</h1><p>…</p>`,
});
```

⚠️ **Email is not on the critical path.** If it fails, log it and move on. ⚠️ Retrying
inside the webhook can exceed Paystack's timeout and cause duplicate delivery. Use a
queue or a retry job.

---

## 12. Animation

### 12.1 Landing page — GSAP + Lenis

```ts
'use client';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

useEffect(() => {
  const lenis = new Lenis({ duration: 1.1 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));

  // reveal sections as they enter
  gsap.utils.toArray('[data-reveal]').forEach((el) => {
    gsap.from(el, {
      y: 40, opacity: 0, duration: 0.8, ease: 'power2.out',
      scrollTrigger: { trigger: el, start: 'top 85%' },
    });
  });

  return () => { lenis.destroy(); gsap.ticker.kill(); };
}, []);
```

⚠️ **Always clean up in the return.** Unregistered ScrollTriggers accumulate and the
page gets slower with every navigation.

⚠️ Respect `prefers-reduced-motion`. Disable Lenis and ScrollTrigger for users who ask
for it.

### 12.2 Shop — Motion, for the popup only

⚠️ **The shop has no scroll animation.** No Lenis, no ScrollTrigger on product pages.
Motion handles the quick-view popup only.

```tsx
<motion.div
  initial={{ opacity: 0, scale: 0.95 }}
  animate={{ opacity: 1, scale: 1 }}
  exit={{ opacity: 0, scale: 0.95 }}
  transition={{ duration: 0.2 }}
>
```

⚠️ Add `prefers-reduced-motion` handling here too.

---

## 13. Environment Variables

```bash
# .env.local — NEVER COMMITTED

# ── Server only. No NEXT_PUBLIC_ prefix. ──────────────
STOCKFLOW_API_URL=https://…
STOCKFLOW_API_KEY=…
PAYSTACK_SECRET_KEY=sk_live_…
RESEND_API_KEY=re_…

# ── Safe for the browser. ──────────────────────────────
NEXT_PUBLIC_SITE_URL=https://yourstore.com
NEXT_PUBLIC_MEDIA_BASE_URL=          # optional, custom media domain
```

⚠️ **If any secret starts with `NEXT_PUBLIC_`, it is public.** A leaked Paystack key
means someone can charge refunds. A leaked Resend key means anyone can send email as you.

⚠️ `.env.local` must be in `.gitignore`. Verify before the first commit.

---

## 14. Failure Handling

| What breaks | Do this |
|---|---|
| Stockflow down, browsing | Serve cached catalogue. `stale-if-error` |
| Stockflow down at checkout | ❌ **Fail fast.** Never take payment you cannot verify |
| Paystack unreachable | Show a clear error. Do not lose the cart |
| Webhook signature invalid | `401`. Never process |
| Duplicate webhook | Stockflow dedupes. Return `200` fast |
| Stockflow down when webhook fires | Return **non-200** so Paystack retries |
| Resend down | Log and move on. The order is already recorded |
| Product has no image | Placeholder. ⚠️ Never assume `imageUrl` exists |
| Video fails to play | Fallback poster image. ⚠️ HLS is not `<video src>` |
| Out of stock at payment | Stockflow rejects. Show a clear message, offer refund |

---

## 15. Build Order

Follow this. It is ordered to avoid rework.

| # | Step | Depends on |
|---|---|---|
| 1 | Scaffold, shadcn, stack, env vars | — |
| 2 | `lib/stockflow.ts` + types | 1 |
| 3 | Shop page + product grid | 2 |
| 4 | Product detail + media gallery | 3 |
| 5 | Landing page + GSAP/Lenis animation | 1 |
| 6 | Product popup (Motion) | 4 |
| 7 | Cart (Zustand + persist) | 4 |
| 8 | Checkout form (react-hook-form + zod) | 7 |
| 9 | Server recalculation + Paystack initialise | 8 |
| 10 | Webhook + signature verification | 9 |
| 11 | Stockflow order POST | 10 |
| 12 | Resend confirmation | 11 |
| 13 | Success page | 10 |
| 14 | Caching, error states, reduced motion | all |

⚠️ **Steps 1–8 need nothing from anyone.** Build them immediately.

⚠️ **Steps 9–12 are a chain.** Do not start step 9 until Stockflow can receive orders, or
you will take money that goes nowhere.

---

## 16. Definition Of Done

**Catalogue**
- [ ] Shop and product pages render live Stockflow data
- [ ] Cached with `stale-if-error` — works when Stockflow is down
- [ ] Gallery handles images and HLS video
- [ ] Missing images fall back to a placeholder

**Cart & checkout**
- [ ] Cart persists across reload, holds SKU + quantity only
- [ ] Totals recalculated server-side
- [ ] Stock checked live, not from cache
- [ ] Form validated with zod
- [ ] Paystack amount is an integer in kobo

**Payment**
- [ ] Webhook verifies HMAC SHA512 on the **raw** body with `timingSafeEqual`
- [ ] Invalid signature → `401`
- [ ] Duplicate webhook creates no second order
- [ ] Stockflow failure → non-200, so Paystack retries
- [ ] Email failure never blocks order recording

**Security**
- [ ] All four secrets server-only, no `NEXT_PUBLIC_` prefix
- [ ] `.env.local` gitignored
- [ ] No prices, names or stock trusted from the browser

**Quality**
- [ ] `prefers-reduced-motion` respected on both landing page and popup
- [ ] All animations clean up on unmount
- [ ] Works on mobile — this audience is largely on phones and slow connections

---

## 17. Questions To Ask Before You Start

| # | Question | Why |
|---|---|---|
| 1 | Product images — where does the client's domain point? | Custom media domain |
| 2 | Does the client need customer accounts? | ⚠️ Auth belongs in Stockflow, not here |
| 3 | Abandoned cart recovery? | Needs storage you do not have |
| 4 | Shipping charged, or free above a threshold? | Checkout totals |
| 5 | Delivery, pickup, or both? | Order payload |
| 6 | Do prices display in more than one currency? | ⚠️ One price per product today |

---

**Start at step 1. Everything up to step 8 is unblocked.**