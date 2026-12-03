/**
 * Database seed.
 *
 * Idempotent: every insert is an upsert on the natural key, so running it twice is
 * safe and it can be used to refresh reference data after a schema change.
 *
 * Run with: `npm run db:seed`
 */
import 'dotenv/config';

import { drizzle } from 'drizzle-orm/neon-http';
import { neon } from '@neondatabase/serverless';
import * as schema from './schema';
import { insertSeedData } from './seed-run';

const connectionString = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;

if (!connectionString) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env.local and add your Neon connection string.');
  process.exit(1);
}

if (process.env.NODE_ENV === 'production' && process.env.ALLOW_PRODUCTION_SEED !== 'true') {
  console.error('Refusing to seed a production database. Set ALLOW_PRODUCTION_SEED=true if this is intentional.');
  process.exit(1);
}

insertSeedData(drizzle(neon(connectionString), { schema }))
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exit(1);
  });
