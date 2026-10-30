---
tags: [agent-chats, qa]
updated: 2026-10-25
---

# Questions and Answers — Agent Chats

## Q: Is B4 done?

**A: Yes — 2026-10-25.** Tables, APIs, stock integration, dashboard reads and the
three sales-facing pages are live and verified over HTTP.

## Q: Does placing an order reduce stock?

**A: Yes, once.** Stock posts when the order becomes `paid`, `fulfilled` or
`closed` (or is created in one of those states). Draft and confirmed do not.
Cancelling a posted order writes a `return` movement.

## Q: What stops a double deduction?

**A:** Three guards: `orders.external_id` unique, `payments.reference` unique, and
an existing-`out`-movement check per order line. A retried create returns the
existing order; a retried paid update posts nothing new.

## Q: Does staff see customer phone/email?

**A: No.** `member` responses omit `email`, `phone` and address keys entirely.
`admin` sees the full record. Verified with a real member session.

## Q: What is still unfinished?

**A:** Deploy (B7), R2 media (B3), Paystack (B5), multi-tenancy (B1), and the test
suite — 0 of 70 invariants have automated tests. Five were verified manually.

## Q: Does the manifest match reality?

**A:** `npm run test:manifest` → 17 entities, 59 API operations, 70 invariants,
0 open questions. `npm run test:openapi-sync` → 59 operations in sync.

## Q: What migration number is B4?

**A:** `0008_sales_structure.sql`. `0007` is `remove_tax`.

## Q: What broke during B4?

**A:** A raw `Date` in a `COALESCE` broken customer aggregates (`D1_TYPE_ERROR`);
fixed by passing unix seconds. The OpenAPI spec also still listed deleted tax
routes; fixed and now guarded by `test:openapi-sync`.

## Q: Do we commit?

**A:** Not without explicit approval. Current changes are uncommitted.

## Q: Where is the Obsidian vault?

**A:** In this repo: `Agent Chats/`. The Windows path
`C:\Users\USER\Obsidian Brain\Agent Chats\01 Inbox` is not reachable from this
Linux environment.

## Links

- [[00 - Progress]]
- [[04 - Decisions Taken]]
