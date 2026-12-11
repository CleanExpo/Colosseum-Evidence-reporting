import 'dotenv/config'
import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  // Generating the client needs no database, so a fresh `npm ci` works without DATABASE_URL.
  // Commands that touch the database still fail loudly when it is missing,
  // and the app itself requires it at start-up (lib/server/env.ts).
  datasource: { url: process.env.DATABASE_URL ?? '' },
})
