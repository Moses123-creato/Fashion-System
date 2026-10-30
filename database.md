# Database — Stockflow Platform & Structure

**Date:** 2026-10-07
**Purpose:** document exactly what database Stockflow uses, so multi-tenancy can be
chosen on evidence rather than assumption.

---

## 1. Platform — Answer First

| Question | Answer |
|---|---|
| **What engine?** | **SQLite 3.45.1** |
| **What product?** | **Cloudflare D1** — hosted, serverless SQLite at the edge |
| **What language?** | **SQL** |
| **What type?** | **Relational** — tables, foreign keys, joins, indexes |
| **Is it Postgres?** | ❌ **No** |
| **Is it Supabase?** | ❌ **No** |
| **Is it a vector database?** | ❌ **No** — no embeddings, no similarity search |
| **ORM** | **Drizzle ORM** |
| **Migration tool** | Drizzle Kit |
| **Hosting** | Cloudflare Workers / Pages via NuxtHub |

**In plain terms:** a normal relational database, the same family as Postgres or MySQL,
but the SQLite flavour — which is the world's most widely deployed database engine. It
runs inside Cloudflare's infrastructure rather than on its own server.

---

## 2. Why This Matters For The Choice

Both multi-tenancy options work on SQLite. Here is the honest comparison.

### Option 1 — Database per client

```
20 clients → 20 D1 databases

Client A → d1-aa11  (15 tables, ~2 products)
Client B → d1-bb22  (15 tables, 400 products)
Client C → d1-cc33  (15 tables)
```

| | |
|---|---|
| Isolation | ✅ **Perfect.** A bug in one client cannot leak into another |
| Backup | ✅ Independent per client |
| Delete a client | ✅ One command, no residue |
| Cost | ⚠️ D1 charges per database for storage and reads |
| Migrations | ⚠️ **Run against every database** |
| Query joins | ✅ Unaffected |

### Option 2 — One database, tenant ID column

```
20 clients → 1 D1 database

products
  id | tenant_id | name        | price
  ---+-----------+-------------+-------
  1  | tnt_a     | Ankara Dress| 45000
  2  | tnt_b     | Satin Gown  | 95000
```

| | |
|---|---|
| Isolation | ⚠️ **Application-enforced only.** One missing `WHERE` leaks data |
| Backup | ⚠️ One backup for everyone |
| Delete a client | ⚠️ Must find and purge every row |
| Cost | ✅ Cheapest |
| Migrations | ✅ Once |
| Query joins | ⚠️ Every query needs `AND tenant_id = ?` |

---

## 3. The Decision — Database Per Client ✅

**Chosen: Option 1. One database per client.**

### Why

**1. Safety.** Option 2 relies on every single query remembering the tenant filter.
Miss it once and one client's customers appear in another's dashboard. That is not a bug
you can catch in testing — it is a data breach, on a system holding customer names,
addresses and phone numbers.

**2. SQLite makes it cheap.** Postgres-per-client would mean 20 servers. D1 databases are
created by an API call, cost nothing until used, and SQLite handles boutique-scale data
comfortably — thousands of products and movements, not millions.

**3. Restoring a backup is trivial.** Client B's database is one file. With one shared
database, restoring means recovering everybody.

**4. No schema change.** Option 2 needs `tenant_id` on **15 tables**, plus every query,
every report, every export, every future table. Option 2 is more total work *and* less
safe.

⚠️ **What it costs:** migrations must run against every client database. Mitigated in
§7 — the migration journal records which ones have been applied.

---

## 4. What Does NOT Change

The same codebase serves every client. Only the database binding differs.

```
Client A  ──▶  wrangler.toml: database_id = d1-aa11
Client B  ──▶  wrangler.toml: database_id = d1-bb22
Client C  ──▶  wrangler.toml: database_id = d1-cc33

                    ▲
                    └── same Stockflow build
```

**No fork. No per-client code. No rebuilding.** This is what makes Stockflow sellable.

---

## 5. Current Schema — 21 Tables

| Table | Columns | FKs | Purpose |
|---|---|---|---|
| `products` | 19 | 2 | Main catalogue. Has `product_type` since migration 0001 |
| `product_variants` | 14 | 2 | Sizes and colours. Own stock and price |
| `product_media` | 13 | 1 | Photo/video metadata, visibility, soft delete |
| `stock_movements` | 12 | 3 | **The stock ledger. Sole source of truth** |
| `suppliers` | 12 | 0 | Supplier records |
| `supplier_prices` | 11 | 2 | Supplier-specific pricing |
| `categories` | 7 | 1 | Has `parentId` for nesting |
| `settings` | 8 | 0 | **Exactly one row.** `business_name`, currency, margins |
| `users` | 8 | 0 | Roles: admin / member / viewer |
| `selling_price_history` | 6 | 2 | Price change audit |
| `supplier_price_history` | 5 | 1 | Price audit |
| `variant_supplier_exclusions` | 4 | 2 | Supplier restrictions |
| `media_blobs` | 4 | 1 | Image/video bytes. Demo-grade until R2 |
| `customers` | 12 | 0 | Buyer record + order aggregates. PII projected by API |
| `addresses` | 11 | 1 | Delivery addresses; one default per customer |
| `orders` | 23 | 3 | Header, totals, status, payment status |
| `order_items` | 14 | 3 | Line snapshots — name, SKU, catalogue price, charged price, override reason |
| `payments` | 12 | 2 | Provider reference, amount and status |
| `returns` | 8 | 2 | Return header (table only, no API yet) |
| `return_items` | 6 | 2 | Returned quantity + restock flag |
| `discounts` | 13 | 0 | Coupon codes (table only, no API yet) |

### 5.1 Key Structural Facts

| Fact | Detail |
|---|---|
| `stock_movements` types | `in`, `out`, `adjustment`, `transfer`, `return` |
| Movement quantity | **Can be negative** — an OUT of 6 stores `-6000` milli-units |
| Stock quantity | Integer **milli-units** — 3.5 yards stores `3500` |
| Variant stock ownership | Migration `0009` moved parent stock to the first variant and zeroed the parent; effective stock sums variants first, then falls back to the parent |
| Manual-order audit | Migration `0010` adds `order_items.list_unit_price_minor` (catalogue price at sale) and `order_items.price_override_reason` (why the charged price differs) |
| Timestamps | Stored as **integer seconds**, not milliseconds |
| Money | Integer **kobo** via the `money()` column type |
| Settings rows | Exactly 1, `id = 1` |

---

## 6. Two Constraints To Be Aware Of

⚠️ **Recorded so nobody is surprised later.**

### 6.1 Stock quantity is an integer

```
products.stock_quantity   INTEGER
```

`3.5 yards of lining` **cannot** be stored. Solutions:

| Option | Trade-off |
|---|---|
| Fractional integers | Awkward for staff — "3.5" would display as "7 halves" |
| **A measurement column + quantity** | Clear, but a schema change |
| Store in smallest unit | Accurate but staff must think in inches |

⚠️ **Unresolved.** It is why spec `005` separates quantity from measurement, but the
storage side needs a decision before real material stock is entered.

### 6.2 Money is a float

```
products.cost_price    REAL
products.selling_price REAL
```

Floating point cannot represent currency exactly. For an inventory app that is tolerable;
for a payment ledger it is not.

✅ **Resolved by migration `0005_exact_units`.** Money and quantity are now
integer kobo / milli-units everywhere, including `orders` and `order_items`. The
old `REAL` note below is kept only as history.

---

## 7. Migrations

### 7.1 Current state

```
migrations/0000_ancient_stellaris.sql          ← initial, 14 statements
migrations/0001_brainy_jack_power.sql           ← added product_type
...
migrations/0007_remove_tax.sql                  ← dropped taxes + tax_id
migrations/0008_sales_structure.sql             ← customers, orders, payments, …
migrations/0009_variant_stock_ownership.sql     ← moved parent stock to first variant
migrations/0010_manual_price_override.sql       ← manual order price audit fields
```

⚠️ **Two folders exist.** See `Debug/backend.md` 008.

| Folder | Written by | Read by |
|---|---|---|
| `migrations/` | `npm run db:generate` | nothing at runtime |
| `server/database/migrations/` | copied manually | **the running server** |

⚠️ A migration written only to `migrations/` is **never applied**. After every
`db:generate`, the file must be copied to the server folder and the journal updated.

### 7.2 Rule

⚠️ **`0000_*` and `0001_*` files are never edited.** The live database has them applied.
Editing one causes schema drift. All changes are additive, via a new numbered file.

### 7.3 Per-client rollout

With one database per client, migration 0001 must reach **every** database:

| Method | Trade-off |
|---|---|
| Cloudflare D1 `remote_migrations` command | Manual, per client |
| **Track applied migrations per client** | Needs a small admin table |
| Re-run all migrations on each deploy | ⚠️ Must be idempotent |

✅ **The root and runtime journals now both track `0000–0010`.** The root snapshots
still cover only `0000–0003`, so `npm run db:generate` would produce incorrect SQL;
do not run it until the snapshots are rebuilt. The runtime migrations in
`server/database/migrations/` are the canonical, complete set.

---

## 8. Creating A Database Per Client

Planned flow — not built:

```
1. `npx wrangler d1 create <client>-stockflow-db`   → returns database_id
2. Run all migrations against it
3. Insert the settings row with business_name = client name
4. Create the admin user
5. Record the client in an admin table: name, database_id, plan, created_at
6. Client's storefront receives an API key bound to that database
```

⚠️ **Step 6 is the mechanism that makes it multi-tenant**: the API key determines which
database the request touches. No `tenant_id` anywhere.

---

## 9. Operational Facts

| | |
|---|---|
| Journal mode | WAL |
| Page size | 4096 bytes |
| Local dev | D1 through miniflare, file at `.data/hub/` |
| Local file size | ~135 KB |
| FK enforcement | **OFF by default** in SQLite. ⚠️ Enforced per-connection, not globally |

⚠️ **Foreign keys are declared but not enforced** in the local connection. Deletes can
leave orphans unless enforced explicitly. Worth tightening before real data.

---

## 10. Decision Summary

| # | Question | Answer |
|---|---|---|
| 1 | What engine? | SQLite 3.45.1 |
| 2 | What product? | Cloudflare D1 |
| 3 | Relational or vector? | **Relational** |
| 4 | Postgres or Supabase? | **Neither** |
| 5 | Multi-tenancy approach? | **Database per client** |
| 6 | Can this platform do both options? | **Yes** — §2 |

---

## 11. Open Database Questions

| # | Question | Blocks |
|---|---|---|
| 1 | How to store **fractional stock** — 3.5 yards? | Real material stock entry |
| 2 | How to track **applied migrations per client**? | Safe rollout of migration 0001 |
| 3 | Should money move to **integer minor units** in `products` too? | Correct pricing |
| 4 | Should foreign keys be **enforced**? | Data integrity on delete |
| 5 | Client self-signup, or manual provisioning? | Admin panel scope |
| 6 | Backup and restore procedure per client? | Data protection commitment |

---

## 12. Definition of Done — Multi-Tenancy

- [ ] Admin table: client name, `database_id`, plan, created date
- [ ] API key resolves to exactly one database
- [ ] New client provisioned by a documented flow
- [ ] Migrations tracked per client, none missed
- [ ] Client A cannot read Client B's data — proven by test
- [ ] Backup and restore tested for one client
- [ ] Same build serves every client, zero per-client code changes
