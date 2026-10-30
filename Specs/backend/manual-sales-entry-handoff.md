# Manual Sales Entry — Agent Handoff

**Updated:** 2026-10-27
**Branch:** `new-client-design`
**Status:** IMPLEMENTED — build-verified; runtime acceptance tests pending.
**Spec:** `Specs/backend/manual-sales-entry.md`
**Test log:** `Test/front-end/test.md` — Run 20 records the verified build and compliance checks.
**Schema/migrations:** `database.md`
**Progress:** `progress.md`

---

## 1. Read these first

| Order | File | Why |
|---|---|---|
| 1 | `Specs/backend/manual-sales-entry.md` | Source of truth: scope, locked decisions, API contract, acceptance criteria |
| 2 | `Test/front-end/test.md` | What has actually been run; Run 19 is the latest record |
| 3 | `database.md` | 21-table schema and migration history `0000–0010` |
| 4 | `progress.md` | Current project status and next focus |

No MD5 checksums are used. These are the Markdown handoff files.

---

## 2. What is done

- `/orders/new` manual order form with inline customer creation.
- `/orders/:id` order detail with status actions and price-override display.
- `/orders` “New order” entry point and links to detail.
- Shared `app/utils/orders.ts` helpers.
- Backend support through the existing `POST /api/orders` → `createOrder()` path:
  manual channel, customer/address resolution, price-override audit,
  pickup/delivery, payment references, PII projections, stock handling.
- Compliance fixes:
  - Orphan-customer cleanup via `cleanupCreatedCustomer` and a guarded
    `NOT EXISTS` order check; address failure path wrapped in `try/catch`.
  - Spec column name corrected to the live `list_unit_price_minor`.
  - Root `migrations/meta/_journal.json` rebuilt to entries `0–10`.
- Runtime check: invalid address returned `400`; customer count stayed `3 → 3`;
  orders stayed `3`; no orphan customer.
- `npm run build` — exit `0`.
- `npm run test:manifest` — PASS, 70 invariants.
- `npm run test:openapi-sync` — PASS, “60 operations match the route table.”
- Run 20 recorded in `Test/front-end/test.md`.
- `database.md` updated for `0010`, the 14-column `order_items`, and the
  root/runtime journal state.

---

## 3. What remains

1. **Run the manual-sales acceptance tests** from the spec:
   draft/paid creation, stock effects, payment, conflicts, override audit,
   pickup/delivery, member PII.
2. **Optional UI fixes**:
   - `/orders/new` shows one stock figure at `app/pages/orders/new.vue:649`
     instead of both product and variant stock.
   - Detail uses `clearNuxtData('orders-list')` instead of an immediate
     `refreshNuxtData`.
3. **Fix the typecheck toolchain** before relying on it as a gate.

---

## 4. Blockers and cautions

- **Do not run `npm run db:generate`.**
  - `drizzle.config.ts` writes to `migrations/` and diffs against root
    snapshots that stop at `0003`.
  - That would regenerate wrong SQL for changes already applied in `0004–0010`.
  - The deploy/runtime path is `server/database/migrations/`, whose journal is
    complete (`0–10`). Clients are not affected by the stale root snapshots.
- **`npx nuxi typecheck` is broken in this environment.**
  - Error: `Error [ERR_PACKAGE_PATH_NOT_EXPORTED]: Package subpath './lib/tsc' is
    not defined by "exports" in
    /home/moses/.npm/_npx/cb6709e40eb1fb08/node_modules/typescript/package.json`
  - Cause: `npx` pulls `vue-tsc@3.3.13` with `typescript@7.0.2`; Node `v24.21.0`.
  - Build is the gate until the toolchain is pinned.
- **No commits without explicit user approval.**
- The dev server is stopped. Restart with:
  `setsid npm run dev > /tmp/opencode/nuxt-dev.log 2>&1 < /dev/null &`
- Local admin credentials are in `progress.md`; do not copy them into new files.

---

## 5. Key files

| File | Role |
|---|---|
| `Specs/backend/manual-sales-entry.md` | Manual entries source of truth |
| `Test/front-end/test.md` | Test-run log; Run 20 records the verified build |
| `database.md` | Schema and migration notes |
| `progress.md` | Project status |
| `server/utils/sales.ts` | `cleanupCreatedCustomer`, address cleanup, order pipeline |
| `server/api/orders/index.post.ts` | Create-order API |
| `server/api/orders/[id].get.ts` | Order detail / PII projection |
| `server/api/orders/[id].put.ts` | Status transitions |
| `server/api/orders/index.get.ts` | Order list |
| `app/pages/orders/new.vue` | Manual order form |
| `app/pages/orders/[id].vue` | Order detail |
| `app/pages/orders/index.vue` | Order list |
| `app/utils/orders.ts` | Shared order helpers |
| `server/database/schema.ts` | `listUnitPrice: money('list_unit_price_minor')`, `priceOverrideReason` |
| `migrations/0010_manual_price_override.sql` | Root migration |
| `server/database/migrations/0010_manual_price_override.sql` | Runtime migration |
| `migrations/meta/_journal.json` | Root journal `0–10` |
| `server/database/migrations/meta/_journal.json` | Runtime journal `0–10` |
| `drizzle.config.ts` | `out: './migrations'` — do not regenerate |
| `testkit.manifest.ts` | Manifest gate |
| `openapi.json` | OpenAPI sync gate |

---

## 6. Verification commands

```bash
npm run build
npm run test:manifest
npm run test:openapi-sync
```

Expected: build exit `0`; manifest 70 invariants; OpenAPI “60 operations match
the route table.”

Do not use `npx nuxi typecheck` as a pass/fail gate until its toolchain issue is
fixed.

---

## 7. Suggested next steps

1. Read the spec and the Run 20 entry.
2. Run the acceptance tests from §10 of the spec; record real results only.
3. Fix or pin the typecheck toolchain.
4. Ask the user before committing.
