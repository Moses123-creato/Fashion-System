# Questions & Decisions Log

Every question raised during this project, with the options considered, what was
chosen, and why. Referenced by `progress.md`.

**Rule:** a question is only "decided" when the answer is verified working in the app,
not merely agreed in conversation.

---

## A. Product & Branding

### A1. What is the product called?

| Option | Chosen |
|---|---|
| A — Keep "Ella Inventory" | ❌ |
| B — Keep "OpenStock" | ❌ |
| C — **"Stockflow"** | ✅ **SELECTED** |

**Why:** client-facing SaaS product. Must not carry another person's brand.

**Status:** ✅ VERIFIED — `<title>Stockflow</title>`, 0 `OpenStock` in screen-visible code.

---

### A2. Where does the client's business name come from?

| Option | Chosen |
|---|---|
| A — Hardcode per deployment | ❌ |
| B — New `tenant` table | ❌ unnecessary |
| C — **Reuse `settings.businessName`** | ✅ **SELECTED** |

**Why:** the field already existed. A multi-tenant product needs one deployment serving
many clients. Product name is always "Stockflow"; the client's name is data.

**Status:** ✅ VERIFIED — DB row `Stockflow`, appears in tab title.

---

### A3. Multi-currency — how is currency stored?

| Option | Chosen |
|---|---|
| A — Single `settings.currency` for everything | ❌ |
| B — **Per-order currency, settings holds the default** | ✅ **SELECTED** |

**Why:** client sells to Nigeria, UK, US. A single currency column cannot represent
that.

**Status:** 🟡 **PARTIAL** — `orders.currency` and `payments.currency` exist
(default `NGN`), but checkout still charges in NGN only. No FX conversion or
per-currency price table yet.

---

## B. Payments

### B1. Which payment provider?

| Option | Chosen |
|---|---|
| A — Paystack only | ✅ **SELECTED** (first) |
| B — Flutterwave only | ❌ for now |
| C — Both from day one | ❌ too much work upfront |

**Why:** both accept international cards, so UK/US customers can pay either way.
Paystack is cheaper for Nigerian customers (1.5% + ₦100 local vs 2.9%). Flutterwave
adds GBP/EUR settlement if ever needed.

| | Paystack | Flutterwave |
|---|---|---|
| International card | ✅ | ✅ |
| You receive | NGN | NGN by default |
| GBP/EUR settlement | ❌ | ✅ |
| International fee | 3.9% + ₦100 | 4.8% |
| Local fee | 1.5% + ₦100 | 2.9% |

**Status:** 🟡 SPEC ONLY — payment phase not started.

**Still open:** does she want to *hold* foreign currency, or is NGN settlement fine?

---

### B2. Can a UK/US customer pay into a Paystack account?

| Option | Answer |
|---|---|
| — | **Yes.** MasterCard, Visa, Verve accepted worldwide |

**Correction:** an earlier statement that "Paystack cannot do this" was **wrong**. Both
providers accept international cards; the customer's bank converts. The real difference
is settlement currency, not acceptance.

---

## C. WooCommerce

### C1. Keep WooCommerce sync?

| Option | Chosen |
|---|---|
| A — Keep WooCommerce sync | ❌ **STRUCK OUT** |
| B — Build direct website ↔ inventory integration | ✅ **SELECTED** |

**Why:** client abandoned the WordPress site over plugin problems. Direct integration
removes the plugin layer entirely.

**Status:** ✅ RECORDED — `Specs/backend/web-to-inventory-sync.md`

---

## D. Staff & WhatsApp

### D1. Can a worker add products and customers manually?

| Resource | Verdict |
|---|---|
| Products | ✅ **YES** — full CRUD works |
| Customers | ❌ **NO** — no page, no API, **no `customers` table** |

**Status:** products ✅. Customers ⛔ must be built.

---

### D2. How should WhatsApp orders be captured?

| Option | Chosen |
|---|---|
| A — WhatsApp API automation | ❌ |
| B — Paste-and-parse box | ❌ rejected |
| C — **Manual entry by staff** | ✅ **SELECTED** |

**Why (client's reasoning):** a WhatsApp thread is unstructured. The order is scattered
across messages with images, negotiation and address corrections. Any parser would fail
on real conversations and produce **silent errors** — worse than manual, because a wrong
order looks like a right one.

**Status:** ✅ DECIDED. Automation deferred to P3 pending real message samples.

---

## E. Two-Stage Stock Structure

### E1. Lining colours — sub-category or variant?

| Option | Chosen |
|---|---|
| A — Sub-category (White Lining, Black Lining) | ❌ |
| B — **Variant** | ✅ **SELECTED** |

**Why:** colours are attributes of one product. `product_variants` already has its own
`name`, `sku`, `costPrice`, `price`, `stockQuantity`. "White Lining" is a variant row.
**No migration needed for colours.**

**Status:** 🟡 SPEC ONLY — form not yet built.

---

### E2. How many pieces in one bundle?

| Option | Chosen |
|---|---|
| A — Fixed number in the schema | ❌ |
| B — Force staff to enter it | ❌ she may not know |
| C — **Preset dropdown + free entry, optional** | ✅ **SELECTED** |

**Why:** the client genuinely does not know the count. The system must not force a
wrong answer. Unknown is an acceptable state.

**Status:** 🟡 SPEC ONLY

---

### E3. Track finished goods by batch?

| Option | Chosen |
|---|---|
| A — Batch/lot tracking | ❌ |
| B — **Normal product tracking** | ✅ **SELECTED** |

**Why:** adds complexity for no daily benefit.

**Status:** ✅ DECIDED — never implemented.

---

### E4. Labour cost?

| Option | Chosen |
|---|---|
| A — Per hour | ❌ |
| B — Per dress | ❌ |
| C — **Remove entirely. Profit = selling − cost** | ✅ **SELECTED** |

**Why:** simplest possible costing. Staff type material cost when adding stock.

**Status:** ✅ DECIDED. Note: `cost_price` must match the stocking unit.

---

### E5. Can raw materials be stocked OUT?

| Option | Chosen |
|---|---|
| A — Stock-in only, never out | ❌ would make stock climb forever |
| B — **Manual OUT entry** | ✅ **SELECTED** |
| C — Bill of Materials (auto-deduct) | ❌ deferred for simplicity |

**Why:** sewing consumes lining. Without an OUT the material figure becomes meaningless.
Client chose manual entry over automation to save build time. Staff already record
sewing, so recording usage is the same action.

**⚠️ Consequence:** raw materials **must appear** in the stock-out screen, or usage is
unrecordable. This **reversed** an earlier draft decision to hide them.

**Accepted trade-off:** if staff forget, material stock stays high. Visible and
correctable.

**Status:** ✅ DECIDED. Manual OUT UI not yet built (step 5).

---

### E6. Link "which materials made this dress"?

| Option | Chosen |
|---|---|
| A — Bill of Materials / traceability | ❌ |
| B — **No link** | ✅ **SELECTED** |

**Why:** "it will become too crowded." Explicitly rejected for simplicity.

**Status:** ✅ DECIDED — never implemented.

---

### E7. Can quantity and measurement be combined into one field?

| Option | Chosen |
|---|---|
| A — One combined field | ❌ ambiguous |
| B — **Two fields, read as one sentence** | ✅ **SELECTED** |

**Why:** 3.5 yards is continuous and precise. ½ bundle is not — it depends on contents.
Averaging works for yards and breaks for bundles.

Staff see: `Quantity: [3.5]  Unit: [Yards ▾]` — one sentence to read, two precise
fields to store.

**Status:** 🟡 SPEC ONLY

---

### E8. Total valuation — combined or split?

| Option | Chosen |
|---|---|
| A — One combined total across all products | ❌ |
| B — **Two separate cards** | ✅ **SELECTED** |

**Why:** client does not want raw materials and finished goods summed together.

```
Total Valuation — Finished Goods   Σ stock × cost_price
Total Valuation — Raw Materials    Σ stock × cost_price
```

**⚠️ Honest limit:** this is **stock on hand**, not monthly flow. "Used this month"
needs movement history — deferred until real data exists.

**Status:** 🟡 SPEC ONLY

---

### E9. Raw material usage — how is it monitored?

| Option | Chosen |
|---|---|
| A — Stock-in only | ❌ usage invisible |
| B — Manual OUT (same as E5) | ✅ **SELECTED** |
| C — Bill of Materials | ❌ deferred |

**Why:** same decision as E5. Manual OUT means usage = (bought) − (used), readable from
the ledger.

**Status:** ✅ DECIDED

---

### E10. New raw-material usage card on the Overview?

| Option | Chosen |
|---|---|
| A — Alter existing sales charts | ❌ |
| B — **Separate pie chart for materials** | ✅ **SELECTED** |

**Why:** sales is the main thing she watches and must stay clean. Materials are for
knowing consumption. Separate card keeps both correct.

**Status:** 🟡 SPEC ONLY

---

## F. Dashboard & Charts

### F1. Do existing charts break with raw materials?

| Item | Answer |
|---|---|
| Stock Velocity | ✅ Unchanged — shows all movements |
| Category Split | ✅ More slices, which is accurate |
| Low Stock Alerts | ✅ Will alert on materials too — **useful, not a bug** |
| Revenue charts | ⚠️ **None exist today** |

**Correction:** an earlier claim that "revenue charts would be wrong" was based on a
chart that does not exist. Nothing is currently wrong. The rule matters only when a
revenue chart is built.

**Status:** ✅ VERIFIED — only 2 charts exist (Stock Velocity, Category Split)

---

### F2. Inventory Health gauge — which metrics?

| Option | Chosen |
|---|---|
| A — Design's 5 metrics, placeholders | ❌ |
| B — 3 metrics that work today | ❌ |
| C — **Hybrid: 1 real composite score + placeholders** | ✅ **SELECTED** |

**Why:** the design's `78 / 85 / 72 / 90 / 68 / 55` **cannot be computed** — no
`orders` table, no sales history. Hardcoding would be visible the moment real data
arrives.

**Status:** 🟡 SPEC ONLY — gauge not built.

---

### F3. Mobile header cramped at 390px?

| Option | Chosen |
|---|---|
| A — Fix now | ⏸ deferred |
| B — **Fix during Overview header rebuild** | ✅ **SELECTED** |

**Why:** `Edit Dashboard` wraps to two lines at 390px. The header is being rewritten
anyway, so patching it separately would mean touching the same file twice.

**Status:** 🔴 OPEN — `Debug/front-end.md` entry 007

---

## G. Infrastructure

### G1. Which remote should the project use?

| Option | Chosen |
|---|---|
| A — Keep `florianjs/openstock` | ❌ |
| B — **`Moses123-creato/Fashion-System`** | ✅ **SELECTED** |

**Status:** ✅ VERIFIED — pushed, 113 files, 1 commit.

---

### G2. What should be excluded from git?

| Option | Chosen |
|---|---|
| A — Commit everything | ❌ |
| B — **Code + specs only** | ✅ **SELECTED** |

**Excluded:** images, Stitch exports, `Clients Review/`, `.playwright-mcp/`,
`Research Data/`, `.env`, database, `wrangler.toml`.

**Kept:** code, `Specs/`, `Test/`, `Debug/`, `System Versions/`, `README`, `AGENTS`.

**Status:** ✅ VERIFIED — 0 images, 0 env, 0 database files in any commit.

---

### G3. Cut the original git history?

| Option | Chosen |
|---|---|
| A — Keep history | ❌ |
| B — **Orphan the commit, single clean root** | ✅ **SELECTED** |

**Why:** removes the original author's commit from the branch entirely.

**⚠️ Side effect:** local clone had missing objects from the fork, so the first push
failed (`did not receive expected object`). Rebuilding as a root commit with no parent
resolved it. This is also why the branch has exactly one commit.

**Status:** ✅ VERIFIED — `stockflow-v1` on GitHub, author `Moses` only.

---

### G4. Branch strategy?

| Option | Chosen |
|---|---|
| A — Work on `main` | ❌ broken partial clone |
| B — **`stockflow-v1` frozen + `new-client-design` active** | ✅ **SELECTED** |

**Status:** ✅ VERIFIED

---

### G5. CodeRabbit — CLI or GitHub App?

| Option | Chosen |
|---|---|
| A — CLI only | ✅ **SELECTED for now** |
| B — GitHub App | ⏸ deferred |

**Why:** CLI works before pushing and needs no GitHub access. The App reviews PRs
automatically — useful once branching per client design begins. Free tier limits PRs on
private repos.

**Status:** ✅ CLI reviewed 10 findings, 7 fixed, 2 already done, 1 to revisit.

---

## H. Open — Not Yet Asked or Answered

> **Superseded 2026-10-17.** These questions were answered later in this file;
> see **“Storefront & sales decisions”** and **J6**. The table is kept for
> history and must not be read as current.

| # | Question | Blocks |
|---|----------|--------|
| 2 | Shipping charged or free above a threshold? | Checkout payload |
| 3 | Fixed prices or negotiated by DM? | Pre-payment override |
| 4 | Delivery, pickup or both? | Order schema |
| 5 | Where do product images live? | Next.js phase |
| 6 | Should `viewer` role see customer PII? | Role permissions |
| 7 | Next.js repo location? | Next.js phase |
| 8 | Hold foreign currency, or NGN settlement fine? | Whether Flutterwave is needed |
---

## I. Storefront Architecture

### I1. Where should the Next.js website live?

| Option | Chosen |
|---|---|
| A — Inside the Stockflow repo | ❌ |
| B — **Separate GitHub repository** | ✅ **SELECTED** |

**Why:** Stockflow is sold to many clients. A storefront in the same repo means every
Stockflow update becomes a change to a client's website.

**Status:** ✅ RECORDED — `Specs/backend/storefront-architecture.md` §1

---

### I2. How many websites — one per client, or shared?

| Option | Chosen |
|---|---|
| A — One shared site, tenants by domain | ❌ |
| B — **One website per client** | ✅ **SELECTED** |

**Why:** each site holds its own API key, and the key identifies the tenant. That removes
domain-to-tenant resolution entirely — the main reason B is the better starting point.

**Status:** ✅ RECORDED — `storefront-architecture.md` §2

---

### I3. Does the storefront need its own database?

| Option | Chosen |
|---|---|
| A — `drizzle-orm` + `pg` + `better-auth` | ❌ not at launch |
| B — **No database. Stateless storefront** | ✅ **SELECTED** |

**Why:** Stockflow already owns customers, orders, products and stock. A second database
holding duplicates creates two sources of truth — the exact failure the sync spec §3
exists to prevent.

`pg` was rejected outright because it would run **Postgres on the site** while Stockflow
runs **D1 (SQLite)** — two engines, two backups, two migration paths.

**Approved install set:**

```bash
npx create-next-app@latest my-store --ts --tailwind --app --eslint --src-dir --use-npm
cd my-store
npx shadcn@latest init
npm i zod
npm run dev
```

**Status:** ✅ RECORDED — `storefront-architecture.md` §3

---

### I4. How should orders reach Stockflow?

| Option | Chosen |
|---|---|
| A — Storefront POSTs directly on checkout | ✅ **SELECTED** |
| B — Stockflow polls the website periodically | ❌ |

**Why:** direct POST means a sale cannot exist on the website but not in the inventory.
Polling introduces latency, and if the site is down, orders queue and stock drifts —
she can sell stock she thinks she has. That failure ends a boutique's trust.

**Status:** ✅ RECORDED — `storefront-architecture.md` §5

---

### I5. Who takes the payment?

| Option | Chosen |
|---|---|
| A — Stockflow handles payments | ❌ |
| B — **Storefront initiates Paystack; Stockflow only records success** | ✅ **SELECTED** |

**Why:** no card data ever reaches Stockflow. Keeps PCI scope out of the inventory system.

**Status:** ✅ RECORDED — `storefront-architecture.md` §5.2

---

### I6. Worldwide pricing — live conversion or local prices?

| Option | Chosen |
|---|---|
| A — Convert one price at checkout by today's rate | ❌ |
| B — **Local price per currency** | ✅ **SELECTED** |

**Why:** she controls margin per market. Different prices for Britain and Lagos is normal
retail practice, and it avoids FX drift between adding to cart and paying.

⚠️ **Still open:** one price table, or base price plus per-currency override?

**Status:** 🟡 PARTIAL — decision recorded, table shape open

---

### I7. When a storefront database returns — and where does it live?

| Feature | Storage location |
|---|---|
| Abandoned cart recovery | **Stockflow** |
| Customer accounts, order history | **Stockflow `customers` table** |
| Blog, landing pages, copy | Storefront's own database |
| Email subscribers | Storefront or a mailing service |

**Why:** features belonging to inventory truth belong in Stockflow. Only *content* is
genuinely the storefront's business.

⚠️ A database may later be added for a blog. That is an hours-not-days change because
nothing depends on it existing first.

**Status:** ✅ RECORDED — `storefront-architecture.md` §4

---

### I8. Which storefront packages should be dropped?

| Package | Verdict |
|---|---|
| `drizzle-orm` | ⏸ Only if the site stores its own content |
| `pg` | ❌ Drop — Postgres on the site vs D1 in Stockflow |
| `better-auth` | ⏸ Only if customers need accounts |
| `drizzle-kit` | ⏸ Paired with `drizzle-orm` |
| `zod` | ✅ Keep — validates the checkout payload |

**Status:** ✅ RECORDED — `storefront-architecture.md` §3.2

---

### I9. API key — where must it live?

**Server-side env only.** Never `NEXT_PUBLIC_*`, because Next.js exposes that prefix to
the browser. Never logged.

**Status:** ✅ RECORDED — `storefront-architecture.md` §2.1, §8

---

## J. Product Images & Multi-Tenancy

### J1. Where does the storefront dashboard live?

| Option | Chosen |
|---|---|
| A — Product dashboard inside Stockflow | ❌ |
| B — **Media dashboard in the storefront repo** | ✅ **SELECTED** |

**Why:** the client wants to upload photos, videos and manage the contact form. That is
the website's own business, not inventory data.

⚠️ The dashboard is **not** a source of truth for anything except media. It edits
Stockflow through the public API, so exactly one product record exists.

**Status:** ✅ RECORDED — `storefront-architecture.md` §9, §10

---

### J2. Who owns product records?

| Option | Chosen |
|---|---|
| A — Stockflow owns products | ✅ **SELECTED** |
| B — Storefront owns its own product list | ❌ |

**Why:** two product lists means a price change in Stockflow never reaches the site.
That is the duplicate-source-of-truth failure the whole design avoids.

**Status:** ✅ RECORDED — `storefront-architecture.md` §9.1

---

### J3. How do images reach Stockflow?

| Option | Chosen |
|---|---|
| A — Storefront stores files, Stockflow stores the **URL** | ✅ **SELECTED** |
| B — Stockflow stores the image binary | ❌ |

**Why:** heavy binary assets do not belong in an inventory system or in git. But the
catalogue API must return everything the site needs in one call — so the URL is held on
the product record.

**Workflow:** create product in Stockflow → upload media in storefront → storefront PATCHes
the URL to Stockflow → catalogue API returns name, price, stock and image together.

**Status:** ✅ RECORDED — `storefront-architecture.md` §9.2

---

### J4. Are there two kinds of product image?

| Kind | Purpose | Where |
|---|---|---|
| Internal reference image | Staff recognise the finished product while stocking | Stockflow |
| Storefront media | What customers see on the site | Storefront files, URL in Stockflow |

**Why:** the client described these as separate needs, and they are. Internal reference
photos never need to be public.

**Status:** ✅ RECORDED — `storefront-architecture.md` §9.3

---

### J5. Does the contact form write to Stockflow?

| Option | Chosen |
|---|---|
| A — Write enquiries into Stockflow | ❌ |
| B — **Storefront keeps them** | ✅ **SELECTED** |

**Why:** contact-form messages are sales enquiries, not inventory records.

**Status:** ✅ RECORDED — `storefront-architecture.md` §10

---

### J6. Local prices — one table or per-currency override?

| Option | Chosen |
|---|---|
| A — `product_prices` table with per-currency rows | ❌ |
| B — **One price. No extra table** | ✅ **SELECTED** |

**Why:** simpler. `products.selling_price` is the only price. Adding a second market later
is a deliberate, additive migration.

**Status:** ✅ RECORDED — `storefront-architecture.md` §6

---

### J7. Deposits or part payment?

| Option | Chosen |
|---|---|
| A — Deposit now, balance before delivery | ❌ |
| B — **Not needed** | ✅ **SELECTED** |

**Consequence:** `orders` needs no `amount_paid` or balance field. Full payment only.

**Status:** ✅ RECORDED — all deposit references removed from `progress.md`,
`question.md` and both backend specs.

---

### J8. Is Stockflow multi-tenant today?

| Question | Answer |
|---|---|
| Is there a `tenants` table? | **NO** |
| Does any table have `tenant_id`? | **NO — not one** |
| Settings rows | **1** |

⚠️ **Stockflow is currently single-tenant with a renameable business name.** Two clients on
one deployment would see each other's products, customers and orders.

**Target:** one database per client. Same codebase, different database. No `tenant_id`
column needed on 15 tables — the simplest form of multi-tenancy.

**Status:** 🔴 **NOT BUILT** — must be settled before the product is marketed as
multi-tenant. Recorded here so it is not forgotten.

---

## K. Storefront Architecture v2 — Final Decisions

### K1. Do raw materials appear on the website?

| Option | Chosen |
|---|---|
| A — Show everything | ❌ |
| B — **Finished goods only** | ✅ **SELECTED** |

**Why:** nobody buys a metre of lining online. The internal API returns cost prices, so
serving raw materials would leak margins to anyone opening devtools.

**Implementation:** `GET /api/public/products` filters `product_type = 'finished_good'`.

**Status:** ✅ RECORDED — `stockflow-storefront-architecture-v2.md` §5

---

### K2. Is there a media dashboard in Stockflow?

| Option | Chosen |
|---|---|
| A — No media dashboard anywhere | ❌ |
| B — **Media page in Stockflow sidebar** | ✅ **SELECTED** |

**Why:** staff need to see what is uploaded, re-upload, reorder and delete. A separate
per-client storefront dashboard was rejected — it would multiply deployments across ~500
clients and hold cross-system write credentials.

**Layout:** `/media`, under Catalog. Two tabs — Storefront and Internal — because that
split is a safety boundary, not a preference.

**Re-upload behaviour:** replaces at the same position, so re-photographing a product does
not leave old shots mixed in.

**Status:** ✅ RECORDED — `stockflow-storefront-architecture-v2.md` §9

---

### K3. Where do media files live?

| Option | Chosen |
|---|---|
| A — Storefront repo | ❌ |
| B — **Cloudflare R2** | ✅ **SELECTED** |
| C — Stockflow stores bytes | ❌ Workers have no disk |

**Why:** Stockflow runs on Cloudflare Workers with no persistent filesystem. Files vanish
on restart. Stockflow stores **URLs only** — about 60 bytes each — so its load stays flat
as media grows.

**Status:** ✅ RECORDED — v2 §7

---

### K4. Maximum media per product?

| Option | Chosen |
|---|---|
| A — Unlimited | ❌ |
| B — **12, enforced server-side** | ✅ **RECOMMENDED — awaiting confirmation** |

**Why:** a 40-image payload cripples mobile load on a Nigerian connection, which is the
audience. Enforce in the presign endpoint, not only the UI.

**Status:** 🟡 RECORDED as recommendation — `stockflow-storefront-architecture-v2.md` §6.2

---

### K5. Where should the storefront be deployed?

| Option | Chosen |
|---|---|
| A — Vercel Hobby | ❌ |
| B — **Cloudflare Pages** | ✅ **RECOMMENDED** |
| C — Vercel Pro ($20/mo) | Acceptable fallback |

**Why:** ⚠️ Vercel's free Hobby plan is **not licensed for commercial use**. Building for
a paying client on it is a takedown risk, not a bill. Cloudflare Pages is the same account
as Workers, D1 and R2 — one login, one bill, no licensing question.

**Status:** ✅ RECORDED — v2 §14

---

### K6. What does everything cost?

**Free:** Workers, D1, R2 (10 GB), Pages, all npm packages.

**Pay only as you grow:** Paystack **1.5% + ₦100 per transaction** (the main cost, scales
with revenue), Resend beyond 3,000 emails/month, Stream and Images beyond allowances.

⚠️ Verify current tiers before budgeting — they change.

**Status:** ✅ RECORDED — v2 §14

---

## Media — visibility and deletion (decided 2026-10-12)

**Q: Should an Internal photo ever be promotable to public?**
**A: No — strict.** Option A chosen.

`private` → `public` is rejected with **403**. `public` → `private` is allowed.
Demoting only ever hides something more, so it is safe. Promoting would mean a staff
member could publish a supplier label or a reference shot by accident, which is
exactly what "Internal" exists to prevent. There is no promote action in the UI.

**Q: What happens to a photo when it is deleted?**
**A: Nothing is erased.** Delete sets `deletedAt`. The R2 object is not touched.
Trash can restore it indefinitely. "Delete forever" requires typing the product
name and removes only the database row.

**Q: Can the same file be uploaded again after deleting it?**
**A: Yes.** `r2Key` is built from a fresh media id on every upload, so a replace is
always a new object. R2 has no versioning, so overwriting a key would destroy the
previous file irrecoverably — this is the actual protection, not the soft delete.

**Q: Storefront vs Internal — what is the difference?**
`public` = customer-facing, may reach the public catalogue API.
`private` = staff reference only (label, fabric weave, zip type). Never published.

**Open:** direct file upload and R2 object purge need the bucket configured.

---

## Backend architecture (locked 2026-10-12)

**Q: How are multiple clients separated — one database each, or a shared `tenant_id`?**
**A: ONE DATABASE PER CLIENT. Confirmed.**

Database name is `stockflow-{clientSlug}` (e.g. `stockflow-moses-fashion`).
The schema is **identical for every client** — there is deliberately **no `tenant_id`
column anywhere**. Provisioning creates a database, applies the migrations, seeds one
`settings` row and the first admin.

Why: a missing `WHERE` can never leak another shop's data, backups stay independent,
and each shop's usage is bounded. The trade-off is one D1 database per shop, which is
fine at this scale.

⚠️ This supersedes any earlier note suggesting a shared tenant column. `BACKEND-ROADMAP.md`
§2.1 is authoritative.

**Q: Which backend phase first?**
**A: B0 — the production build gate.** `npm run build` had never completed and no
`.output/` artifact existed. Everything downstream is untestable on Pages until the
build passes.

---

## Front-end navigation changes (decided 2026-10-13)

**Q: Is anything else connected to `/purchases` and `/returns`?**
**A: No.** Checked before removing: each was referenced in exactly one place —
the sidebar nav (the nav item plus its `PENDING_ROUTES` entry). No page linked to
them, no API called them, no breadcrumb or dashboard widget used them. Neither
page ever existed; both were dead links. Removal touched 4 lines total.

**Q: Keep the Purchases page?**
**A: Removed.** Client decision — stock is received through Stock In / Movements,
so a separate purchase page is not needed for this build.

**Q: Keep the Returns page?**
**A: Removed.** Same reasoning.

⚠️ Consequence: the "Create purchase order" button in the Stitch Inventory design
was **not** built. A Reorder action belongs to the purchase flow, which does not
exist. `/inventory` shows stock status instead, and nothing pretends to reorder.

**Q: Analytics layout?**
**A: One page, three tabs.** `/analytics/sales`, `/analytics/inventory` and
`/analytics/products` were three nav entries for one idea. Replaced with a single
`/analytics` route containing **Sales / Orders / Inventory** tabs. All three now
read real data — B4 landed 2026-10-25.

---

## Media storage — demo decision (2026-10-15)

**Q: Where do image bytes live for the client demo?**
**A: D1 (`media_blobs`), not Cloudflare R2.** Chosen for the demo because it needs
no Cloudflare account and no credentials.

⚠️ **This is demo-grade storage, not production.** A database is not a file store.

**Q: Why is it safe to swap to R2 later?**
`product_media` stays **metadata-only** in both worlds. Bytes live in `media_blobs`
today and in R2 tomorrow. The storefront only ever requests
`/api/media/file/<mediaId>`, so the swap changes one endpoint's internals and
**nothing the storefront or a client can see**. That was the deciding factor.

**Q: How are large phone photos handled?**
**Compress in the browser before upload** (`useImageCompress`): max 1600px long
edge, WebP quality 0.82. A 6–12 MB phone photo becomes 200 KB–1.5 MB.

Measured: **29.53 MB → 1.263 MB (-96%)**, 3000×3000 → 1600×1600.

⚠️ Rejected alternative: raising the upload limit to 10 MB without compression.
Production D1 caps a value near 2 MB, and local miniflare does **not** enforce it —
so that change would pass every local test and fail on deploy. It would also mean
~1.2 GB of database for 200 product photos.

⚠️ Rejected alternative: a compression npm package. The browser's Canvas encoder
already does this, so it would add a dependency and a third-party hop for nothing.

**Q: What happens to internal photos?**
Still never publishable. `private` media returns **404** from
`/api/media/file/:id`, which is the only route that serves bytes. Verified with no
session cookie.

**Q: What is still missing before this is production-ready?**
- `media_blobs` → Cloudflare R2 (Phase B3)
- Real purge of the stored object (endpoint currently reports `r2Purged: false`)

---

## Storefront & sales decisions (answered 2026-10-17)

| # | Question | Answer |
|---|---|---|
| 2 | Shipping charged, or free above a threshold? | **FREE SHIPPING.** No shipping charge at all for now. Can be added later. |
| 3 | Fixed prices, or negotiated by DM? | **FIXED PRICES.** The price on the product is the price on the website. Not negotiated by DM. Negotiation can be added later as an override. |
| 4 | Delivery, pickup, or both? | **BOTH.** |
| 7 | Storefront repo name and location? | **Later.** Will be provided when the storefront is connected. |
| 8 | Hold foreign currency, or NGN settlement? | **NGN + Paystack only.** Flutterwave later. No currency holding in Stockflow. |
| 10 | Customer accounts on the site? | **No customer accounts for now.** This is a **storefront** concern, not a Stockflow one. Stockflow is the client's own staff tool — multi-tenant, one database per client. Accounts can be added later, on the storefront. |
| 11 | Abandoned cart recovery needed? | **YES** — see note below on where it lives. |
| 12 | Blog or content on the site? | **YES** — which means the storefront needs its own database. See note below. |

⚠️ **Q10 clarification recorded:** "customer accounts" means accounts on the *public
storefront*, so a buyer can log in, see their order history, and check out. It is
NOT about Stockflow's own staff logins, which already exist (`admin` /
`member` / `viewer`) and are per-tenant.

---

## Roles — final model (answered 2026-10-17)

**Q: Should `viewer` see customer PII?**
**A: No. And more importantly — `viewer` is not part of this product at all.**

### The real model: TWO roles, not three

```
owner   the client (the shop owner)     full access, can EDIT anything
staff   the person who manages stock    can INPUT data, cannot EDIT
```

⚠️ **The `viewer` role is being removed.** It was carried over from the
blueprint template. The client said plainly: *"viewers does not even have
anything to do with the stockflow... It's just the client and the staff."*

### What "input" vs "edit" means — this is the part that needs spelling out

**Staff CAN do (input):**
- create a product, category or supplier
- record a stock movement (in / out)
- upload a photo or video
- create a customer

**Staff CANNOT do (edit):**
- change an existing product, price, category or supplier
- delete anything
- change shop settings (business name, currency)
- manage users

⚠️ **The trap to avoid:** if staff can create a product but not edit it, she
cannot correct her own typo. She would have to ask the owner for every fix.
The rule must be **"staff can create, and can edit what she created"** — not
"staff can never edit".

**Q: Is a "staff" role that can input but not edit possible?**
**A: Yes.** It needs one new permission axis. The current code has only two
tiers — `admin` (everything) and `member`/`viewer` (all writes / no writes).
A three-tier model is a real change to `server/middleware/auth.ts`.

⚠️ **Historical note (resolved 2026-10-25):** this decision was made before B4,
when `customers`, `orders` and `order_items` did not exist. The PII rule was
designed into the B4 schema and is now enforced by the customers APIs.

---

## Roles — FINAL. No schema or middleware change (2026-10-17)

**Decision: leave `server/database/schema.ts` and `server/middleware/auth.ts` exactly as they are.**

⚠️ **Why, and what it means.** The client rejected the "staff can create but never
edit" model, because it would trap her: she could create a product with a typo and
have **no way to fix it**, because only the owner could edit. Since the owner is
the person who is *not* in the shop every day, that would make every typo a
round-trip to the owner.

**So the existing two-tier model stands:**

| Role | What it is | Can do |
|---|---|---|
| `admin` | the client / shop owner | everything, including users |
| `member` | the staff who manages stock | read everything, write everything, **not** users |
| `viewer` | still in the code | read-only — **this shop will not use it** |

⚠️ **`member` can also DELETE.** That is the pre-existing behaviour and it is
unchanged by this decision. The client asked for staff to be able to correct her
own errors, and delete is part of that.

⚠️ **No migration. No schema edit. No middleware edit.** The role values stay
`admin` / `member` / `viewer`.

### The only new rule: customer PII

**Decision: staff (`member`) sees a customer's NAME and their ORDER HISTORY, but
NOT their phone, email, or address.**

| Field | Owner (`admin`) | Staff (`member`) |
|---|---|---|
| Customer name | ✅ | ✅ |
| Order history, order count, total spent | ✅ | ✅ |
| Phone | ✅ | ❌ |
| Email | ✅ | ❌ |
| Address | ✅ | ❌ |

**This is a schema and API rule, not a middleware rule.** It was built into
phase **B4** from the start and is enforced by every endpoint that returns
customer records. Verified 2026-10-25 with a real `member` session.

⚠️ **How it will be enforced:** the customers list endpoint returns a
**projected** customer object for a `member` caller — name, order count, total
spent, last order — and omits `phone`, `email` and `address` entirely
(**absent, not null, not empty string**). The owner gets the full record.

⚠️ **Why "absent" and not "blank":** a blank phone number is indistinguishable
from "we do not have a phone number", and would leak the fact that the field
was redacted. Absent is unambiguous.

---

## Tax — REMOVED (2026-10-23)

**Decision:** tax is not part of the product. The client is Nigerian and does not
charge or track tax, so the feature was removed rather than left switched off.

| Removed | Detail |
|---|---|
| `taxes` table | Dropped in migration `0007_remove_tax`; both `tax_id` columns dropped |
| API | `GET/POST /api/taxes`, `PUT/DELETE /api/taxes/:id` deleted |
| UI | `/taxes` page and the Settings "Tax Rules" card deleted |
| Product forms | Tax selectors removed from product and variant create/edit |

**Data preservation:** the migration snapshots every child table before the
rebuild and restores it afterwards. Verified with foreign keys **ON** and **OFF**:
12 products, 2 variants, 21 movements, 7 media rows, valuation unchanged.

⚠️ **The manifest was updated too** — the tax entity, two invariants, four API
routes and the `/taxes` screen are gone. `npm run test:manifest` now reports
**70 invariants, 0 open questions** after the B4 sales additions.

---

# The five manifest questions — explained (2026-10-17)

These are the questions that block **test generation**. They are not
nice-to-haves: each one changes how a test must be written, so the blueprint's
human gate says answer them first, then write the suite.

Written out in full below so the reasoning is on the record, not just the
question.

---

## Q-MONEY-01 — Should money move from SQLite `REAL` to integer minor units (kobo)?

**The rule we already wrote down.** `progress.md` standing rules say:

> **Money as integer minor units (kobo), never floats.**

⚠️ **That rule was never implemented.** The columns are `REAL`:

```
products.cost_price       REAL
products.selling_price    REAL
products.margin_percent   REAL
stock_movements.unit_cost REAL
```

### What "REAL" actually means

SQLite stores `REAL` as an IEEE 754 double — the same 64-bit float JavaScript
uses. Binary floating point **cannot represent most decimal fractions exactly**:

```
0.1 + 0.2 = 0.30000000000000004
```

Every price that is not a whole number carries a hidden error. Summing many of
them accumulates it.

### Why it matters here

The dashboard's headline number is the **inventory valuation**:

```
totalStockValue = Σ (cost_price × stock_quantity)
```

With 13 products, most priced in whole naira, the error today is **zero
kobo** — I checked, and no product currently has a decimal price. So this is
**not** an urgent correctness bug today.

⚠️ **It becomes one at exactly two moments:**
1. **The moment prices get decimals.** Right now `sellingPrice` is computed as
   `cost × (1 + margin/100)` rounded to 2 dp, so a product priced at
   `1000 × 1.075` = `1075.00` is fine, but `999 × 1.075` = `1074.925` → `1074.93`.
   Decimals are already reachable.
2. **The moment a second currency arrives.** Paystack/Flutterwave settlement
   converts between currencies at a rate with more decimals than two. That is
   where float error becomes visible in money the client actually receives.

### The three options

| | Option | How |
|---|---|---|
| **A** | **Integer minor units** | `₦4,500.50` → `450050`. Exact integer arithmetic. Every read divides by 100, every write multiplies. |
| **B** | **Keep `REAL`** | Simple. Drift is real but invisible at boutique scale. |
| **C** | **Store as `TEXT`** | `"4500.50"`. Exact, but every sum becomes a string operation. Bad idea. |

### Recommendation: **A, and do it before the money tests are written**

⚠️ The reason is not "floats are scary". It is that **the money tests are the
most expensive to rewrite**. If the suite is written against `REAL` and the
schema changes later, every money assertion changes with it.

⚠️ **Cost of A:** a migration plus changes to every read and write of money —
the products API, the dashboard aggregations, the product form, and the
formatting helpers. Roughly **2–3 hours**.

---

## Q-QTY-01 — Should stock quantity move from `INTEGER` to a fixed-point representation?

**This one is answered: YES — fractional stock is needed.** (See the answer
recorded below.)

### The problem, concretely

Your client sells fabric. A client may buy **3.5 yards**. The columns are:

```
products.stock_quantity      INTEGER
stock_movements.quantity     INTEGER
```

`3.5` cannot be stored. Worse, the current API **silently rounds it**:

```ts
// server/utils/numbers.ts
export function requireInt(...) {
  return Math.round(parsed);   // 2.7 → 3
}
```

⚠️ So if the client types `2.7 yards`, the system stores `3`. Nobody is told.
That is a **silent stock loss** of 0.3 yards, which is a real quantity of fabric.

### The options

| | Option | How |
|---|---|---|
| **A** | **Milli-units (×1000), integer column** | `3.5 yards` → `3500`. Exact. Display divides by 1000. Same pattern as the money fix. |
| **B** | **`REAL`** | `3.5` stores fine, but `3.7` is not exactly representable — the same float problem as money, one level down. |
| **C** | **Keep `INTEGER`, add a second decimal column** | `stock_quantity` + `stock_quantity_decimal`. Two sources of truth. Worse. |

### Recommendation: **A — milli-units**

⚠️ Why A over B: it is the *same* fix as the money question, using the same
pattern, so there is one mental model rather than two. Integer storage, exact
arithmetic, no float drift.

⚠️ **Cost of A:** the same sweep as the money fix, plus the product form and the
inventory screen need to accept and display decimals. Roughly **2–3 hours**,
and it can be done in the same pass as Q-MONEY-01.

---

## Q-CONC-01 — How is stock concurrency guaranteed?

### The current code

`server/api/movements/index.post.ts` does a **read-then-write**:

```ts
const currentStock = coerceNumber(product.stockQuantity, 0);   // READ
const newStock = currentStock + quantity;                       // COMPUTE
if (newStock < 0) throw createError({ statusCode: 400 });       // CHECK
await db.update(...).set({ stockQuantity: newStock });          // WRITE
```

### The race

Two movements arrive at the same time. Both read the same `currentStock`:

```
        ┌─ request A: reads stock = 10
        │              computes 10 - 8 = 2
        │
        └─ request B: reads stock = 10          ← same value
                       computes 10 - 8 = 2
                       writes 2
```

Both succeed. The ledger records **two** movements of 8, but the balance ends
at **2** instead of `-6`. Stock is silently wrong, and it will not show up in
any dashboard until someone reconciles by hand.

### Why D1 makes this worse

D1 has **no interactive transactions** — `db.transaction()` fails with
`Failed query: begin` (logged as `Debug/backend.md` 013). So the usual fix
("wrap it in a transaction with a row lock") is not available.

### The options

| | Option | How |
|---|---|---|
| **A** | **Atomic conditional UPDATE** | `UPDATE products SET stock_quantity = stock_quantity + ? WHERE id = ? AND stock_quantity + ? >= 0` — one statement, D1 serialises it, and the `WHERE` enforces the guard. If `changes === 0`, the write lost the race and is rejected. |
| **B** | **Optimistic version counter** | Add a `version` column, `UPDATE ... WHERE id = ? AND version = ?`, retry on mismatch. |
| **C** | **Leave the app-level check** | Known to be racy. |

### Recommendation: **A — atomic conditional UPDATE**

⚠️ It is **one statement instead of three**, it works on D1, and it turns the
guard from "we hope two writes do not overlap" into "the database refuses the
write that would go negative".

⚠️ The test (`INV-MOVE-008`) asserts the **outcome** — two parallel issues of
10 against a balance of 10, exactly one succeeds, the balance ends at 0 and
never -10 — regardless of which mechanism is used. But option A makes that test
**deterministic** instead of flaky, which is why the mechanism still matters.

---

## Q-SKU-01 — Should SKU be unique and immutable?

### ⚠️ CORRECTION — my earlier claim was wrong

I previously wrote that **"there is no unique index on any table."** That was
**incorrect**. The indexes are:

```
products  products_sku_unique   UNIQUE (sku)      ← from migration 0000
users     users_email_unique    UNIQUE (email)    ← from migration 0000
```

So SKU **is** unique at the database level, and a duplicate SKU is rejected by
the database itself. ⚠️ The manifest and `BACKEND-ROADMAP.md` have been
corrected.

### What is actually true

| Property | Status |
|---|---|
| SKU unique at the DB | ✅ **yes** — `products_sku_unique` |
| SKU immutable | ❌ **no** — `PUT /api/products/:id` writes `sku: body.sku` |
| SKU nullable | ✅ yes — but the column is `NOT NULL`? No — it is nullable, and a plain UNIQUE index allows many NULLs |

### The real question: should a SKU be changeable after creation?

This is the same trap as the staff-edits question. Two honest options:

| | Option | Consequence |
|---|---|---|
| **A** | **Unique AND immutable** | A SKU printed on a label can never be wrong. But a typo at creation can never be fixed — the owner would have to delete and recreate the product, **losing its stock movements**. |
| **B** | **Unique, but editable** | A typo can be fixed. The cost: a SKU printed on a label or a barcode sticker can go stale, and the old label now points at a SKU that no longer exists. |

⚠️ **For a boutique, B is usually right.** SKUs here are style codes like
`EG-4477`, printed on internal labels. A typo is more likely and more costly
than a stale label. And the delete-and-recreate cost of A is severe — it
cascades away the whole movement history.

⚠️ **But B has one real risk:** if a SKU is changed, anything that referenced
the old SKU silently breaks. The `stock_movements` ledger stores `product_id`
(not SKU), so **the ledger is safe** — but `product_media.sku` mirrors it, and
that would need updating too.

### Recommendation: **B — unique, but editable, and mirrored fields must follow**

⚠️ The invariant to write down is therefore **"a SKU is unique"** and
**NOT** "a SKU is immutable". The blueprint template assumed immutability; that
assumption does not survive contact with a real boutique.

---

## Q-STOCKSRC-01 — Is `products.stock_quantity` the source of truth, or the ledger?

### The problem: there are two counters, and they can disagree

```
products.stock_quantity      ← the balance
stock_movements               ← the ledger (each row has stock_before / stock_after)
```

The standing rule in `progress.md` says:

> **`stock_movements` is the only stock ledger.** Never a parallel counter.

⚠️ **But `products.stock_quantity` IS a parallel counter**, and the product form
lets staff type a new number straight into it:

```vue
<!-- app/pages/products/index.vue -->
v-model.number="form.stockQuantity"
```

That writes the balance **without creating a movement**. The ledger then no
longer explains the balance, and the two silently drift apart.

### The options

| | Option | How |
|---|---|---|
| **A** | **The ledger is truth** | `stock_quantity` becomes a derived cache. Every change — including an opening balance — writes a movement. Direct edits to the field become an *adjustment* movement. |
| **B** | **The column is truth** | The ledger is an audit trail only. Simple, but then the ledger cannot be summed to verify the balance, and "stock equals the sum of movements" is not testable. |
| **C** | **Both, and a test asserts they agree** | Keeps the current design, adds a test that fails when they drift. |

### Recommendation: **A — the ledger is truth**

⚠️ Reasons:
1. It is **the rule already written down** in `progress.md`. Option B silently
   breaks it.
2. It is the only option where **"stock equals the sum of its movements"** is
   checkable, and therefore testable. That is the single most valuable
   inventory invariant there is.
3. It makes the two-writers problem impossible: there is one writer, not two.

⚠️ **Cost of A:** the product form can no longer write the stock field
directly. Staff must record a **Stock In** or **Adjustment** instead — which is
also how the movements screen already works, so it is a smaller change than it
sounds. It also means **one number in one place** on the product form (the
computed balance) rather than an editable box that can drift.

⚠️ **Note this is the same fix as Q-CONC-01's subject matter.** If the ledger is
truth, the balance is derived from it, and the atomic conditional UPDATE
becomes the natural way to maintain the cached column. **These two questions
should be answered together.**

---

## Summary of the five

| # | Question | Blocks | Cost | My recommendation |
|---|---|---|---|---|
| `Q-MONEY-01` | `REAL` → integer kobo? | unit, db | 2–3 hrs | **Yes** — do it before the money tests |
| `Q-QTY-01` | `INTEGER` → milli-units? | unit, db, integration | 2–3 hrs | **Yes** (answered) — same pattern as money |
| `Q-CONC-01` | How is concurrency guaranteed? | integration | 1–2 hrs | **Atomic conditional UPDATE** |
| `Q-SKU-01` | Unique + immutable? | db, integration | 0–1 hr | **Unique, editable** (correct my earlier claim) |
| `Q-STOCKSRC-01` | Balance column or ledger? | db, integration | 2–3 hrs | **Ledger is truth** — answer with Q-CONC-01 |

⚠️ **Q-MONEY-01 and Q-QTY-01 are the same change in two dimensions** and can be
one migration, one sweep through the code, one pass of tests.

---

## Answered: Q-QTY-01 (2026-10-17)

**Q: Should stock quantity move from INTEGER to a fixed-point representation?**
**A: YES — fractional stock is needed. Use milli-units (×1000), an integer column.**

`3.5 yards` → `3500`. Exact integer arithmetic, no float drift, and the same
pattern as the money fix so there is one mental model rather than two.

⚠️ **This is the silent-loss bug.** Today `requireInt` does `Math.round(2.7)` →
`3`. A client who types `2.7 yards` loses 0.3 yards and nobody is told.

⚠️ Grouped with `Q-MONEY-01` — one migration, one code sweep, one test pass.

---

## The four manifest questions — ANSWERED (2026-07-17)

| # | Question | Answer |
|---|---|---|
| `Q-MONEY-01` | `REAL` → integer kobo? | **YES.** Integer minor units, column renamed to `*_minor`. |
| `Q-QTY-01` | `INTEGER` → fixed point? | **YES.** Milli-units (×1000), column renamed to `*_milli`. |
| `Q-CONC-01` | How is concurrency guaranteed? | **A — atomic conditional UPDATE.** One statement, guard in the WHERE clause. |
| `Q-SKU-01` | Unique + immutable? | **B — unique, but EDITABLE.** A typo must be fixable. |
| `Q-STOCKSRC-01` | Balance column or ledger? | **A — the ledger is truth.** The balance column is a cache. |

### Why SKU is editable, not immutable

The blueprint template assumed "unique AND immutable". Immutable was rejected because
fixing a typo would mean **deleting and recreating the product** — which cascades
away its entire movement history. A boutique has style codes printed on internal
labels; a typo is more likely and more costly than a stale label. Uniqueness is
enforced by the database (`products_sku_unique`, from migration `0000`).

### What "the ledger is truth" means in practice

* `products.stock_quantity` is a **cache**, written only by the movements endpoint.
* The product form **cannot** change stock. On create the field is the **opening
  balance**, written as a movement. On edit it is read-only, with a pointer to the
  Movements screen.
* Migration `0006` backfilled the opening balances for the 12 existing products.
  Before it, **no** product's balance could be explained by its ledger.

### How money and quantity are stored now

| Concept | Stored as | Column | Example |
|---|---|---|---|
| Money | integer kobo | `cost_price_minor` | ₦4,500.50 → `450050` |
| Quantity | integer milli-units | `stock_quantity_milli` | 3.5 yards → `3500` |
| Percentage | integer basis points | `margin_percent_bp` | 33.45% → `3345` |

The conversion lives in the **column type** (`server/database/units.ts`), so the app
still passes and receives plain naira and whole units. No call site can forget it.
The unit is in the **column name** so raw SQL and future code paths are caught.
