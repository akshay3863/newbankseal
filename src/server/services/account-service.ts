import 'server-only';

import type { PaginatedResult } from '@/domain/api';
import type { AccountOverview, NotificationPreference, SavedSearch } from '@/domain/account';
import type { SavedListingCard } from '@/domain/listing';
import { conflict, notFound, unauthenticated } from '@/lib/errors';
import type {
  CreateSavedSearchInput,
  UpdateNotificationPreferenceInput,
  UpdateSavedSearchInput,
} from '@/lib/validation/account';
import type { SessionContext } from '@/server/auth/session';
import * as account from '@/server/repositories/account-repository';
import { findSavedListingCards, isPublicListingId } from '@/server/repositories/listing-repository';

/**
 * Use-cases behind `/api/me/**` (05). Routes have already checked the permission; these
 * functions take the owner from the session and nowhere else.
 *
 * The per-user caps are abuse limits, not product limits: they bound how much one account
 * can make the digest job do. A check-then-insert can overshoot by a request or two under
 * concurrency, which is acceptable for that purpose.
 */

export const MAX_SAVED_LISTINGS = 500;
export const MAX_SAVED_SEARCHES = 20;

function ownerId(session: SessionContext | null): string {
  // `defineRoute` has already required a permission, so this cannot fire through a
  // route; it keeps a future caller from passing a null session by mistake.
  if (!session) throw unauthenticated();
  return session.user.id;
}

// --- Saved listings ----------------------------------------------------------------------

export function listSavedListings(
  session: SessionContext | null,
  paging: { page: number; perPage: number },
): Promise<PaginatedResult<SavedListingCard>> {
  return findSavedListingCards(ownerId(session), paging);
}

/**
 * Save a public listing. Idempotent: saving one already saved succeeds without a second
 * row. A draft or unknown id is a 404 — the same answer, so ids cannot be probed.
 */
export async function saveListing(session: SessionContext | null, listingId: string): Promise<{ created: boolean }> {
  const userId = ownerId(session);
  if (!(await isPublicListingId(listingId))) throw notFound();

  if ((await account.countSavedListings(userId)) >= MAX_SAVED_LISTINGS) {
    throw conflict(`You can save up to ${MAX_SAVED_LISTINGS} listings. Remove some to save more.`);
  }

  return { created: await account.insertSavedListing(userId, listingId) };
}

/** Idempotent: removing a listing that is not saved is not an error. */
export async function unsaveListing(session: SessionContext | null, listingId: string): Promise<void> {
  await account.deleteSavedListing(ownerId(session), listingId);
}

/** Null when signed out: the Save buttons then lead to sign-in. */
export async function getSavedListingIds(session: SessionContext | null): Promise<string[] | null> {
  return session ? account.findSavedListingIds(session.user.id) : null;
}

/** What `/account` opens with: the next auctions the user is following, and their alerts. */
export async function getAccountOverview(session: SessionContext | null): Promise<AccountOverview> {
  const userId = ownerId(session);
  const [upcoming, savedCount, searches, preference] = await Promise.all([
    findSavedListingCards(userId, { page: 1, perPage: 4, upcomingFirst: true }),
    account.countSavedListings(userId),
    account.findSavedSearches(userId),
    account.findNotificationPreference(userId),
  ]);
  return {
    upcoming: upcoming.items,
    savedCount,
    searchCount: searches.length,
    remindersOn: preference.auctionReminders,
    digestsOn: preference.savedSearchDigests && searches.some((search) => search.alertsEnabled),
  };
}

// --- Saved searches ---------------------------------------------------------------------

export function listSavedSearches(session: SessionContext | null): Promise<SavedSearch[]> {
  return account.findSavedSearches(ownerId(session));
}

export async function createSavedSearch(session: SessionContext | null, input: CreateSavedSearchInput): Promise<SavedSearch> {
  const userId = ownerId(session);
  if ((await account.countSavedSearches(userId)) >= MAX_SAVED_SEARCHES) {
    throw conflict(`You can keep up to ${MAX_SAVED_SEARCHES} saved searches. Delete one to add another.`);
  }
  return account.insertSavedSearch(userId, input);
}

/** Another user's search and a missing one are both a 404. */
export async function updateSavedSearch(
  session: SessionContext | null,
  id: string,
  input: UpdateSavedSearchInput,
): Promise<SavedSearch> {
  const updated = await account.updateSavedSearch(ownerId(session), id, input);
  if (!updated) throw notFound();
  return updated;
}

export async function deleteSavedSearch(session: SessionContext | null, id: string): Promise<void> {
  if (!(await account.deleteSavedSearch(ownerId(session), id))) throw notFound();
}

// --- Notification preferences ------------------------------------------------------------

export function getNotificationPreference(session: SessionContext | null): Promise<NotificationPreference> {
  return account.findNotificationPreference(ownerId(session));
}

export function updateNotificationPreference(
  session: SessionContext | null,
  input: UpdateNotificationPreferenceInput,
): Promise<NotificationPreference> {
  return account.upsertNotificationPreference(ownerId(session), input);
}
