-- Older variant products kept their opening balance on the parent row, while
-- variants started at zero. Stock is now owned by the variant, so move that
-- parent balance to the first variant and record it in the ledger.
--
-- The parent balance is not deleted. It is set to zero after the transfer, so
-- readers that use the variant sum and the ledger agree.

INSERT INTO `stock_movements` (
  `id`, `product_id`, `variant_id`, `type`, `quantity_milli`,
  `stock_before_milli`, `stock_after_milli`, `unit_cost_minor`,
  `reference`, `reason`, `supplier_id`, `created_at`
)
SELECT
  'mov_varopen_' || substr(p.`id`, 6, 12),
  p.`id`,
  v.`id`,
  'in',
  p.`stock_quantity_milli`,
  COALESCE(v.`stock_quantity_milli`, 0),
  COALESCE(v.`stock_quantity_milli`, 0) + p.`stock_quantity_milli`,
  COALESCE(v.`cost_price_minor`, p.`cost_price_minor`, 0),
  NULL,
  'Opening balance (moved to variant)',
  p.`supplier_id`,
  COALESCE(
    (SELECT MIN(s.`created_at`) FROM `stock_movements` s WHERE s.`product_id` = p.`id`) - 1,
    p.`created_at`
  )
FROM `products` p
JOIN `product_variants` v ON v.`id` = (
  SELECT v2.`id`
  FROM `product_variants` v2
  WHERE v2.`product_id` = p.`id`
  ORDER BY v2.`created_at`, v2.`id`
  LIMIT 1
)
WHERE p.`stock_quantity_milli` IS NOT NULL
  AND p.`stock_quantity_milli` <> 0;

UPDATE `product_variants`
SET `stock_quantity_milli` = COALESCE(`stock_quantity_milli`, 0) + (
  SELECT p.`stock_quantity_milli`
  FROM `products` p
  WHERE p.`id` = `product_variants`.`product_id`
)
WHERE `id` IN (
  SELECT v.`id`
  FROM `product_variants` v
  JOIN `products` p ON p.`id` = v.`product_id`
  WHERE p.`stock_quantity_milli` IS NOT NULL
    AND p.`stock_quantity_milli` <> 0
    AND v.`id` = (
      SELECT v2.`id`
      FROM `product_variants` v2
      WHERE v2.`product_id` = p.`id`
      ORDER BY v2.`created_at`, v2.`id`
      LIMIT 1
    )
);

UPDATE `products`
SET `stock_quantity_milli` = 0
WHERE `stock_quantity_milli` IS NOT NULL
  AND `stock_quantity_milli` <> 0
  AND EXISTS (
    SELECT 1 FROM `product_variants` v WHERE v.`product_id` = `products`.`id`
  );
