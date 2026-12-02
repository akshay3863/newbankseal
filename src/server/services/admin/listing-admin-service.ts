import 'server-only';

import { revalidateTag } from 'next/cache';
import { withTransaction, type WriteTx } from '@/db/transaction';
import type { NewListing } from '@/db/schema';
import {
  findPublishBlockers,
  PUBLISH_BLOCKER_LABEL,
  type AdminListingDetail,
  type AdminListingRow,
  type AdminListingStats,
} from '@/domain/admin/listing';
import type { PaginatedResult } from '@/domain/api';
import { deriveAuctionStatus, type AuctionEvent } from '@/domain/auction';
import { canTransition, type ListingStatus } from '@/domain/listing-status';
import { AppError, conflict, notFound, validationFailed } from '@/lib/errors';
import { logger } from '@/lib/logger';
import {
  auctionTermIssues,
  type AdminListingQuery,
  type CreateAdminListingInput,
  type CreateAuctionEventInput,
  type ListingStatusAction,
  type UpdateAdminListingInput,
  type UpdateAuctionEventInput,
} from '@/lib/validation/admin-listing';
import { requirePermission } from '@/server/auth/rbac';
import type { SessionContext } from '@/server/auth/session';
import * as repo from '@/server/repositories/admin-listing-repository';
import { recordAudit, type AuditAction, type AuditEntry } from '@/server/services/audit-service';

/**
 * Admin write side of listings and auction events (02: "Admin CRUD in isolated server
 * service with create/update/publish/unpublish, unique slug handling, transaction
 * boundaries, audit logs").
 *
 * Every function checks its own permission, even though the `/api/admin/**` routes
 * declare one too: admin pages call these directly (ADR D13), and a service that trusts
 * its caller to have checked is one forgotten check away from an open write.
 *
 * Each write runs in one transaction that starts by locking the listing row, so the rules
 * — transitions, publish checks, which auction terms are history — are checked against
 * the state the write actually lands on. The audit row and cache invalidation follow the
 * commit: auditing a write that rolled back would record something that never happened.
 */

type Session = SessionContext | null;
type Context = AuditEntry['context'];

/** Slugs a listing may not take because a static route answers at that path. */
const RESERVED_SLUGS = new Set(['ask', 'new', 'edit', 'search']);
/** Room for a `-NNN` suffix inside the 200-character column. */
const SLUG_BASE_MAX = 180;
const WRITE_ATTEMPTS = 3;

// --- Reads ----------------------------------------------------------------------------

// `async` so a refused permission is a rejected promise, like every other failure here.
export async function listAdminListings(
  session: Session,
  query: AdminListingQuery,
): Promise<PaginatedResult<AdminListingRow>> {
  requirePermission(session, 'listing:read_any');
  return repo.findAdminListings(query);
}

export async function getAdminListingStats(session: Session): Promise<AdminListingStats> {
  requirePermission(session, 'listing:read_any');
  return repo.countAdminListingStats();
}

export async function getAdminListing(session: Session, id: string): Promise<AdminListingDetail> {
  requirePermission(session, 'listing:read_any');
  const detail = await repo.findAdminListingDetail(id);
  if (!detail) throw notFound();
  return detail;
}

// --- Listings -------------------------------------------------------------------------

/**
 * A new listing, always as a DRAFT. The slug comes from title, locality and city with a
 * numeric suffix on collision (ADR D4); the reference number is random. Both are unique
 * in the database, so a concurrent create that picked the same value fails on the index
 * and this retries with a fresh pick.
 */
export async function createListingDraft(
  session: Session,
  input: CreateAdminListingInput,
  context?: Context,
): Promise<AdminListingDetail> {
  requirePermission(session, 'listing:create');

  const id = await retryOnUniqueClash(() =>
    withTransaction(async (tx) => {
      const cityName = await findCityOrFail(tx, input.cityId);
      await assertCatalog(tx, { bankId: input.bankId, categoryId: input.categoryId ?? null });

      const base = slugBase(input.title, input.locality ?? null, cityName);
      const slug = nextFreeSlug(base, await repo.findTakenSlugs(tx, base));

      const row = await repo.insertListing(tx, {
        ...listingColumns(input),
        title: input.title,
        assetType: input.assetType,
        bankId: input.bankId,
        cityId: input.cityId,
        areaSqft: toSquareFeet(input.areaValue ?? null, input.areaUnit ?? null),
        slug,
        referenceNo: newReferenceNo(),
        status: 'draft',
        createdById: session.user.id,
      });
      return row.id;
    }),
  );

  await audit(session, 'listing.created', id, context, { fields: changedKeys(input) });
  return detailOrFail(id);
}

/**
 * A partial edit. Before first publish the slug follows the title, locality and city;
 * after it, the slug changes only when the admin sets one, and the old one keeps
 * answering with a 301 (ADR D4).
 */
export async function updateListing(
  session: Session,
  id: string,
  input: UpdateAdminListingInput,
  context?: Context,
): Promise<AdminListingDetail> {
  requirePermission(session, 'listing:update_any');
  const { expectedUpdatedAt, slug: requestedSlug, ...fields } = input;

  const outcome = await retryOnUniqueClash(() =>
    withTransaction(async (tx) => {
      const row = await lockOrFail(tx, id);
      if (expectedUpdatedAt && Date.parse(expectedUpdatedAt) !== row.updatedAt.getTime()) {
        throw conflict('This listing was changed by someone else. Reload it to see their changes, then try again.');
      }

      const next = { ...row, ...listingColumns(fields) };
      if ((next.areaValue === null) !== (next.areaUnit === null)) {
        throw validationFailed({ areaUnit: ['Give the area together with its unit'] });
      }
      // A published listing keeps meeting the publish checks while it stays public.
      if (row.status === 'published' && !next.description?.trim()) {
        throw validationFailed({ description: ['A published listing needs a description'] });
      }
      await assertCatalog(tx, {
        bankId: fields.bankId,
        categoryId: fields.categoryId ?? undefined,
      });
      const cityName = fields.cityId ? await findCityOrFail(tx, fields.cityId) : null;

      const changed = Object.keys(fields).filter((key) =>
        key === 'areaValue'
          ? differs(numberOrNull(row.areaValue), numberOrNull(next.areaValue))
          : differs(row[key as keyof typeof row], next[key as keyof typeof next]),
      );

      let slug = row.slug;
      const frozen = row.publishedAt !== null;
      if (requestedSlug && requestedSlug !== row.slug) {
        if (RESERVED_SLUGS.has(requestedSlug) || (await repo.slugTakenByAnother(tx, requestedSlug, row.id))) {
          throw validationFailed({ slug: ['That address is already in use. Choose another.'] });
        }
        slug = requestedSlug;
        // Never public, never linked: a draft's old slug needs no redirect.
        if (frozen) await repo.moveSlug(tx, row.id, row.slug, slug);
      } else if (!requestedSlug && !frozen && ['title', 'locality', 'cityId'].some((key) => changed.includes(key))) {
        // Omitting `slug` lets a draft's address follow its title; sending one pins it.
        const base = slugBase(next.title, next.locality, cityName ?? (await findCityOrFail(tx, next.cityId)));
        if (!ownsBase(row.slug, base)) {
          const taken = await repo.findTakenSlugs(tx, base);
          taken.delete(row.slug);
          slug = nextFreeSlug(base, taken);
        }
      }
      if (slug !== row.slug) changed.push('slug');
      if (changed.length === 0) return { changed, wasPublic: false };

      await repo.updateListingRow(tx, row.id, {
        ...listingColumns(fields),
        areaSqft: toSquareFeet(numberOrNull(next.areaValue), next.areaUnit),
        slug,
        updatedAt: new Date(),
      });
      return { changed, wasPublic: row.status === 'published' };
    }),
  );

  if (outcome.changed.length > 0) {
    // Field names only: values can include the borrower's name, which is personal data.
    await audit(session, 'listing.updated', id, context, { fields: outcome.changed });
    if (outcome.wasPublic) invalidatePublicListings();
  }
  return detailOrFail(id);
}

const ACTION_TARGET: Record<ListingStatusAction, ListingStatus> = {
  publish: 'PUBLISHED',
  unpublish: 'DRAFT',
  close: 'CLOSED',
  cancel: 'CANCELLED',
  reinstate: 'DRAFT',
};

/** Actions that name where they come from as well as where they go. */
const ACTION_SOURCE: Partial<Record<ListingStatusAction, ListingStatus>> = {
  unpublish: 'PUBLISHED',
  reinstate: 'CANCELLED',
};

const ACTION_AUDIT: Record<ListingStatusAction, AuditAction> = {
  publish: 'listing.published',
  unpublish: 'listing.unpublished',
  close: 'listing.closed',
  cancel: 'listing.cancelled',
  reinstate: 'listing.reinstated',
};

/**
 * Move a listing through its lifecycle (ADR D7, `LISTING_TRANSITIONS`). Repeating an
 * action that already took effect is a no-op, so a double-clicked Publish is harmless.
 * Publishing re-runs the publish checks every time, including when re-opening a CLOSED
 * listing, because the data may have changed since it was last public.
 */
export async function changeListingStatus(
  session: Session,
  id: string,
  action: ListingStatusAction,
  context?: Context,
): Promise<AdminListingDetail> {
  requirePermission(session, 'listing:publish');
  const target = ACTION_TARGET[action];

  const outcome = await withTransaction(async (tx) => {
    const row = await lockOrFail(tx, id);
    const from = repo.STATUS_FROM_DB[row.status];
    if (from === target) return null;

    const source = ACTION_SOURCE[action];
    if ((source && from !== source) || !canTransition(from, target)) {
      throw conflict(`A ${from.toLowerCase()} listing cannot be moved to ${target.toLowerCase()}.`);
    }

    const now = new Date();
    if (target === 'PUBLISHED') {
      const events = (await repo.findAuctionRows(tx, row.id)).map((event) => asEvent(event, now));
      const blockers = findPublishBlockers(row, events);
      if (blockers.length > 0) {
        throw new AppError('CONFLICT', 'This listing is not ready to publish.', {
          expose: true,
          fieldErrors: { publish: blockers.map((blocker) => PUBLISH_BLOCKER_LABEL[blocker]) },
        });
      }
    }

    await repo.updateListingRow(tx, row.id, {
      status: repo.STATUS_TO_DB[target],
      // First publish freezes the slug (ADR D4); later publishes keep the original date.
      publishedAt: target === 'PUBLISHED' ? (row.publishedAt ?? now) : row.publishedAt,
      updatedAt: now,
    });
    return { from, touchesPublic: from === 'PUBLISHED' || target === 'PUBLISHED' };
  });

  if (outcome) {
    await audit(session, ACTION_AUDIT[action], id, context, { from: outcome.from, to: target });
    if (outcome.touchesPublic) invalidatePublicListings();
  }
  return detailOrFail(id);
}

/**
 * Soft delete. A published listing must be unpublished first — deleting is the one
 * action that cannot be undone from the admin, so it is never one click from public.
 * The slug stays reserved: a deleted listing's URL is never handed to another asset.
 */
export async function deleteListing(session: Session, id: string, context?: Context): Promise<void> {
  requirePermission(session, 'listing:delete');

  await withTransaction(async (tx) => {
    const row = await lockOrFail(tx, id);
    if (row.status === 'published') throw conflict('Unpublish this listing before deleting it.');
    const now = new Date();
    await repo.updateListingRow(tx, row.id, { deletedAt: now, updatedAt: now });
  });

  await audit(session, 'listing.deleted', id, context);
}

// --- Auction events -------------------------------------------------------------------

const TERM_KEYS = [
  'bankId',
  'reservePriceInr',
  'emdAmountInr',
  'bidIncrementInr',
  'startsAt',
  'endsAt',
  'emdDeadlineAt',
] as const;

/**
 * Record a new auction event — the first notice, or a re-offer after a failed sale. A
 * re-offer never edits the earlier event (02: "do not overwrite prior events"); it is
 * marked a re-auction when an earlier event on the listing has ended.
 */
export async function addAuctionEvent(
  session: Session,
  listingId: string,
  input: CreateAuctionEventInput,
  context?: Context,
): Promise<AdminListingDetail> {
  requirePermission(session, 'auction:manage');

  const outcome = await withTransaction(async (tx) => {
    const listing = await lockOrFail(tx, listingId);
    const now = new Date();
    if (input.bankId && !(await repo.bankExists(tx, input.bankId))) {
      throw validationFailed({ bankId: ['Choose a bank from the list'] });
    }
    assertVerifiedInPast(input.lastVerifiedAt, now);
    if (listing.status === 'published' && !input.noticeUrl) throw noticeRequired();

    const events = await repo.findAuctionRows(tx, listing.id);
    const row = await repo.insertAuction(tx, {
      listingId: listing.id,
      bankId: input.bankId ?? listing.bankId,
      reservePricePaise: inrToPaise(input.reservePriceInr),
      emdAmountPaise: inrToPaise(input.emdAmountInr),
      bidIncrementPaise: input.bidIncrementInr === null ? null : inrToPaise(input.bidIncrementInr),
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      emdDeadlineAt: input.emdDeadlineAt,
      isReauction: events.some((event) => deriveAuctionStatus(event, now) === 'ENDED'),
      noticeUrl: input.noticeUrl,
      sourceReference: input.sourceReference,
      lastVerifiedAt: input.lastVerifiedAt,
      publicContact: input.publicContact,
      createdById: session.user.id,
    });
    return { auctionId: row.id, isPublic: listing.status === 'published' };
  });

  await audit(session, 'auction.created', outcome.auctionId, context, { listingId }, 'auction');
  if (outcome.isPublic) invalidatePublicListings();
  return detailOrFail(listingId);
}

/**
 * Amend an event. Until it starts, anything may be corrected. Once it has started its
 * terms are history and only its provenance — notice link, reference, verification
 * date, public contact — can still be fixed; a changed reserve or date is a new event.
 */
export async function updateAuctionEvent(
  session: Session,
  listingId: string,
  auctionId: string,
  input: UpdateAuctionEventInput,
  context?: Context,
): Promise<AdminListingDetail> {
  requirePermission(session, 'auction:manage');

  const outcome = await withTransaction(async (tx) => {
    const listing = await lockOrFail(tx, listingId);
    const now = new Date();
    const row = (await repo.findAuctionRows(tx, listing.id)).find((event) => event.id === auctionId);
    if (!row) throw notFound();

    const status = deriveAuctionStatus(row, now);
    if (status === 'CANCELLED') throw conflict('This auction was cancelled. Its record is kept as history.');

    const current = {
      bankId: row.bankId,
      reservePriceInr: paiseToInr(row.reservePricePaise),
      emdAmountInr: paiseToInr(row.emdAmountPaise),
      bidIncrementInr: row.bidIncrementPaise === null ? null : paiseToInr(row.bidIncrementPaise),
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      emdDeadlineAt: row.emdDeadlineAt,
      noticeUrl: row.noticeUrl,
      sourceReference: row.sourceReference,
      lastVerifiedAt: row.lastVerifiedAt,
      publicContact: row.publicContact,
    };
    const next = { ...current, ...withoutUndefined(input) };
    const changed = (Object.keys(input) as Array<keyof typeof current>).filter((key) => differs(current[key], next[key]));
    if (changed.length === 0) return { changed, isPublic: false };

    if (status !== 'UPCOMING' && changed.some((key) => (TERM_KEYS as readonly string[]).includes(key))) {
      throw conflict('This auction has started, so its terms are history. Add a new auction event for a re-offer.');
    }
    const issues = auctionTermIssues(next);
    if (Object.keys(issues).length > 0) throw validationFailed(issues);
    if (input.bankId && input.bankId !== row.bankId && !(await repo.bankExists(tx, input.bankId))) {
      throw validationFailed({ bankId: ['Choose a bank from the list'] });
    }
    assertVerifiedInPast(input.lastVerifiedAt ?? null, now);
    if (listing.status === 'published' && !next.noticeUrl) throw noticeRequired();

    await repo.updateAuctionRow(tx, row.id, {
      bankId: next.bankId,
      reservePricePaise: inrToPaise(next.reservePriceInr),
      emdAmountPaise: inrToPaise(next.emdAmountInr),
      bidIncrementPaise: next.bidIncrementInr === null ? null : inrToPaise(next.bidIncrementInr),
      startsAt: next.startsAt,
      endsAt: next.endsAt,
      emdDeadlineAt: next.emdDeadlineAt,
      noticeUrl: next.noticeUrl,
      sourceReference: next.sourceReference,
      lastVerifiedAt: next.lastVerifiedAt,
      publicContact: next.publicContact,
      updatedAt: now,
    });
    return { changed, isPublic: listing.status === 'published' };
  });

  if (outcome.changed.length > 0) {
    await audit(session, 'auction.updated', auctionId, context, { listingId, fields: outcome.changed }, 'auction');
    if (outcome.isPublic) invalidatePublicListings();
  }
  return detailOrFail(listingId);
}

/**
 * The bank called the event off. Cancellation is the one auction state that is stored
 * (ADR D8). An ended auction cannot be cancelled — it already happened.
 */
export async function cancelAuctionEvent(
  session: Session,
  listingId: string,
  auctionId: string,
  context?: Context,
): Promise<AdminListingDetail> {
  requirePermission(session, 'auction:manage');

  const outcome = await withTransaction(async (tx) => {
    const listing = await lockOrFail(tx, listingId);
    const now = new Date();
    const row = (await repo.findAuctionRows(tx, listing.id)).find((event) => event.id === auctionId);
    if (!row) throw notFound();

    const status = deriveAuctionStatus(row, now);
    if (status === 'CANCELLED') return null;
    if (status === 'ENDED') throw conflict('This auction has already ended and cannot be cancelled.');

    await repo.updateAuctionRow(tx, row.id, { cancelledAt: now, updatedAt: now });
    return { isPublic: listing.status === 'published', status };
  });

  if (outcome) {
    await audit(session, 'auction.cancelled', auctionId, context, { listingId, was: outcome.status }, 'auction');
    if (outcome.isPublic) invalidatePublicListings();
  }
  return detailOrFail(listingId);
}

// --- Helpers --------------------------------------------------------------------------

type ListingFields = Omit<UpdateAdminListingInput, 'slug' | 'expectedUpdatedAt'>;

/** Form fields → columns, skipping any field the input leaves out. */
function listingColumns(fields: ListingFields): Partial<NewListing> {
  const columns: Partial<NewListing> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    // `numeric` is written as a string so no float formatting reaches the column.
    (columns as Record<string, unknown>)[key] = key === 'areaValue' && value !== null ? String(value) : value;
  }
  return columns;
}

const SQFT_PER_UNIT = { sqft: 1, sqyd: 9, sqm: 10.763_910_4, acre: 43_560, hectare: 107_639.104 } as const;

/**
 * `area_sqft`, derived from the area as the notice quotes it, so sorting and comparison
 * work across units. Always recomputed from the merged values: changing only the unit
 * must not leave the normalised figure describing the old one.
 */
function toSquareFeet(value: number | null, unit: keyof typeof SQFT_PER_UNIT | null): number | null {
  if (value === null || unit === null) return null;
  const sqft = Math.round(value * SQFT_PER_UNIT[unit]);
  // `area_sqft` is an integer column checked > 0, and past ~2 billion it overflows.
  return sqft >= 1 && sqft <= 2_000_000_000 ? sqft : null;
}

/** Same rule as the seed's slugify: lower-case ASCII words joined by single hyphens. */
function toSlug(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Title, then locality and city unless the title already names them — "2 BHK Flat in
 * Kothrud" in Kothrud, Pune becomes `2-bhk-flat-in-kothrud-pune`, not `…-kothrud-kothrud-pune`.
 */
export function slugBase(title: string, locality: string | null, cityName: string): string {
  let base = toSlug(title);
  for (const part of [locality, cityName]) {
    const slug = part ? toSlug(part) : '';
    if (slug && !`-${base}-`.includes(`-${slug}-`)) base = base ? `${base}-${slug}` : slug;
  }
  if (base.length > SLUG_BASE_MAX) base = base.slice(0, SLUG_BASE_MAX).replace(/-[^-]*$/, '');
  return base || 'listing';
}

export function nextFreeSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base) && !RESERVED_SLUGS.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Whether `slug` is `base` or `base-N` — then a regenerated slug would be the same one. */
function ownsBase(slug: string, base: string): boolean {
  return slug === base || new RegExp(`^${base}-\\d+$`).test(slug);
}

/** Crockford base32 without I, L, O, U: nothing a bank officer could misread on a call. */
const REFERENCE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function newReferenceNo(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `BS-${Array.from(bytes, (byte) => REFERENCE_ALPHABET[byte % 32]).join('')}`;
}

/**
 * Retry a write that lost a race for a unique slug or reference number. The transaction
 * has rolled back by the time the error arrives, so each attempt starts clean and picks
 * again against what the winner committed.
 */
async function retryOnUniqueClash<T>(write: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await write();
    } catch (error) {
      const constraint = uniqueViolationOn(error);
      if (constraint === 'listing_slug_redirects_pkey' || constraint === 'listings_slug_key') {
        if (attempt < WRITE_ATTEMPTS) continue;
        throw conflict('Another listing took that address at the same moment. Please try again.');
      }
      if (constraint === 'listings_reference_no_key' && attempt < WRITE_ATTEMPTS) continue;
      throw error;
    }
  }
}

/** The violated constraint's name when `error` is a Postgres unique violation (23505). */
function uniqueViolationOn(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const { code, constraint } = error as { code?: unknown; constraint?: unknown };
  return code === '23505' && typeof constraint === 'string' ? constraint : null;
}

async function lockOrFail(tx: WriteTx, id: string): Promise<repo.ListingRow> {
  const row = await repo.lockListing(tx, id);
  if (!row) throw notFound();
  return row;
}

async function findCityOrFail(tx: WriteTx, cityId: string): Promise<string> {
  const name = await repo.findCityName(tx, cityId);
  if (!name) throw validationFailed({ cityId: ['Choose a city from the list'] });
  return name;
}

/** Ids from a form are checked before the insert, so a stale option is a field error, not a 500. */
async function assertCatalog(tx: WriteTx, ids: { bankId?: string; categoryId?: string | null }): Promise<void> {
  const errors: Record<string, string[]> = {};
  if (ids.bankId && !(await repo.bankExists(tx, ids.bankId))) errors.bankId = ['Choose a bank from the list'];
  if (ids.categoryId && !(await repo.categoryExists(tx, ids.categoryId))) {
    errors.categoryId = ['Choose a category from the list'];
  }
  if (Object.keys(errors).length > 0) throw validationFailed(errors);
}

function assertVerifiedInPast(verifiedAt: Date | null, now: Date): void {
  // A minute of slack for a clock that runs slightly ahead of the server's.
  if (verifiedAt && verifiedAt.getTime() > now.getTime() + 60_000) {
    throw validationFailed({ lastVerifiedAt: ['The verification date cannot be in the future'] });
  }
}

function noticeRequired(): AppError {
  return validationFailed({ noticeUrl: ["A published listing's auctions must link the bank's notice"] });
}

/** Enough of an event for `findPublishBlockers`. */
function asEvent(row: repo.AuctionRow, now: Date): Pick<AuctionEvent, 'status' | 'startsAt' | 'source'> {
  return {
    status: deriveAuctionStatus(row, now),
    startsAt: row.startsAt?.toISOString() ?? null,
    source: row.noticeUrl ? { noticeUrl: row.noticeUrl, reference: null, lastVerifiedAt: null } : null,
  };
}

function differs(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) {
    return (a instanceof Date ? a.getTime() : a) !== (b instanceof Date ? b.getTime() : b);
  }
  return a !== b;
}

/** `numeric` columns come back as strings ("1200.000"); the form sends numbers. */
function numberOrNull(value: string | number | null | undefined): number | null {
  return value === null || value === undefined ? null : Number(value);
}

/** A key present with `undefined` must not overwrite a stored value in a spread. */
function withoutUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<T>;
}

function changedKeys(input: object): string[] {
  return Object.entries(input)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key]) => key);
}

const inrToPaise = (rupees: number) => BigInt(Math.trunc(rupees)) * 100n;
const paiseToInr = (paise: bigint) => Number(paise) / 100;

async function detailOrFail(id: string): Promise<AdminListingDetail> {
  const detail = await repo.findAdminListingDetail(id);
  if (!detail) throw notFound();
  return detail;
}

function audit(
  session: SessionContext,
  action: AuditAction,
  entityId: string,
  context: Context,
  metadata?: Record<string, unknown>,
  entityType = 'listing',
): Promise<void> {
  return recordAudit({
    action,
    actorUserId: session.user.id,
    actorRole: session.user.role,
    entityType,
    entityId,
    metadata,
    context,
  });
}

/**
 * Drop cached public pages that show listings — the homepage rails today. Detail and
 * browse pages render per request. Outside a Next request (a script, a test) there is no
 * cache to drop, and the write has already committed, so that is logged, not thrown.
 */
function invalidatePublicListings(): void {
  try {
    revalidateTag('listings');
  } catch (error) {
    logger.warn('admin.cache_invalidation_skipped', { error });
  }
}
