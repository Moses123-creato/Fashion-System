# 008 — Migration Generated But Never Applied

**Area:** Database / Build Config
**Severity:** High — schema change silently did nothing
**Status:** RESOLVED

## Error

Added `productType` to `products` in `server/database/schema.ts`, ran
`npm run db:generate`, which produced `migrations/0001_brainy_jack_power.sql`. The dev
server restarted and reported:

```
✔ Database migrations up to date
```

But the column was absent from the live database:

```
product_type present: False
settings default: 'OpenStock Inc.'   ← still the pre-rebrand value
```

The migration claimed to be applied and was not.

## Debug

Two distinct migration directories exist in this repo:

```
migrations/0000_ancient_stellaris.sql                    ← drizzle.config.ts output
server/database/migrations/0000_sudden_baron_strucker.sql ← what the server applies
```

`drizzle.config.ts` sets `out: './migrations'`, so `db:generate` wrote `0001` there. The
running server applies migrations from `server/database/migrations`, which never
received it.

`✔ Database migrations up to date` was therefore **true and misleading** — it compared
the server's folder against itself and found nothing pending.

This also explained why the `settings` table still had
`DEFAULT 'OpenStock Inc.'`: the `0001` migration contained a table rebuild that fixes
that default, and it had never run. The rebrand had only changed the *stored value*,
never the *column default* — so a recreated settings row would have reintroduced
"OpenStock Inc." into the database.

## Solution

Copied the migration into the folder the server actually reads, and appended the
journal entry:

```bash
cp migrations/0001_brainy_jack_power.sql            server/database/migrations/
cp migrations/meta/0001_snapshot.json               server/database/migrations/meta/
# append { "idx": 1, "tag": "0001_brainy_jack_power" } to server journal
```

**Both `0000` files left untouched** — the local D1 has them applied.

## Prevention

- **Verify a schema change landed by querying the live database**, never by trusting
  `✔ Database migrations up to date`.
- Before every commit, run `git status migrations/ server/database/migrations/`. If
  `migrations/` has a new file but `server/database/migrations/` does not, the server
  will never see it.
- Any future `db:generate` needs the same copy step.

## State Now

```
product_type present : True
settings rows        : 1        ← data preserved through the table rebuild
business_name       : Stockflow
users               : 1        ← login still works
products            : 0
settings default    : 'Stockflow'   ← now correct for future rows
```

Verified live after applying:

```
✔ Database migration .data/hub/database/migrations/0001_brainy_jack_power.sql applied
```

## Related — this also fixed a latent rebrand bug

The `settings` table had been rebuilt with `DEFAULT 'Stockflow'`. Previously, if the
settings row had ever been deleted and recreated — for example by the `/api/__seed`
endpoint — it would have been reinserted as `OpenStock Inc.`, quietly reintroducing the
old brand into the database. That risk is now closed.
---

# 009 — Server Crashed From Memory Exhaustion

**Area:** Environment / Resources
**Severity:** High — whole app unusable, no code fault
**Status:** RESOLVED

## Error

Mid-testing, requests began returning `000` (timeout) then the dev server died
entirely. `ss` showed nothing listening and the log file had vanished.

```
DELETE /api/products/:id  ->  000
GET  /                    ->  500
listening: DEAD
/tmp/opencode/dev.log     ->  No such file
```

## Debug

The error body named the real cause:

```
Request timeout after 60000ms for type: module
  at Timeout._onTimeout (vite-node-shared.mjs:239:18)
```

That is **dev-only** Vite module compilation timing out — not an application error. The
build time for the same server had grown from 16s to 124s, which is the symptom of CPU
starvation.

Resource inspection confirmed it:

```
Load average : 11.94 / 19.55 / 18.62
Memory       : 2.4Gi used of 2.8Gi — only 38Mi free
```

Competing processes at the time: `n8n`, `autonova` (Next.js dev), `pnpm dev`, snapd,
and containers. Our own Nuxt server was using only 15.8% CPU — it had nothing to work
with.

## Solution

The client stopped the other projects. After that:

```
Nitro server built in 40462ms   (was 124774ms)
Memory free: 147Mi, available: 654Mi
All pages 200, login 200
```

## Prevention

⚠️ **Nuxt dev needs roughly 1.5GB.** Before starting it, confirm memory is available:

```bash
free -h
```

If `available` is under ~800Mi, stop other dev servers first. On an 8GB-class machine
this app cannot share the box with several Node dev servers.

**Symptom to recognise:** pages returning `000` then `500`, with
`Request timeout after 60000ms for type: module`, means the machine is starved. Do not
go looking for a code bug — check `free -h` and `uptime` first.

---

# 010 — Blank Overview And Unclickable Sidebar

**Area:** Environment / Resources
**Severity:** High — app appeared completely broken
**Status:** RESOLVED

## Error

The client reported the Overview page was blank and the sidebar would not respond to
clicks — every link dead. Reads as a catastrophic front-end regression.

## Debug

Server was listening, so it was worth separating a code fault from an environment one
before touching any file.

| Probe | Result |
|---|---|
| Port 3001 | listening |
| `POST /api/auth/login` | **500** on first attempt, **200** on immediate retry |
| `GET /` with session | `200`, 30033 bytes |
| Compile errors in log | **none** |
| `free -h` | 2.1Gi used / 2.8Gi, 793Mi available |
| `uptime` | **load average 10.22** |

A login endpoint that alternates between 500 and 200 is not a code bug — deterministic
code does not fail intermittently and pass on retry. That pointed at resource starvation,
the same class of problem as entry 009.

Top processes at the time:

```
67.3%  ~/.cache/ms-playwright/chromium_headless_shell   ← stale browser from an earlier session
55.3%  opencode
49.7%  opencode
```

A **headless Chromium left running from a previous Playwright session** was consuming
more CPU than the entire Nuxt server.

⚠️ The sidebar is inside `v-if="loggedIn"`. A failed login means `loggedIn` stays false,
so the sidebar never mounts — which is exactly why it looked "unclickable" rather than
merely slow. The blank Overview had the same root cause.

## Solution

1. Killed all orphaned Chromium processes.
2. Restarted the dev server on a quiet machine.

```
Nitro server built in 22676ms     (was 124774ms)
Load average: 10.22 → 7.06
login x3: 200 / 200 / 200
/ : 200 (30033 bytes)
/products: 200   /categories: 200
```

## Prevention

⚠️ **This is the second time resources have masqueraded as a code fault** (009 and 010).
When the app suddenly goes blank or unresponsive:

```bash
free -h && uptime && ps aux --sort=-%cpu | head -8
```

Do that **before** reading any code. The distinguishing signal is intermittency — the
same request succeeding on retry means the code is fine and the machine is not.

⚠️ Always kill orphaned Playwright browsers when a session ends:

```bash
ps aux | grep ms-playwright | grep -v grep | awk '{print $2}' | xargs -r kill -9
```

---

# 012 — Worker will not start: `nodejs_compat` flag is missing

**Date:** 2026-10-13
**Phase:** B0 (production build gate)
**State:** ⚠️ Root cause identified — not yet fixed (needs a real `wrangler.toml`)

## Error

`npm run build` succeeds, but the built artifact will not run:

```
fatal error: all goroutines are asleep - deadlock!
✘ [ERROR] service core:user:worker: Uncaught Error: No such module "node:assert"
✘ [ERROR] The Workers runtime failed to start.
```

## Debug

⚠️ **The build log looks clean, which is what makes this misleading.** `dist/` is
valid and complete — the failure is strictly at runtime.

Two separate root causes, both traced:

1. **`compatibility_date` unset.** Wrangler warns, then sometimes deadlocks
   during module scanning.
2. **Missing `nodejs_compat` compatibility flag** — the real cause. Something in
   the bundle imports `node:assert`, which the Workers runtime cannot resolve
   without that flag.

⚠️ **`wrangler.toml.example` already declares the flag:**

```toml
compatibility_flags = ["nodejs_compat"]
```

…but **there is no `wrangler.toml` in the repo — only the `.example`.** So the flag
is never applied, and the worker cannot boot.

This was only discoverable by actually running the built output. The dev server
(`npm run dev`) works fine, which is exactly why it went unnoticed.

## Solution (verified)

```bash
npx wrangler pages dev dist \
  --compatibility-date=2025-07-15 \
  --compatibility-flags=nodejs_compat
```

Result: `Ready on http://localhost:8788`, `/` → 302, `/api/auth/session` → 401,
`/media` → 302. Zero errors, no deadlock.

⚠️ **`npm run deploy:cf` will hit the same wall** — it is
`nuxi build --preset=cloudflare-pages && wrangler pages deploy dist`, with no flags
supplied. The real fix is a committed `wrangler.toml`, which is already Phase B7.

## Prevention

- **Do not treat "the build succeeded" as "it runs."** Always start the artifact.
- Keep `wrangler.toml.example` and `wrangler.toml` in sync — the example is not
  documentation, it is the template the real file is copied from.

---

# 013 — D1 has no transactions, and rejects Node Buffers

**Date:** 2026-10-14
**Phase:** B3 (media upload)
**State:** ✅ Fixed

## Error 1 — `Failed query: begin`

```
statusCode: 500
message: "Failed query: begin"
  at SQLiteD1Session.transaction (drizzle-orm/d1/session.js:65:5)
```

## Error 2 — `false == true`

```
message: "false == true"
  at ArrayBufferView (miniflare/src/workers/core/devalue.ts:102:3)
  at hydrate (devalue/src/parse.js:63:32)
```

⚠️ Error 2 appeared only **after** fixing error 1, so it looked like the fix made
things worse. It did not — it was a second, independent problem that the first
error had been hiding.

## Debug

⚠️ **`db.transaction()` exists in drizzle's D1 driver but does not work.** The method
is present in `node_modules/drizzle-orm/d1/session.js`, which makes it look
supported. D1 has no interactive transactions — the driver just cannot open one.

⚠️ **A Node `Buffer` cannot cross the miniflare RPC boundary.** `readMultipartFormData`
returns `Buffer`, and passing that into a BLOB column makes miniflare's `devalue`
serialiser hit an internal assertion while shipping the value into workerd. It
surfaces as `false == true`, which says nothing about the real cause.

## Solution

1. Replace `db.transaction([...])` with **`db.batch([...])`** — D1's atomic mechanism.
   All statements commit together or none do.
2. Wrap multipart bytes in **`new Uint8Array(file.data)`** before binding.

```ts
await db.batch([
  db.insert(tables.productMedia).values({ ... }),
  db.insert(tables.mediaBlobs).values({ mediaId, data: new Uint8Array(file.data), ... }),
]);
```

Both files fixed: `media/upload.post.ts`, `media/reorder.post.ts`.

⚠️ `reorder.post.ts` had the same `db.transaction()` bug and **had never been
exercised** — it shipped broken. A latent fault found only because a second file
used the same pattern.

## Prevention

- **Never write `db.transaction()` against D1.** Use `db.batch()`.
- Never bind a raw `Buffer` to a D1 BLOB column. Use `Uint8Array`.

## Verified

```
upload    -> 200, created 1 file
serve     -> 200, content-type image/png, byte-identical to upload
private   -> 404 (exists but never served, no session required)
```

---

# 014 — Upload limit mismatch: client compressed, server still rejected

**Date:** 2026-10-15
**Phase:** B3 (media upload)
**State:** ✅ Fixed

## Error

A 6.2 MB phone photo was rejected:

```
EFA IMG 5.jpeg  6.2 MB
Failed
Too large — 6.2 MB (max 1.5 MB)
```

## Debug

⚠️ **The limit was raised in two places and only one of them was changed.**

- `MediaUploader.vue` client guard → raised
- `server/api/media/upload.post.ts` `MAX_BYTES` → **left at 1_500_000**

So compression ran correctly, the file shrank, and the server rejected the result
anyway. The client-side limit and the server-side limit must move together.

⚠️ **Wasted effort worth recording:** this took far longer than it should have.
The cause was two lines in a file I had just written. Instead of reading them, I
tested through a browser that kept OOM-crashing, and one test used a
hand-assembled JPEG the browser could not decode — which looked like a
compression bug but was a broken test fixture. **Verify the fixture before
trusting a failure.**

## Solution

```ts
// server/api/media/upload.post.ts
const MAX_BYTES = 10_000_000;
```

The real work is client-side compression, so this is a backstop against an
uncompressed direct POST rather than a limit real uploads ever reach.

Two stale user-facing strings also lied about the limit and would have misled a
client during a live demo:

| Was | Now |
|---|---|
| `"limit is 1.5 MB"` (hardcoded in the error) | `` `limit is ${MAX_BYTES / 1_000_000} MB` `` |
| `"up to 1.5 MB each"` (modal hint) | `"photos are made smaller automatically"` |

⚠️ The error string is now **derived from the constant** so it cannot drift again.

## Prevention

- Any upload limit changed in one layer must be changed in **both**, or derived.
- Never hardcode a limit into user-facing copy.

## Verified

```
compressImage()   29.53 MB -> 1.263 MB   WebP  1600x1600   (-96%)
upload 1.71 MB    -> created, HTTP 200
/media            -> 200, 0 build errors
```

## ⚠️ Known production risk (not fixed — by design)

`media_blobs` stores bytes in D1. **Production D1 caps a single value near 2 MB.**
Local miniflare does **not** enforce that cap, so an oversized direct upload
passes locally and would fail once deployed. Normal uploads are unaffected because
compression keeps them well under. This resolves when storage moves to R2.

---

# 015 — Text in a numeric column 500'd an entire route

**Date:** 2026-07-17
**Reported by:** client, on the Products page
**Screenshot:** `Debug/error finding.png`
**State:** ✅ Fixed — all four layers

## Error

```
item.costPrice?.toFixed is not a function
GET /products → 500
```

## Debug

⚠️ **One row was the whole problem.**

```
products.cost_price  declared REAL
Razor (Raz-01)       stored ''    typeof = TEXT
```

`''` is a string, strings have no `.toFixed`, so the whole route 500'd — not one
cell, the entire page.

⚠️ **Optional chaining did not save it.** `?.` skips `null` and `undefined`, not
`''`. The guard looked present but was not.

Four-link chain, none of them a guard:

1. Clearing `v-model.number` yields `''` — Vue's `.number` returns the original
   value when parsing fails, so an empty field is `''`, not `0`.
2. `body.costPrice ?? 0` — `??` catches `null`/`undefined` only, so `''` passed
   straight through.
3. SQLite uses **dynamic typing**. A `real` column accepted text silently. It is
   not a data-integrity guard and we were relying on it as one.
4. `.toFixed(2)` on `''` → TypeError → 500.

### ⚠️ A worse one, found while fixing this

`server/api/movements/index.post.ts` did:

```ts
let quantity = body.quantity;      // could be ''
const newStock = currentStock + quantity;
```

JavaScript `+` **concatenates** when either side is a string:

```
39 + ''      → "39"      → stored as TEXT in an INTEGER column
39 + 'abc'   → "39abc"
-Math.abs('') → 0         → silently zero, no error at all
```

⚠️ That corrupts the **stock ledger itself**, not just a display field.

## Solution — four layers

| # | Layer | File |
|---|---|---|
| 1 | Shared formatters, one place | `app/utils/format.ts` |
| 2 | API coercion + validation | `server/utils/numbers.ts` |
| 3 | Form validation | `app/utils/validation.ts` |
| 4 | Repair existing data | `migrations/0004_repair_numeric_text.sql` |

⚠️ **Layer 4 is not optional** — fixing the code without repairing the `Razor`
row leaves the page broken.

### Duplication removed while fixing

- 4 byte-identical `formatMoney` definitions → 1 shared helper
- 2 copies of the margin calculation → 1 `priceFromMargin`
- Validation duplicated across 4 endpoints → 1 `assertProductNumbers`

### ⚠️ Two mistakes made during the fix

1. Wrote the server guards, then **renamed the exports** (`numOrThrow` →
   `requireNumber`) without restarting. Nitro/Rollup caches the module graph, so
   every request 500'd with `not exported` until a restart.
2. Auto-import from `server/utils/` did **not** resolve for the new file, unlike
   `db.ts` and `id.ts`. Switched to explicit imports — unambiguous, and correct
   for a module that enforces a critical invariant.

## Verified

```
costPrice ""        → 400  Cost price must be a number (received "")
costPrice "abc"     → 400  Cost price must be a number (received "abc")
costPrice "1,000"   → 400  Cost price must be a number (received "1,000")
costPrice -5        → 400  Cost price cannot be less than 0
costPrice "1000"    → 200  accepted (numeric string is valid)
movement qty ""     → 400  Quantity must be a number (received "")
movement qty "abc"  → 400  Quantity must be a number (received "abc")

/products           → 200  (was 500)
bad numeric columns → 0 rows in products, variants, movements
```

## Prevention

- ⚠️ Never call `.toFixed()` on database data. Use `formatDecimal` / `formatMoney`.
- ⚠️ `??` is not validation. Coerce and validate at the API boundary.
- ⚠️ Never add numbers without validating first — `+` on a string concatenates.
- Run the type-guard query against the live database, not just in tests.

---

# 016 — Money and quantity were floats; the ledger did not explain the balances

**Date:** 2026-07-17
**Phase:** B2 (exact units) + Q-STOCKSRC-01 (ledger is truth)
**State:** ✅ Fixed — migrations `0005`, `0006` applied

## Error 1 — floats for money and quantity

```
products.cost_price        real
products.selling_price     real
products.stock_quantity    integer
stock_movements.quantity   integer
```

`REAL` is an IEEE 754 double: `0.1 + 0.2 = 0.30000000000000004`. Summing many
prices accumulates the error, and the dashboard's headline number is a valuation.

⚠️ **Quantity was worse than a float problem.** It was a hard limit. `3.5 yards of
fabric` could not be stored, and `requireInt` did `Math.round(2.7)` → `3` — a
**silent stock loss** of 0.3 yards with nobody told.

## Error 2 — the ledger could not explain the balances

⚠️ Found by the new invariant, not by a report:

```
BEFORE: 12 products whose ledger did not explain the balance
```

Every product was created with a stock quantity, but **no movement was ever
written for the opening balance**. The ledger only held the OUT movements. So:

```
Lining (White):  balance 39000 milli   ledger -6000 milli   missing 45000
```

The balance was right. The ledger was incomplete. This was always true — the
`stock_movements` table was never the single source of truth, it was an audit trail
that happened to omit the opening.

## Debug

⚠️ **SQLite has no `ALTER COLUMN TYPE`.** The first attempt used
`ALTER TABLE ... RENAME COLUMN`, which renames but keeps the original declared
type — so `cost_price_minor` was still declared `REAL`. The values were exact
(180000.0) but the schema and the database disagreed, and `typeof()` checks
flagged every row.

The fix is a **table rebuild**: create the new shape, copy with the rescale
applied, drop the old table, rename the new one. Child tables are rebuilt FIRST
because SQLite cannot drop a table that a live foreign key points at.

⚠️ **One test-harness failure was my own fault.** The first backfill test reported
"0 rows inserted" and it looked like a broken migration. The SQL was fine — my
splitter broke the statement on the `;` inside it. The insert ran correctly
standalone: 12 rows. ⚠️ **Verify the harness before you blame the migration.**

## Solution

| Migration | What |
|---|---|
| `0005_exact_units` | Money → kobo, quantity → milli-units, percent → basis points. Table rebuilds with rescale. |
| `0006_backfill_opening_balances` | Inserts the missing opening-balance movement for every product whose ledger does not explain its balance. Idempotent — it only inserts when the balance is unexplained. |

**The unit lives in the column name** (`cost_price_minor`, `stock_quantity_milli`),
and the conversion lives in the column type (`server/database/units.ts`), so the
app still passes and receives plain naira and whole units. A call site cannot
forget to convert, and raw SQL is caught by the name.

⚠️ **7 raw SQL sites bypass the column type** and had to be divided back out
(`SUM(cost_price_minor * stock_quantity_milli) / 100000.0`). Each is marked with a
comment. Missing one would have shown a valuation **100,000× too large**.

## Verified

```
create  costPrice 1234.56  -> DB 123456 kobo
create  stockQuantity 39.5 -> DB 39500 milli
read    -> 1234.56 / 2000.99 / 62.5 / 39.5 / 2.25    exact
fractional stock out: 3.5 - 1.25 = 2.25              exact
edit with stockQuantity 999 -> IGNORED, balance unchanged
ledger == balance for 12/12 products                  after 0006
dashboard total 149,870,000 milli == 1,498,700 naira  matches raw SQL
```

### Concurrency — the Q-CONC-01 fix, proven

The old code was read-then-write:

```ts
const currentStock = product.stockQuantity;   // READ
const newStock = currentStock + quantity;      // COMPUTE
if (newStock < 0) throw ...                   // CHECK
await db.update(...).set({ stockQuantity: newStock });  // WRITE
```

Two movements together both read the same balance, both computed, and both wrote
— so the ledger recorded two issues of 8 while the balance ended at 2 instead of
-6. D1 has no interactive transactions, so a row lock is unavailable.

The fix is **one atomic statement with the guard in the WHERE clause**:

```ts
db.update(products)
  .set({ stockQuantity: sql`${products.stockQuantity} + ${deltaMilli}` })
  .where(and(eq(id), sql`${products.stockQuantity} + ${deltaMilli} >= 0`))
  .returning(...)
```

```
2 parallel issues of 2.25 units, against a balance of 2.25:
  A -> 409 rejected
  B -> 200, newStock = 0
  final balance 0, never negative, ledger explains it
Repeated 5 times -> 5 passed, 0 failed
```

## Prevention

- ⚠️ **Never store money or a fractional quantity in a float.** Use the unit
  column types in `server/database/units.ts`.
- ⚠️ **Any raw SQL over a unit column must divide the unit back out.** The seven
  fixed sites are marked; new ones need the same care.
- ⚠️ **A cache column and a ledger must agree.** Assert it — `INV-X-010` now
  does, and it immediately caught 12 rows that had been wrong all along.

# 017 — Tax removal: a table rebuild would have cascade-deleted child rows

## Error

Removing the `taxes` table requires rebuilding `products` and `product_variants`
without their `tax_id` columns. SQLite cannot drop a column that a foreign key
points at, so the rebuild pattern is: create the new table, copy the rows, drop
the old table, rename the new one.

The first draft of `0007_remove_tax.sql` wrapped the rebuild in
`PRAGMA defer_foreign_keys = ON` and dropped the old tables. On a copy of the
live database **with foreign keys enabled** (production D1's default):

```
products       12 -> 12   OK
variants        2 -> 0    LOST
stock_movements 21 -> 0   LOST
product_media   7 -> 0    LOST
```

The data looked fine on the local dev database because foreign keys are **OFF**
there by default. Production would have silently destroyed the ledger.

## Debug

`PRAGMA defer_foreign_keys` defers *checking* constraints until commit. It does
**not** disable `ON DELETE CASCADE` actions — those still fire immediately when
the parent row is dropped. `PRAGMA foreign_keys = OFF` does disable cascades, but
it is a no-op inside a transaction, and NuxtHub applies migrations with
`db.batch(...)` (one transaction). So neither pragma is a safe escape hatch.

The cascade graph:

- `products` → `product_variants`, `product_media`, `media_blobs`,
  `stock_movements`, `supplier_prices`, `supplier_price_history`,
  `selling_price_history`, `variant_supplier_exclusions`
- `product_variants` → `selling_price_history`, `variant_supplier_exclusions`

Dropping `products` first therefore takes the entire catalogue with it.

## Solution

Migration `0007_remove_tax` now snapshots and restores:

1. Copy every child table into `_tax_rm_bak_*` tables.
2. Rebuild `products` **first**, then `product_variants` (parent before child, so
   no live FK points at a table being dropped).
3. Delete the child rows that were cascaded away.
4. Restore every child table from its snapshot.
5. Drop the snapshots.
6. Drop `taxes`.

The whole migration runs in NuxtHub's single `db.batch` transaction, so a
failure rolls back cleanly.

## Verified

Tested on two copies — foreign keys **ON** and **OFF**:

```
12 products · 2 variants · 21 movements · 7 media rows preserved exactly
valuation 37,300,000 kobo / 912,000 milli — unchanged
0 foreign-key violations · 0 leftover _tax_rm_bak_* tables
13 tables, same columns and FKs as the intended schema
```

Applied to the live local DB with FKs ON; ledger and balances still agree.

## Prevention

- ⚠️ **Never rebuild a parent table in SQLite without checking what cascades.**
  List the inbound FKs first (`PRAGMA foreign_key_list` on every table).
- ⚠️ **Test migrations with foreign keys ON.** The local D1 has them OFF by
  default; a migration that passes locally can still destroy production data.
- ⚠️ **`defer_foreign_keys` is not "cascades off".** It only defers constraint
  checks. Use snapshot/restore when children must survive a parent rebuild.

# 018 — D1 rejected a Date object inside a raw SQL template

**Area:** Database / Sales
**Severity:** High — every order creation failed
**Status:** RESOLVED

## Error

`POST /api/orders` returned 500 on the first paid order:

```
D1_TYPE_ERROR: Type 'object' not supported for value
'Sun Oct 25 2026 13:38:26 GMT+0100 (West Africa Standard Time)'
```

## Debug

`customers.first_order_at` is an INTEGER timestamp. The first-order aggregate was
written with Drizzle's `sql` template:

```ts
firstOrderAt: sql`COALESCE(${tables.customers.firstOrderAt}, ${now})`
```

Drizzle's custom column types encode values only when they pass through the
query builder's normal value path. A value interpolated into a `sql` template is
bound raw, so the `Date` reached D1 unchanged. D1 accepts strings, numbers, null
and booleans — not objects.

## Solution

Pass unix seconds explicitly whenever a `Date` goes into raw SQL:

```ts
const nowSeconds = Math.floor(now.getTime() / 1000)
firstOrderAt: sql`COALESCE(${tables.customers.firstOrderAt}, ${nowSeconds})`
```

The same rule applies to every `DEFAULT`/`COALESCE`/arithmetic site that bypasses
the typed insert path.

## Verified

Order creation succeeded after the fix; stock moved 10 → 8 and the customer
aggregate was written. A retry with the same `externalId` returned the existing
order and did **not** deduct stock again.

## Prevention

- ⚠️ **Raw SQL bypasses unit and timestamp encoders.** Pass numbers/strings, not
  `Date`, and divide money/quantity back out when reading aggregates.
- Temporary debug `console.log` statements were removed after verification.

---

# 019 — `openapi.json` still listed the deleted tax routes

**Area:** API contract / Tooling
**Severity:** Medium — contract drift, not runtime
**Status:** RESOLVED

## Error

`npm run test:openapi-sync` reported 11 missing sales operations **and** 4 extra
tax operations. The tax removal (017) deleted the routes but not the hand-written
spec.

## Solution

Removed `/api/taxes` and `/api/taxes/{id}` from `openapi.json` and added the 11
B4 operations under `customers`, `orders` and address tags.

## Verified

`npm run test:openapi-sync` now reports a matching route table.

## Prevention

- Run `npm run test:openapi-sync` after **any** route file is added, renamed or
  deleted. A stale spec is worse than no spec — schemathesis would fuzz routes
  that no longer exist.

---

# 020 — Two simultaneous `PUT paid` requests could leave a paid order with no stock deducted

**Area:** Sales / Orders / Concurrency
**Severity:** Critical — a paid order could consume no stock, or the loser could restore the winner's deduction
**Status:** RESOLVED

## Error

Two parallel `PUT /api/orders/:id {"status":"paid"}` calls with the same payment
reference both read the order as `draft`. Both posted an `out` movement, then the
unique `payments.reference` index failed one batch. The loser's compensation
restored a unit, leaving a `paid` order and a net-zero stock ledger:

```
stock 5 → 3 → 5, order paid, one payment, two out + two return movements
```

A second request also surfaced the raw `D1_ERROR: UNIQUE constraint failed`
instead of a client error.

## Root cause

`postOrderStock` checks for an existing `out` movement and then deducts — a
check-then-act sequence. D1 serialises writes, but both requests can pass the
check before either commits. The order update had no status guard either.

## Solution

The paid transition now takes an atomic claim before touching stock:

```ts
const claim = await db
  .update(tables.orders)
  .set({ status: 'payment_review', updatedAt: now })
  .where(and(eq(tables.orders.id, order.id), eq(tables.orders.status, order.status)))
  .returning({ id: tables.orders.id })

if (!claim.length) throw createError({ statusCode: 409, ... })
```

Only the winner posts stock and writes the payment. A stock failure or a failed
final batch restores the previous status, so the order never sticks in
`payment_review`. The final order update is also guarded by
`status = 'payment_review'`.

Payment creation now rejects a non-succeeded status (400) and an amount that
does not match the order total (409) **before** an order is written. A payment
reference that loses a cross-order race is translated from the raw
`UNIQUE constraint failed` error into a 409.

## Verified

- Two parallel `PUT paid` requests with one reference: one **200**, one **409**,
  one `out` movement, one payment, stock 5 → 4.
- A repeated sequential `PUT paid` returned 200 and did not deduct again.
- `qty 999` payment attempt: **409**, order reverted to `draft`, no payment,
  stock unchanged.
- Failed payment status: **400** and no customer or order created.
- Mismatched payment amount: **409** with `expected`/`received` and no order
  created.

## Prevention

- ⚠️ **Never use check-then-act for a one-shot side effect on D1.** Claim the
  row with a conditional `UPDATE … WHERE status = ? RETURNING`, then do the
  effect.
- Any compensation path must restore the previous status as well as stock, or a
  failed payment leaves the order uneditable.
- Add the parallel-request case to `INT-ORDER-002`; a sequential retry alone does
  not prove exactly-once.

---

# 021 — Staff customer search could confirm a hidden email or phone

**Area:** Customers / PII / Search
**Severity:** Medium — a `member` could use the search box as a contact-detail oracle
**Status:** RESOLVED

## Error

`GET /api/customers?search=draft@example.com` as a `member` matched the customer
whose email was correctly omitted from the response. The same applied to a
guessed phone number. The payload hid the value, but the result count and row
identity still confirmed it.

## Root cause

`server/api/customers/index.get.ts` built one search haystack from `name`,
`email` and `phone` for every role, then projected the contact fields away for
members. Filtering on a hidden column leaks the column.

## Solution

The haystack is now role-aware and derived from the same visibility decision as
the response:

- `admin`: `name`, `email`, `phone`, `city`
- `member`: `name` only

## Verified

- Member searching `draft@example.com`: **0 results**.
- Admin searching the same value: **1 result**.
- Member response keys remain `id`, `name`, `orderCount`, `totalSpent`,
  `firstOrderAt`, `lastOrderAt`, `segment` — no contact keys.
- Member `PUT /api/customers/:id`: **403**.

## Prevention

- Never filter, sort or count on a field the response hides. Build search from
  the projected fields, not the full row.
- Add a negative test for every hidden PII field: searching its exact value as a
  `member` must return zero.
