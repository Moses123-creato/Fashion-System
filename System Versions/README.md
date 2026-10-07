# System Versions

Each folder documents one version of the product: what it does, the problem it solves, and how to talk about it.

## Structure

```
System Versions/
├── V1/
│   ├── V1-overview.md     ← customer-facing. Problem → solution → features
│   └── V1-features.md     ← technical detail, status, what is not built
```

**Rule:** `V1-overview.md` is the one to show or read from. `V1-features.md` is the honest reference.

---

## V1 — Stock Control

**For:** women's fashion boutique & apparel stores
**Replaces:** spreadsheets, notebooks, paper

| | |
|---|---|
| **Problem** | The spreadsheet does not understand sizes, stock goes out without being written down, and the count drifts. The loss is real but invisible — the customer just goes elsewhere. |
| **Solution** | Every item, every size and every movement in one place, updating itself. Open it and you see what you have, what is low, and what it is worth. |
| **Audience** | A boutique owner who has outgrown the spreadsheet and is losing stock without noticing. |
| **Bar to entry** | None. If they can use WhatsApp, they can use this. |

**Headline features:** size variants · full stock ledger · low-stock alerts · live valuation · suppliers and price history · analytics · staff roles · phone access

---

## What is deliberately not stated here

⚠️ Two omissions on purpose:

1. **No mention of the upstream project.** This is built on MIT-licensed open-source OpenStock. `LICENSE` must stay in anything delivered — a commercial licence does not apply.
2. **No claims we cannot prove.** Every feature listed as working has been verified in the running app. Designed-but-unbuilt items are marked as such in `V1-features.md`, not sold as capabilities.

---

## Adding a version

When V2 starts, create `V2/` and follow the same shape:
- `V2-overview.md` — customer-facing, problem → solution
- `V2-features.md` — technical detail and honest status

⚠️ Do not plan version boundaries in advance. Confirm them from what owners actually ask for in the interviews.