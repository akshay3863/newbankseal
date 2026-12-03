import 'server-only';

import { lt, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import { rateLimitCounters } from '@/db/schema';
import { logger } from '@/lib/logger';
import type { RateLimitStore } from './rate-limit';

/** Share of increments that also sweep expired rows, so the table needs no cron job. */
const SWEEP_PROBABILITY = 0.01;

/**
 * Rate-limit counters shared by every server instance (ADR D20).
 *
 * The in-process store counts per instance, so on a serverless host "5 sign-ins per 15
 * minutes" means 5 per instance that happens to answer. One upsert per check fixes that
 * without adding a service: the increment, and the decision to start a new window, happen
 * in a single statement, so concurrent requests cannot both read the old count.
 *
 * The window is timed by the database's clock, which all instances share.
 *
 * If the database cannot answer, `fallback` counts instead. Failing open would remove the
 * limit exactly when something is wrong; failing closed would lock everyone out of pages
 * that do not need the database.
 */
export function createPostgresRateLimitStore(fallback: RateLimitStore): RateLimitStore {
  return {
    async increment(key, windowMs) {
      try {
        const expiry = sql`now() + ${windowMs} * interval '1 millisecond'`;
        const expired = sql`${rateLimitCounters.expiresAt} <= now()`;
        const [row] = await db
          .insert(rateLimitCounters)
          .values({ key, count: '1', windowStartedAt: sql`now()`, expiresAt: expiry })
          .onConflictDoUpdate({
            target: rateLimitCounters.key,
            set: {
              count: sql`case when ${expired} then '1' else (${rateLimitCounters.count}::int + 1)::text end`,
              windowStartedAt: sql`case when ${expired} then now() else ${rateLimitCounters.windowStartedAt} end`,
              expiresAt: sql`case when ${expired} then ${expiry} else ${rateLimitCounters.expiresAt} end`,
            },
          })
          .returning({ count: rateLimitCounters.count, expiresAt: rateLimitCounters.expiresAt });
        if (!row) throw new Error('rate-limit upsert returned no row');

        if (Math.random() < SWEEP_PROBABILITY) {
          await db.delete(rateLimitCounters).where(lt(rateLimitCounters.expiresAt, sql`now()`));
        }
        return { count: Number(row.count), resetAt: row.expiresAt.getTime() };
      } catch (error) {
        logger.error('rate_limit.store_unavailable', { error });
        return fallback.increment(key, windowMs);
      }
    },

    async reset(key) {
      await fallback.reset(key);
      try {
        await db.delete(rateLimitCounters).where(sql`${rateLimitCounters.key} = ${key}`);
      } catch (error) {
        // The caller has succeeded at what the limit guarded; a stale counter only makes
        // the next attempts stricter.
        logger.error('rate_limit.store_unavailable', { error });
      }
    },
  };
}
