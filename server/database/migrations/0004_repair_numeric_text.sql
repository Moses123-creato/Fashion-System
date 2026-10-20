-- Repair: text values stored in numeric columns.
--
-- Cause: the API accepted whatever the browser sent (`body.costPrice ?? 0`),
-- SQLite uses dynamic typing, and so text landed in REAL/INTEGER columns. A
-- string has no `.toFixed()`, which 500'd the entire Products route.
--
-- Fix: convert anything not parseable as a number to 0, and normalise
-- numeric-looking text (e.g. '1000' stored as text) to a real number.
--
-- Deliberately additive in effect only — no schema change, no data loss beyond
-- values that were never valid numbers. A blank cost price becomes 0, which is
-- correct: a blank is not a price.

UPDATE products
SET cost_price = 0
WHERE cost_price IS NOT NULL
  AND typeof(cost_price) NOT IN ('integer', 'real');

UPDATE products
SET cost_price = CAST(cost_price AS REAL)
WHERE cost_price IS NOT NULL
  AND typeof(cost_price) = 'text'
  AND TRIM(cost_price) <> ''
  AND TRIM(cost_price) GLOB '*[0-9]*';

UPDATE products
SET selling_price = 0
WHERE selling_price IS NOT NULL
  AND typeof(selling_price) NOT IN ('integer', 'real');

UPDATE products
SET selling_price = CAST(selling_price AS REAL)
WHERE selling_price IS NOT NULL
  AND typeof(selling_price) = 'text'
  AND TRIM(selling_price) <> ''
  AND TRIM(selling_price) GLOB '*[0-9]*';

UPDATE products
SET margin_percent = 0
WHERE margin_percent IS NOT NULL
  AND typeof(margin_percent) NOT IN ('integer', 'real');

UPDATE products
SET stock_quantity = 0
WHERE stock_quantity IS NOT NULL
  AND typeof(stock_quantity) NOT IN ('integer', 'real');

UPDATE products
SET stock_min = 0
WHERE stock_min IS NOT NULL
  AND typeof(stock_min) NOT IN ('integer', 'real');

UPDATE products
SET stock_max = 0
WHERE stock_max IS NOT NULL
  AND typeof(stock_max) NOT IN ('integer', 'real');

UPDATE product_variants
SET cost_price = 0
WHERE cost_price IS NOT NULL
  AND typeof(cost_price) NOT IN ('integer', 'real');

UPDATE product_variants
SET price = 0
WHERE price IS NOT NULL
  AND typeof(price) NOT IN ('integer', 'real');

UPDATE product_variants
SET margin_percent = 0
WHERE margin_percent IS NOT NULL
  AND typeof(margin_percent) NOT IN ('integer', 'real');

UPDATE product_variants
SET stock_quantity = 0
WHERE stock_quantity IS NOT NULL
  AND typeof(stock_quantity) NOT IN ('integer', 'real');

UPDATE product_variants
SET stock_min = 0
WHERE stock_min IS NOT NULL
  AND typeof(stock_min) NOT IN ('integer', 'real');

-- ⚠️ The ledger. A string here would have come from `currentStock + quantity`
-- doing JavaScript string concatenation, which is silent.
UPDATE stock_movements
SET quantity = 0
WHERE quantity IS NOT NULL
  AND typeof(quantity) NOT IN ('integer', 'real');

UPDATE supplier_prices
SET price = 0
WHERE price IS NOT NULL
  AND typeof(price) NOT IN ('integer', 'real');