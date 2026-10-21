/**
 * Unit-aware column types.
 *
 * Money and quantity are stored as EXACT integers. Floating point cannot
 * represent most decimal fractions (`0.1 + 0.2 = 0.30000000000000004`), and
 * summing many of them accumulates the error. For an inventory system whose
 * headline number is a valuation, that is not acceptable.
 *
 * ── Money: integer minor units (kobo) ──────────────────────────────────────
 *   ₦4,500.50  →  450050
 *   Stored as INTEGER. The app still passes and receives plain naira; the
 *   conversion happens in the column type, so no call site can forget it.
 *
 * ── Quantity: integer milli-units ─────────────────────────────────────────
 *   3.5 yards  →  3500
 *   Needed because raw materials are sold in fractions. Storing 3.5 as a
 *   float reintroduces the same drift one level down.
 *
 * ── Percentage: integer basis points ─────────────────────────────────────
 *   33.45%     →  3345
 *
 * ⚠️ The COLUMN NAME carries the unit (`cost_price_minor`, `stock_quantity_milli`).
 * That is deliberate: if a future code path reads or writes these columns
 * without going through the type, the name gives it away, and a wrong unit is
 * 100× out rather than subtly wrong.
 *
 * ⚠️ Raw SQL (`sql` templates) bypasses these conversions — it operates on the
 * stored integers. Every such query must divide back out. They are marked
 * with a comment at each site.
 */

import { customType } from 'drizzle-orm/sqlite-core';

/** Integer minor units (kobo). The app-facing value is naira. */
export const money = customType<{ data: number; driverData: number }>({
  dataType() {
    return 'integer';
  },
  toDriver(value) {
    // Round rather than truncate: 1074.925 must not become 1074.92.
    return Math.round(value * 100);
  },
  fromDriver(value) {
    return value / 100;
  },
});

/** Integer milli-units. The app-facing value is whole units. */
export const quantity = customType<{ data: number; driverData: number }>({
  dataType() {
    return 'integer';
  },
  toDriver(value) {
    return Math.round(value * 1000);
  },
  fromDriver(value) {
    return value / 1000;
  },
});

/** Integer basis points. The app-facing value is a percentage. */
export const percent = customType<{ data: number; driverData: number }>({
  dataType() {
    return 'integer';
  },
  toDriver(value) {
    return Math.round(value * 100);
  },
  fromDriver(value) {
    return value / 100;
  },
});
