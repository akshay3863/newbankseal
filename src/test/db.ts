import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/db/schema';

/**
 * An in-process Postgres for tests (ADR D19, 02 acceptance).
 *
 * Every database test gets a fresh PGlite instance with the real migration folder
 * applied, so "the migration applies to an empty database" is exercised by every run,
 * and no test can reach Neon — there is no connection string anywhere in this path.
 *
 * Repositories import `db` from `@/db/client`; a test swaps it for this one with
 * `vi.mock('@/db/client', ...)`. The query builder is the same across drivers, so the
 * code under test is the code that ships.
 */

export type TestDb = PgliteDatabase<typeof schema> & { $client: PGlite };

const MIGRATIONS = fileURLToPath(new URL('../db/migrations', import.meta.url));

export async function createTestDb(): Promise<TestDb> {
  const client = new PGlite();
  const db = drizzle(client, { schema }) as TestDb;
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db;
}
