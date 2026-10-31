import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  schema: './server/database/schema.ts',
  // NuxtHub applies migrations from `server/database/migrations` by default
  // (`hub.database: true`, no override). Generating into `./migrations` produced
  // files that were never applied — 0010 only ran because it was copied by hand.
  out: './server/database/migrations',
});
