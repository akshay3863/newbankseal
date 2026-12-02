import 'server-only';

import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import { notificationPreferences, savedSearches, watchlistItems, type SavedSearchRow } from '@/db/schema';
import {
  DEFAULT_NOTIFICATION_PREFERENCE,
  type AlertFrequency,
  type NotificationPreference,
  type SavedSearch,
  type SavedSearchFilters,
} from '@/domain/account';

/**
 * Writes and reads of a user's own data (05): saved listings, saved searches, alert
 * preferences.
 *
 * Every function takes the owner's id first and filters on it in the same statement as
 * the row id. "Another user's row" and "no such row" therefore look identical — both
 * affect nothing — and the service answers 404 for either, so a caller cannot even
 * confirm that someone else's saved search exists.
 */

// --- Saved listings (`watchlist_items`, ADR D2) ----------------------------------------

/** Idempotent: saving twice is one row. Returns whether a new row was written. */
export async function insertSavedListing(userId: string, listingId: string): Promise<boolean> {
  const inserted = await db
    .insert(watchlistItems)
    .values({ userId, listingId })
    .onConflictDoNothing({ target: [watchlistItems.userId, watchlistItems.listingId] })
    .returning({ id: watchlistItems.id });
  return inserted.length > 0;
}

export async function deleteSavedListing(userId: string, listingId: string): Promise<void> {
  await db.delete(watchlistItems).where(and(eq(watchlistItems.userId, userId), eq(watchlistItems.listingId, listingId)));
}

export async function countSavedListings(userId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(watchlistItems)
    .where(eq(watchlistItems.userId, userId));
  return row?.total ?? 0;
}

/** Which of `listingIds` the user has saved — for rendering Save buttons in their state. */
export async function findSavedListingIds(userId: string, listingIds: readonly string[]): Promise<Set<string>> {
  if (listingIds.length === 0) return new Set();
  const rows = await db
    .select({ listingId: watchlistItems.listingId })
    .from(watchlistItems)
    .where(and(eq(watchlistItems.userId, userId), sql`${watchlistItems.listingId} = any(${[...listingIds]}::uuid[])`));
  return new Set(rows.map((row) => row.listingId));
}

// --- Saved searches ------------------------------------------------------------------

const FREQUENCY_TO_DB = { DAILY: 'daily', WEEKLY: 'weekly' } as const satisfies Record<AlertFrequency, string>;
const FREQUENCY_FROM_DB = { daily: 'DAILY', weekly: 'WEEKLY' } as const satisfies Record<string, AlertFrequency>;

function toSavedSearch(row: SavedSearchRow): SavedSearch {
  return {
    id: row.id,
    name: row.name,
    filters: row.filters,
    frequency: FREQUENCY_FROM_DB[row.frequency],
    alertsEnabled: row.alertsEnabled,
    lastNotifiedAt: row.lastNotifiedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function findSavedSearches(userId: string): Promise<SavedSearch[]> {
  const rows = await db
    .select()
    .from(savedSearches)
    .where(eq(savedSearches.userId, userId))
    .orderBy(asc(savedSearches.createdAt), asc(savedSearches.id));
  return rows.map(toSavedSearch);
}

export async function countSavedSearches(userId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(savedSearches)
    .where(eq(savedSearches.userId, userId));
  return row?.total ?? 0;
}

export interface SavedSearchValues {
  name: string;
  filters: SavedSearchFilters;
  frequency: AlertFrequency;
  alertsEnabled: boolean;
}

export async function insertSavedSearch(userId: string, values: SavedSearchValues): Promise<SavedSearch> {
  const [row] = await db
    .insert(savedSearches)
    .values({ userId, ...values, frequency: FREQUENCY_TO_DB[values.frequency] })
    .returning();
  if (!row) throw new Error('saved search insert returned no row');
  return toSavedSearch(row);
}

/** Null when the user owns no search with this id. */
export async function updateSavedSearch(
  userId: string,
  id: string,
  changes: Partial<SavedSearchValues>,
): Promise<SavedSearch | null> {
  const { frequency, ...rest } = changes;
  const [row] = await db
    .update(savedSearches)
    .set({ ...rest, ...(frequency ? { frequency: FREQUENCY_TO_DB[frequency] } : {}), updatedAt: new Date() })
    .where(and(eq(savedSearches.userId, userId), eq(savedSearches.id, id)))
    .returning();
  return row ? toSavedSearch(row) : null;
}

/** Whether a row was deleted — false when the user owns no search with this id. */
export async function deleteSavedSearch(userId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(savedSearches)
    .where(and(eq(savedSearches.userId, userId), eq(savedSearches.id, id)))
    .returning({ id: savedSearches.id });
  return deleted.length > 0;
}

// --- Notification preferences ----------------------------------------------------------

/** A user with no row has every optional email off — the default is consent withheld. */
export async function findNotificationPreference(userId: string): Promise<NotificationPreference> {
  const [row] = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId))
    .limit(1);
  if (!row) return DEFAULT_NOTIFICATION_PREFERENCE;
  return {
    auctionReminders: row.auctionReminders,
    savedSearchDigests: row.savedSearchDigests,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function upsertNotificationPreference(
  userId: string,
  changes: Partial<Pick<NotificationPreference, 'auctionReminders' | 'savedSearchDigests'>>,
): Promise<NotificationPreference> {
  const updatedAt = new Date();
  const [row] = await db
    .insert(notificationPreferences)
    .values({ userId, ...DEFAULT_PREFERENCE_COLUMNS, ...changes, updatedAt })
    .onConflictDoUpdate({ target: notificationPreferences.userId, set: { ...changes, updatedAt } })
    .returning();
  if (!row) throw new Error('notification preference upsert returned no row');
  return {
    auctionReminders: row.auctionReminders,
    savedSearchDigests: row.savedSearchDigests,
    updatedAt: row.updatedAt.toISOString(),
  };
}

const DEFAULT_PREFERENCE_COLUMNS = {
  auctionReminders: DEFAULT_NOTIFICATION_PREFERENCE.auctionReminders,
  savedSearchDigests: DEFAULT_NOTIFICATION_PREFERENCE.savedSearchDigests,
};
