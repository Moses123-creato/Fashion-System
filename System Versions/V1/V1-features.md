# V1 — Feature Reference

**For:** women's fashion boutique & apparel stores
**Purpose:** technical detail behind `V1-overview.md`

---

## Built and working

| # | Capability | Where | Status |
|---|---|---|---|
| 1 | Products with size variants | `product_variants` | ✅ |
| 2 | Categories | `categories` | ✅ |
| 3 | Suppliers | `suppliers` | ✅ |
| 4 | Supplier pricing per product/variant | `supplier_prices` | ✅ |
| 5 | Supplier price history | `supplier_price_history` | ✅ |
| 6 | Which supplier supplies which variant | `variant_supplier_exclusions` | ✅ |
| 7 | Stock movement ledger | `stock_movements` | ✅ |
| 8 | Low-stock detection | `stockMin` threshold | ✅ |
| 9 | Live stock valuation | `SUM(costPrice × stockQuantity)` | ✅ |
| 10 | Selling price history | `selling_price_history` | ✅ |
| 11 | Tax rates | `taxes` | ✅ |
| 12 | Users and 3 roles | `admin` · `member` · `viewer` | ✅ |
| 13 | Settings (currency etc.) | `settings` | ✅ |
| 14 | Dashboard stats | `/api/dashboard/stats` | ✅ |
| 15 | Dashboard charts | `/api/dashboard/charts` | ✅ |
| 16 | Global search | header | ✅ |

### Movement types the ledger accepts
`in` · `out` · `adjustment` · `transfer` · `return`

### Inventory protection
- **Viewer role cannot change stock.** Server middleware blocks all `POST`/`PUT`/`PATCH`/`DELETE` for viewers — not just hidden buttons.
- **Stock cannot go negative.** The movement endpoint rejects an out that would take stock below zero.
- **`adminOnlyPaths`** restricts user management to admins.

---

## Designed, not yet built

| Capability | Status |
|---|---|
| Orders + order items | Schema not started |
| Customers + customer creation | Schema not started |
| Purchases / purchase orders | Schema not started |
| Returns | Schema not started — ledger already supports `return` |
| Combined Analytics report | Designed in Stitch, not built |
| WooCommerce sync | Designed (`05-customer-research/woocommerce-integration.md`) |
| Multi-store / multi-tenant | Blocked on architecture decision |
| Customer / supplier / movement pages | Designed in Stitch, not built |

---

## What V1 deliberately does not do

| Not included | Why |
|---|---|
| Online storefront | WooCommerce handles this |
| Payments | WooCommerce handles this |
| Multi-location transfers | Ledger supports `transfer`; full multi-store waits on the tenancy decision |
| Customer loyalty / CRM | Planned, not in V1 |

---

## Screens designed and ready to build

12 screens exist in the Stitch project and are exported locally.

```
Clients Review/
01 - Ella - Analytics.png
02 - Ella - Categories.png
03 - Ella - Customers.png
04 - Ella - Inventory.png
05 - Ella - Sign In.png
06 - Ella - Overview Dashboard.png
07 - Ella - Product Detail - Satin Evening Gown.png
08 - Ella - Products List.png
09 - Ella - Purchases.png
10 - Ella - Returns.png
11 - Ella - Settings.png
12 - Ella - Suppliers.png
```

Source HTML: `Ella inventory_stitch_new_project_init/`

---

## Future versions

| Version | Focus | Trigger |
|---|---|---|
| **V2** | Sales: orders, customers, returns, WooCommerce sync | Interview validation |
| **V3** | Multi-store; scaling to other boutiques | Architecture decision |
| **V4** | Revenue intelligence: abandoned carts, forecasting | Depends on order history |

⚠️ Version boundaries are provisional. They should be confirmed by what owners actually ask for in the interviews — not planned in advance.