import 'server-only';

import { neonConfig, Pool } from '@neondatabase/serverless';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/neon-serverless';
import type { PgQueryResultHKT, PgTransaction } from 'drizzle-orm/pg-core';
import ws from 'ws';
import { getDatabaseUrl } from '@/lib/env';
import * as schema from './schema';

/**
 * Interactive transactions for admin writes (02: "transaction boundaries").
 *
 * The HTTP driver in `client.ts` serves reads well but cannot hold a transaction open
 * across statements, and a listing write is several: the listing, its slug, its auction
 * events. Those must land together or not at all, so writes go through a WebSocket pool.
 *
 * The pool lives for one transaction and is closed after it. A module-level pool would
 * keep sockets open across serverless invocations that may be frozen between requests,
 * which is the failure Neon's guidance warns against; a write path this infrequent does
 * not need connection reuse.
 */

export type WriteTx = PgTransaction<PgQueryResultHKT, typeof schema, ExtractTablesWithRelations<typeof schema>>;

// Node 22+ has a global WebSocket; older runtimes need the `ws` package (ADR D19).
if (typeof WebSocket === 'undefined') {
  neonConfig.webSocketConstructor = ws;
}

/** Set by `demo-database.ts`, which has no Neon to open a socket to. */
const demo = globalThis as { __bankSealDemoTransaction?: typeof withTransaction };

export async function withTransaction<T>(work: (tx: WriteTx) => Promise<T>): Promise<T> {
  if (demo.__bankSealDemoTransaction) return demo.__bankSealDemoTransaction(work);

  const pool = new Pool({ connectionString: getDatabaseUrl() });
  try {
    const db = drizzle(pool, { schema });
    return await db.transaction((tx) => work(tx as unknown as WriteTx));
  } finally {
    await pool.end();
  }
}
