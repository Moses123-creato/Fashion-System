-- Backfill the OPENING BALANCE into the ledger.
--
-- ── Why ──────────────────────────────────────────────────────────────────────
-- The ledger became the single source of truth (Q-STOCKSRC-01). Every product
-- balance must be explainable as the sum of its movements.
--
-- The existing data does not satisfy that, and never did: products were created
-- with a stock quantity and no movement was written for it. The ledger only
-- recorded the OUT movements — the 'sewing - material used' rows — because
-- those are the only movements this project ever recorded.
--
-- So for a product holding 39 units with one out-movement of 6:
--
--     balance  = 39000 milli
--     ledger   = -6000 milli     (the single out-movement)
--     missing  = 45000 milli     (the opening balance, never recorded)
--
-- The balance is CORRECT. The ledger is incomplete. This migration writes the
-- missing piece.
--
-- ── What it does ─────────────────────────────────────────────────────────────
-- For every product, insert an 'in' movement of (current balance − sum of
-- existing movements), dated BEFORE the earliest existing movement, so the
-- ledger reads chronologically:
--
--     in  45000   0      -> 45000   Opening balance
--     out -6000  45000   -> 39000   sewing - material used
--
-- A product whose ledger already balances gets NO row — the WHERE clause below
-- skips it, so this is safe to re-run.
--
-- ⚠️ Idempotent by construction: the inserted row is excluded from the sum
-- that decides whether to insert.

INSERT INTO `stock_movements` (
  `id`, `product_id`, `type`, `quantity_milli`,
  `stock_before_milli`, `stock_after_milli`, `unit_cost_minor`,
  `reference`, `reason`, `supplier_id`, `created_at`
)
SELECT
  'mov_opening_' || substr(p.`id`, 6, 12),
  p.`id`,
  'in',
  p.`stock_quantity_milli` - COALESCE((
      SELECT SUM(s.`quantity_milli`) FROM `stock_movements` s
      WHERE s.`product_id` = p.`id`
    ), 0),
  0,
  p.`stock_quantity_milli` - COALESCE((
      SELECT SUM(s.`quantity_milli`) FROM `stock_movements` s
      WHERE s.`product_id` = p.`id`
    ), 0),
  p.`cost_price_minor`,
  NULL,
  'Opening balance',
  NULL,
  -- One second before the earliest existing movement, so the opening balance
  -- always sorts first. Fall back to the product's creation time.
  COALESCE(
    (SELECT MIN(s.`created_at`) FROM `stock_movements` s WHERE s.`product_id` = p.`id`) - 1,
    p.`created_at`
  )
FROM `products` p
WHERE p.`stock_quantity_milli` IS NOT NULL
  -- Only products whose ledger does NOT already explain the balance.
  AND p.`stock_quantity_milli` <> COALESCE((
      SELECT SUM(s.`quantity_milli`) FROM `stock_movements` s
      WHERE s.`product_id` = p.`id`
    ), 0);
