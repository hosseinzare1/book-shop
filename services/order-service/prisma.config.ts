// Prisma 7 config: the connection URL lives here (not in schema.prisma).
// ORDER_DB_URL is only needed for `prisma migrate`; `prisma generate` works without it.
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.ORDER_DB_URL ?? '' },
});
