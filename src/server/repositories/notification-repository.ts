import 'server-only';

import { and, asc, desc, eq, gte, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  banks,
  cities,
  emailSuppressions,
  listings,
  notificationDeliveries,
  notificationPreferences,
  savedSearches,
  users,
  watchlistItems,
  type NotificationDelivery,
} from '@/db/schema';
import type { SavedSearchFilters } from '@/domain/account';
import type { AdminDelivery } from '@/domain/admin/notification';
import { MAX_PAGE, MAX_PER_PAGE, type PaginatedResult } from '@/domain/api';
import { displayAuction, displayAuctionColumn, displayAuctionJoin } from './auction-sql';
import { publicScope } from './listing-repository';

// --- Suppressed addresses -------------------------------------------------------------

export async function isSuppressed(email: string): Promise<boolean> {
  const [row] = await db
    .select({ email: emailSuppressions.emailNormalized })
    .from(emailSuppressions)
    .where(eq(emailSuppressions.emailNormalized, email.trim().toLowerCase()))
    .limit(1);
  return Boolean(row);
}

export async function suppress(emails: readonly string[], reason: 'bounce' | 'complaint'): Promise<void> {
  if (emails.length === 0) return;
  await db
    .insert(emailSuppressions)
    .values(emails.map((email) => ({ emailNormalized: email.trim().toLowerCase(), reason })))
    .onConflictDoNothing();
}

// --- Deliveries -----------------------------------------------------------------------

export interface DeliveryKey {
  userId: string;
  eventType: 'auction_reminder' | 'saved_search_digest' | 'broadcast_email' | 'broadcast_push';
  idempotencyKey: string;
  broadcastId?: string;
}

/**
 * Take responsibility for one email. The row is written before anything is sent, and the
 * unique key lets one run through: a second run, or an overlapping one, gets nothing back.
 * The exception is a failed send whose time to retry has come.
 */
export async function claimDelivery(key: DeliveryKey, now: Date): Promise<{ id: string; attempts: number } | null> {
  const [row] = await db
    .insert(notificationDeliveries)
    .values({ ...key, attempts: 1 })
    .onConflictDoUpdate({
      target: notificationDeliveries.idempotencyKey,
      set: { status: 'pending', attempts: sql`${notificationDeliveries.attempts} + 1`, nextAttemptAt: null, updatedAt: now },
      setWhere: and(eq(notificationDeliveries.status, 'failed'), lte(notificationDeliveries.nextAttemptAt, now)),
    })
    .returning({ id: notificationDeliveries.id, attempts: notificationDeliveries.attempts });
  return row ?? null;
}

export async function findDeliveryStatus(idempotencyKey: string): Promise<NotificationDelivery['status'] | null> {
  const [row] = await db
    .select({ status: notificationDeliveries.status })
    .from(notificationDeliveries)
    .where(eq(notificationDeliveries.idempotencyKey, idempotencyKey))
    .limit(1);
  return row?.status ?? null;
}

export async function finishDelivery(
  id: string,
  result: Pick<typeof notificationDeliveries.$inferInsert, 'status' | 'providerMessageId' | 'lastError' | 'nextAttemptAt' | 'sentAt'>,
): Promise<void> {
  await db
    .update(notificationDeliveries)
    .set({ ...result, updatedAt: new Date() })
    .where(eq(notificationDeliveries.id, id));
}

/** Emails only: the limit it serves is the mail provider's, and browser notifications are not mail. */
export async function countSentSince(since: Date): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(notificationDeliveries)
    .where(and(gte(notificationDeliveries.sentAt, since), ne(notificationDeliveries.eventType, 'broadcast_push')));
  return row?.total ?? 0;
}

// --- Who to write to ------------------------------------------------------------------

/**
 * Only an active account with a confirmed address. Anyone can sign up with someone else's
 * address, and must not be able to turn on emails to it.
 */
const reachable = and(eq(users.status, 'active'), isNotNull(users.emailVerifiedAt), isNull(users.deletedAt));

export interface ReminderCandidate {
  userId: string;
  email: string;
  fullName: string;
  auctionId: string;
  startsAt: Date;
  emdDeadlineAt: Date | null;
  listing: { slug: string; title: string; cityName: string; bankName: string };
}

/** Saved listings whose auction starts by `before`, soonest first, not yet dealt with. */
export async function findReminderCandidates(now: Date, before: Date, limit: number): Promise<ReminderCandidate[]> {
  const key = sql`'auction_reminder:' || ${users.id}::text || ':' || ${displayAuctionColumn('id')}::text`;
  const rows = await db
    .select({
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
      auctionId: displayAuction.id,
      startsAt: displayAuction.startsAt,
      emdDeadlineAt: sql<Date | null>`${displayAuctionColumn('emd_deadline_at')}`.mapWith((value) => new Date(value)),
      slug: listings.slug,
      title: listings.title,
      cityName: cities.name,
      bankName: banks.name,
    })
    .from(watchlistItems)
    .innerJoin(users, and(eq(users.id, watchlistItems.userId), reachable))
    .innerJoin(
      notificationPreferences,
      and(eq(notificationPreferences.userId, users.id), eq(notificationPreferences.auctionReminders, true)),
    )
    .innerJoin(listings, eq(listings.id, watchlistItems.listingId))
    .innerJoin(cities, eq(cities.id, listings.cityId))
    .innerJoin(banks, eq(banks.id, listings.bankId))
    .innerJoin(displayAuctionJoin(now), sql`true`)
    .where(
      and(
        publicScope(),
        sql`${displayAuctionColumn('status')} = 'UPCOMING'`,
        sql`${displayAuctionColumn('starts_at')} <= ${before.toISOString()}::timestamptz`,
        sql`not exists (select 1 from ${notificationDeliveries} d where d.idempotency_key = ${key} and d.status <> 'failed')`,
      ),
    )
    .orderBy(sql`${displayAuctionColumn('starts_at')} asc`, asc(users.id))
    .limit(limit);

  return rows.flatMap(({ slug, title, cityName, bankName, startsAt, ...row }) =>
    startsAt ? [{ ...row, startsAt, listing: { slug, title, cityName, bankName } }] : [],
  );
}

export interface DueSearch {
  id: string;
  name: string;
  filters: SavedSearchFilters;
  /** Start of the window this digest covers. */
  since: Date;
  userId: string;
  email: string;
  fullName: string;
}

/** Searches whose owner wants emails and whose last digest is old enough, longest-waiting first. */
export async function findDueSearches(dailyBefore: Date, weeklyBefore: Date, limit: number): Promise<DueSearch[]> {
  const since = sql<Date>`coalesce(${savedSearches.lastNotifiedAt}, ${savedSearches.createdAt})`.mapWith((value) => new Date(value));
  const due = (frequency: 'daily' | 'weekly', before: Date) =>
    and(eq(savedSearches.frequency, frequency), sql`${since} <= ${before.toISOString()}::timestamptz`);
  return db
    .select({
      id: savedSearches.id,
      name: savedSearches.name,
      filters: savedSearches.filters,
      since,
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
    })
    .from(savedSearches)
    .innerJoin(users, and(eq(users.id, savedSearches.userId), reachable))
    .innerJoin(
      notificationPreferences,
      and(eq(notificationPreferences.userId, users.id), eq(notificationPreferences.savedSearchDigests, true)),
    )
    .where(and(eq(savedSearches.alertsEnabled, true), or(due('daily', dailyBefore), due('weekly', weeklyBefore))))
    .orderBy(asc(since), asc(savedSearches.id))
    .limit(limit);
}

export async function markSearchNotified(searchId: string, at: Date): Promise<void> {
  await db.update(savedSearches).set({ lastNotifiedAt: at }).where(eq(savedSearches.id, searchId));
}

// --- Admin log ------------------------------------------------------------------------

export async function findDeliveries(filters: {
  status?: NotificationDelivery['status'];
  page: number;
  perPage: number;
}): Promise<PaginatedResult<AdminDelivery>> {
  const page = Math.min(Math.max(filters.page, 1), MAX_PAGE);
  const perPage = Math.min(Math.max(filters.perPage, 1), MAX_PER_PAGE);
  const where = filters.status ? eq(notificationDeliveries.status, filters.status) : undefined;

  const [rows, totals] = await Promise.all([
    db
      .select({ delivery: notificationDeliveries, email: users.email })
      .from(notificationDeliveries)
      .innerJoin(users, eq(users.id, notificationDeliveries.userId))
      .where(where)
      .orderBy(desc(notificationDeliveries.createdAt), asc(notificationDeliveries.id))
      .limit(perPage)
      .offset((page - 1) * perPage),
    db.select({ total: sql<number>`count(*)::int` }).from(notificationDeliveries).where(where),
  ]);

  const total = totals[0]?.total ?? 0;
  return {
    items: rows.map(({ delivery, email }) => ({
      id: delivery.id,
      email,
      eventType: delivery.eventType,
      status: delivery.status,
      attempts: delivery.attempts,
      lastError: delivery.lastError,
      createdAt: delivery.createdAt.toISOString(),
    })),
    total,
    page,
    perPage,
    totalPages: Math.max(1, Math.ceil(total / perPage)),
  };
}
