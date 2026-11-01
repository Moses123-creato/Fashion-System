-- Roadmap B9 — storefront order intake.
--
-- `orders.payment_reference` records the payment provider's checkout reference
-- when the website opens an order, i.e. before the money is confirmed. B11's
-- webhook matches on it, so it cannot live only on `payments` (that row is
-- written when money settles).
--
-- UNIQUE so a replayed checkout cannot open a second order. SQLite allows many
-- NULLs in a unique index, so staff orders without a provider reference are
-- unaffected.
--
-- ⚠️ The new `status` value `'unmatched'` needs NO DDL: `orders.status` is plain
-- TEXT with no CHECK constraint. Only the Drizzle enum and the runtime
-- allowlists gate it.

ALTER TABLE `orders` ADD COLUMN `payment_reference` text;
CREATE UNIQUE INDEX `idx_orders_payment_reference` ON `orders` (`payment_reference`);
