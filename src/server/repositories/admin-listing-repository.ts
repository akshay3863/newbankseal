import 'server-only';

import { and, asc, desc, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  auctions,
  bankBranches,
  banks,
  categories,
  cities,
  listingImages,
  listingSlugRedirects,
  listings,
  type Listing,
  type NewListing,
} from '@/db/schema';
import type { WriteTx } from '@/db/transaction';
import type {
  AdminAuctionEvent,
  AdminListingDetail,
  AdminListingFilters,
  AdminListingRow,
  AdminListingSort,
  AdminListingStats,
} from '@/domain/admin/listing';
import { findListingGaps, findPublishBlockers } from '@/domain/admin/listing';
import { MAX_PAGE, MAX_PER_PAGE, type PaginatedResult } from '@/domain/api';
import { deriveAuctionStatus, selectDisplayAuction, type AuctionStatus } from '@/domain/auction';
import { readListingAttributes } from '@/domain/listing-attributes';
import type { ListingStatus } from '@/domain/listing-status';
import { displayAuction, displayAuctionColumn, displayAuctionJoin } from './auction-sql';
import { escapeLike } from './listing-repository';

/**
 * Admin reads and writes of listings and their auction events (02 → 04).
 *
 * Unlike every public read, nothing here composes `publicScope()`: the admin sees drafts,
 * closed and cancelled listings. Only soft-deleted rows are excluded. The callers are the
 * services in `src/server/services/admin/`, which check `listing:*` permissions first.
 *
 * Write functions take the transaction they run in. They do no validation of their own;
 * the service decides what may change and these functions only say how.
 */

export type ListingRow = Listing;
export type AuctionRow = typeof auctions.$inferSelect;
export type NewAuctionRow = typeof auctions.$inferInsert;

export const STATUS_TO_DB = {
  DRAFT: 'draft',
  PUBLISHED: 'published',
  CLOSED: 'closed',
  CANCELLED: 'cancelled',
} as const satisfies Record<ListingStatus, string>;

export const STATUS_FROM_DB = {
  draft: 'DRAFT',
  published: 'PUBLISHED',
  closed: 'CLOSED',
  cancelled: 'CANCELLED',
} as const satisfies Record<Listing['status'], ListingStatus>;

const paiseToInr = (paise: bigint) => Number(paise) / 100;
const iso = (value: Date | null) => value?.toISOString() ?? null;

// --- Reads ----------------------------------------------------------------------------

function orderFor(sort: AdminListingSort): SQL[] {
  switch (sort) {
    case 'created_desc':
      return [desc(listings.createdAt), asc(listings.id)];
    case 'starts_asc':
      return [sql`${displayAuctionColumn('starts_at')} asc nulls last`, asc(listings.id)];
    case 'title_asc':
      return [asc(listings.title), asc(listings.id)];
    case 'updated_desc':
      return [desc(listings.updatedAt), asc(listings.id)];
  }
}

/** One page of the admin table. Paging is clamped like the public search (ADR D11). */
export async function findAdminListings(
  filters: AdminListingFilters,
  now = new Date(),
): Promise<PaginatedResult<AdminListingRow>> {
  const page = Math.min(Math.max(Math.trunc(filters.page), 1), MAX_PAGE);
  const perPage = Math.min(Math.max(Math.trunc(filters.perPage), 1), MAX_PER_PAGE);

  const conditions: SQL[] = [isNull(listings.deletedAt)];
  if (filters.status) conditions.push(eq(listings.status, STATUS_TO_DB[filters.status]));
  if (filters.auctionStatus) conditions.push(sql`${displayAuctionColumn('status')} = ${filters.auctionStatus}`);
  if (filters.bank) conditions.push(eq(banks.slug, filters.bank));
  if (filters.city) conditions.push(eq(cities.slug, filters.city));
  if (filters.q) {
    const term = `%${escapeLike(filters.q)}%`;
    const text = or(ilike(listings.title, term), ilike(listings.referenceNo, term), ilike(listings.slug, term));
    if (text) conditions.push(text);
  }
  const where = and(...conditions) as SQL;

  const [rows, totals] = await Promise.all([
    db
      .select({
        id: listings.id,
        slug: listings.slug,
        referenceNo: listings.referenceNo,
        title: listings.title,
        status: listings.status,
        cityName: cities.name,
        state: cities.state,
        bankName: banks.name,
        reservePricePaise: displayAuction.reservePricePaise,
        auctionStatus: displayAuction.status,
        auctionStartsAt: displayAuction.startsAt,
        hasNotice: sql<boolean>`${displayAuctionColumn('notice_url')} is not null`.mapWith(Boolean),
        imageCount: sql<number>`(select count(*)::int from ${listingImages} li where li.listing_id = ${listings.id})`,
        isFeatured: listings.isFeatured,
        updatedAt: listings.updatedAt,
        publishedAt: listings.publishedAt,
      })
      .from(listings)
      .innerJoin(cities, eq(cities.id, listings.cityId))
      .innerJoin(banks, eq(banks.id, listings.bankId))
      .leftJoin(displayAuctionJoin(now), sql`true`)
      .where(where)
      .orderBy(...orderFor(filters.sort))
      .limit(perPage)
      .offset((page - 1) * perPage),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(listings)
      .innerJoin(cities, eq(cities.id, listings.cityId))
      .innerJoin(banks, eq(banks.id, listings.bankId))
      .leftJoin(displayAuctionJoin(now), sql`true`)
      .where(where),
  ]);

  const total = totals[0]?.total ?? 0;
  return {
    items: rows.map(
      (row): AdminListingRow => ({
        id: row.id,
        slug: row.slug,
        referenceNo: row.referenceNo,
        title: row.title,
        status: STATUS_FROM_DB[row.status],
        cityName: row.cityName,
        state: row.state,
        bankName: row.bankName,
        reservePriceInr: row.reservePricePaise === null ? null : paiseToInr(row.reservePricePaise),
        auctionStatus: row.auctionStatus ?? null,
        auctionStartsAt: iso(row.auctionStartsAt),
        hasNotice: row.hasNotice ?? false,
        imageCount: row.imageCount,
        isFeatured: row.isFeatured,
        updatedAt: row.updatedAt.toISOString(),
        publishedAt: iso(row.publishedAt),
      }),
    ),
    total,
    page,
    perPage,
    totalPages: Math.max(1, Math.ceil(total / perPage)),
  };
}

/** Counts for the dashboard, from one grouped query over live rows. */
export async function countAdminListingStats(now = new Date()): Promise<AdminListingStats> {
  const rows = await db
    .select({
      status: listings.status,
      auctionStatus: sql<AuctionStatus | null>`${displayAuctionColumn('status')}`,
      count: sql<number>`count(*)::int`,
    })
    .from(listings)
    .leftJoin(displayAuctionJoin(now), sql`true`)
    .where(isNull(listings.deletedAt))
    .groupBy(listings.status, displayAuctionColumn('status'));

  const stats: AdminListingStats = {
    byStatus: { DRAFT: 0, PUBLISHED: 0, CLOSED: 0, CANCELLED: 0 },
    publishedByAuctionStatus: { UPCOMING: 0, LIVE: 0, ENDED: 0, CANCELLED: 0, NONE: 0 },
  };
  for (const row of rows) {
    const status = STATUS_FROM_DB[row.status];
    stats.byStatus[status] += row.count;
    if (status === 'PUBLISHED') stats.publishedByAuctionStatus[row.auctionStatus ?? 'NONE'] += row.count;
  }
  return stats;
}

function toAdminEvent(row: AuctionRow & { bankSlug: string; bankName: string }, now: Date): AdminAuctionEvent {
  const status = deriveAuctionStatus(row, now);
  return {
    id: row.id,
    listingId: row.listingId,
    bankId: row.bankId,
    bankSlug: row.bankSlug,
    bankName: row.bankName,
    reservePriceInr: paiseToInr(row.reservePricePaise),
    emdAmountInr: paiseToInr(row.emdAmountPaise),
    bidIncrementInr: row.bidIncrementPaise === null ? null : paiseToInr(row.bidIncrementPaise),
    startsAt: iso(row.startsAt),
    endsAt: iso(row.endsAt),
    emdDeadlineAt: iso(row.emdDeadlineAt),
    status,
    isReauction: row.isReauction,
    source: row.noticeUrl
      ? { noticeUrl: row.noticeUrl, reference: row.sourceReference, lastVerifiedAt: iso(row.lastVerifiedAt) }
      : null,
    publicContact: row.publicContact,
    cancelledAt: iso(row.cancelledAt),
    termsLocked: status !== 'UPCOMING',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The edit form's data. Null for a missing or soft-deleted listing. */
export async function findAdminListingDetail(id: string, now = new Date()): Promise<AdminListingDetail | null> {
  const [found] = await db
    .select({ listing: listings, cityName: cities.name, state: cities.state })
    .from(listings)
    .innerJoin(cities, eq(cities.id, listings.cityId))
    .where(and(eq(listings.id, id), isNull(listings.deletedAt)))
    .limit(1);
  if (!found) return null;
  const { listing } = found;

  const [eventRows, images, redirects] = await Promise.all([
    db
      .select({ event: auctions, bankSlug: banks.slug, bankName: banks.name })
      .from(auctions)
      .innerJoin(banks, eq(banks.id, auctions.bankId))
      .where(eq(auctions.listingId, id))
      .orderBy(asc(auctions.createdAt), asc(auctions.id)),
    db
      .select()
      .from(listingImages)
      .where(eq(listingImages.listingId, id))
      .orderBy(asc(listingImages.position), asc(listingImages.createdAt)),
    db
      .select({ oldSlug: listingSlugRedirects.oldSlug })
      .from(listingSlugRedirects)
      .where(eq(listingSlugRedirects.listingId, id))
      .orderBy(asc(listingSlugRedirects.createdAt)),
  ]);

  const events = eventRows.map((row) => toAdminEvent({ ...row.event, bankSlug: row.bankSlug, bankName: row.bankName }, now));
  const located = {
    areaValue: listing.areaValue === null ? null : Number(listing.areaValue),
    latitude: listing.latitude === null ? null : Number(listing.latitude),
    longitude: listing.longitude === null ? null : Number(listing.longitude),
    attributes: readListingAttributes(listing.assetType, listing.attributes),
  };

  return {
    id: listing.id,
    slug: listing.slug,
    slugFrozen: listing.publishedAt !== null,
    previousSlugs: redirects.map((row) => row.oldSlug),
    referenceNo: listing.referenceNo,
    status: STATUS_FROM_DB[listing.status],
    title: listing.title,
    description: listing.description,
    assetType: listing.assetType,
    saleType: listing.saleType,
    possessionType: listing.possessionType,
    categoryId: listing.categoryId,
    bankId: listing.bankId,
    branchId: listing.branchId,
    cityId: listing.cityId,
    cityName: found.cityName,
    state: found.state,
    addressLine: listing.addressLine,
    locality: listing.locality,
    pincode: listing.pincode,
    areaValue: located.areaValue,
    areaUnit: listing.areaUnit,
    buildingName: listing.buildingName,
    borrowerName: listing.borrowerName,
    isFeatured: listing.isFeatured,
    latitude: located.latitude,
    longitude: located.longitude,
    attributes: located.attributes,
    auctions: events,
    displayAuctionId: selectDisplayAuction(events)?.id ?? null,
    images: images.map((image) => ({
      id: image.id,
      url: image.url,
      alt: image.alt,
      position: image.position,
      width: image.width,
      height: image.height,
      cloudinaryPublicId: image.cloudinaryPublicId,
    })),
    publishBlockers: findPublishBlockers(listing, events),
    gaps: findListingGaps({ ...listing, ...located, imageCount: images.length }),
    createdAt: listing.createdAt.toISOString(),
    updatedAt: listing.updatedAt.toISOString(),
    publishedAt: iso(listing.publishedAt),
  };
}

// --- Writes ---------------------------------------------------------------------------

/**
 * The listing row, locked until the transaction ends. Every write to a listing or its
 * events takes this lock first, so two admins publishing and editing at once are applied
 * one after the other rather than each checking rules against a state the other is
 * changing.
 */
export async function lockListing(tx: WriteTx, id: string): Promise<ListingRow | null> {
  const [row] = await tx
    .select()
    .from(listings)
    .where(and(eq(listings.id, id), isNull(listings.deletedAt)))
    .for('update')
    .limit(1);
  return row ?? null;
}

export async function findCityName(tx: WriteTx, cityId: string): Promise<string | null> {
  const [row] = await tx.select({ name: cities.name }).from(cities).where(eq(cities.id, cityId)).limit(1);
  return row?.name ?? null;
}

/** Whether `branchId` is one of `bankId`'s branches. */
export async function branchOfBank(tx: WriteTx, branchId: string, bankId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: bankBranches.id })
    .from(bankBranches)
    .where(and(eq(bankBranches.id, branchId), eq(bankBranches.bankId, bankId)))
    .limit(1);
  return Boolean(row);
}

export async function bankExists(tx: WriteTx, bankId: string): Promise<boolean> {
  const [row] = await tx.select({ id: banks.id }).from(banks).where(eq(banks.id, bankId)).limit(1);
  return Boolean(row);
}

export async function categoryExists(tx: WriteTx, categoryId: string): Promise<boolean> {
  const [row] = await tx.select({ id: categories.id }).from(categories).where(eq(categories.id, categoryId)).limit(1);
  return Boolean(row);
}

/**
 * Every slug that `base` or `base-N` would collide with: current slugs of any listing,
 * deleted ones included (their URLs were public once), and every old slug that still
 * redirects. `base` is `[a-z0-9-]`, escaped anyway so the pattern can only mean "starts
 * with base-".
 */
export async function findTakenSlugs(tx: WriteTx, base: string): Promise<Set<string>> {
  const prefix = `${escapeLike(base)}-%`;
  const [current, redirected] = await Promise.all([
    tx
      .select({ slug: listings.slug })
      .from(listings)
      .where(or(eq(listings.slug, base), sql`${listings.slug} like ${prefix}`)),
    tx
      .select({ slug: listingSlugRedirects.oldSlug })
      .from(listingSlugRedirects)
      .where(or(eq(listingSlugRedirects.oldSlug, base), sql`${listingSlugRedirects.oldSlug} like ${prefix}`)),
  ]);
  return new Set([...current, ...redirected].map((row) => row.slug));
}

/**
 * Whether `slug` belongs to someone other than `listingId` — as a current slug or as a
 * redirect. A listing may take back one of its own old slugs.
 */
export async function slugTakenByAnother(tx: WriteTx, slug: string, listingId: string): Promise<boolean> {
  const [asSlug, asRedirect] = await Promise.all([
    tx.select({ id: listings.id }).from(listings).where(eq(listings.slug, slug)).limit(1),
    tx
      .select({ id: listingSlugRedirects.listingId })
      .from(listingSlugRedirects)
      .where(eq(listingSlugRedirects.oldSlug, slug))
      .limit(1),
  ]);
  return [...asSlug, ...asRedirect].some((row) => row.id !== listingId);
}

export async function insertListing(tx: WriteTx, values: NewListing): Promise<ListingRow> {
  const [row] = await tx.insert(listings).values(values).returning();
  if (!row) throw new Error('listing insert returned no row');
  return row;
}

export async function updateListingRow(tx: WriteTx, id: string, values: Partial<NewListing>): Promise<void> {
  await tx.update(listings).set(values).where(eq(listings.id, id));
}

/**
 * Point `oldSlug` at the listing that is moving to `newSlug`. If the listing is taking
 * back a slug it used before, that slug's redirect row goes — it is live again.
 */
export async function moveSlug(tx: WriteTx, listingId: string, oldSlug: string, newSlug: string): Promise<void> {
  await tx
    .delete(listingSlugRedirects)
    .where(and(eq(listingSlugRedirects.oldSlug, newSlug), eq(listingSlugRedirects.listingId, listingId)));
  await tx.insert(listingSlugRedirects).values({ oldSlug, listingId }).onConflictDoNothing();
}

/** A listing's events, oldest first. Callers hold the listing lock, which covers these. */
export async function findAuctionRows(tx: WriteTx, listingId: string): Promise<AuctionRow[]> {
  return tx
    .select()
    .from(auctions)
    .where(eq(auctions.listingId, listingId))
    .orderBy(asc(auctions.createdAt), asc(auctions.id));
}

export async function insertAuction(tx: WriteTx, values: NewAuctionRow): Promise<AuctionRow> {
  const [row] = await tx.insert(auctions).values(values).returning();
  if (!row) throw new Error('auction insert returned no row');
  return row;
}

export async function updateAuctionRow(tx: WriteTx, id: string, values: Partial<NewAuctionRow>): Promise<void> {
  await tx.update(auctions).set(values).where(eq(auctions.id, id));
}
