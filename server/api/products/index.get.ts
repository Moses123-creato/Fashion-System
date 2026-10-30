import { desc } from 'drizzle-orm';

export default defineEventHandler(async () => {
  const db = useDB();

  const products = await db.query.products.findMany({
    orderBy: [desc(tables.products.createdAt)],
    with: {
      category: true,
      supplier: true,
      variants: {
        with: {
          supplier: true,
        },
      },
    },
  });

  return products;
});
