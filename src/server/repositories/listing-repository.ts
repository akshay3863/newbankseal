import 'server-only';

import { and, asc, desc, eq, gt, gte, ilike, inArray, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  articles,
  auctions,
  banks,
  categories,
  cities,
  listingImages,
  listingNearbyPlaces,
  listings,
  listingSlugRedirects,
  watchlistItems,
} from '@/db/schema';
import { MAX_PAGE, MAX_PER_PAGE, type PaginatedResult } from '@/domain/api';
import { deriveAuctionStatus, selectDisplayAuction, type AuctionEvent, type AuctionStatus } from '@/domain/auction';
import {
  DEMO_ARTICLE_PREFIX,
  DEMO_REFERENCE_PREFIX,
  type Article,
  type ArticleCard,
  type AssetType,
  type ListingCard,
  type ListingDetail,
  type ListingFilters,
  type ListingSearchResult,
  type LocalityFacet,
  type NearbyPlace,
  type PossessionType,
  type SaleType,
  type SavedListingCard,
} from '@/domain/listing';
import { AREA_UNIT_LABEL } from '@/domain/listing';
import { displayAuction, displayAuctionColumn, displayAuctionJoin } from './auction-sql';

/**
 * Read access to listings.
 *
 * `publicScope()` is the single source of truth for "what an anonymous visitor may
 * see". Every public query composes it, so a listing that is a draft, closed, cancelled
 * or soft-deleted cannot be reached by guessing an id or a slug — the IDOR surface is
 * closed at the query, not at the template.
 *
 * Money, dates and auction state on every card come from the listing's *display
 * auction* (`auction-sql.ts`), the same event `selectDisplayAuction` picks for the
 * detail page, so a card and the page it links to never disagree.
 *
 * All values are bound by Drizzle as query parameters; no SQL is assembled from strings.
 */

/** Must agree with `isPubliclyListed` in `@/domain/listing-status`. */
export function publicScope(): SQL {
  return and(isNull(listings.deletedAt), eq(listings.status, 'published')) as SQL;
}

/**
 * What browse shows by default (ADR D7): public, with an auction a buyer can still act on.
 * The query must join `displayAuctionJoin`.
 */
export function openScope(): SQL {
  return and(publicScope(), inStatuses(ACTIONABLE)) as SQL;
}

/**
 * What browse surfaces show when the visitor has not picked an auction status: lots a
 * buyer can still act on (ADR D7). An ended listing stays reachable by its URL.
 */
const ACTIONABLE: readonly AuctionStatus[] = ['UPCOMING', 'LIVE'];

/** Columns a public consumer is allowed to receive. Ownership columns are absent. */
const cardColumns = {
  id: listings.id,
  slug: listings.slug,
  title: listings.title,
  locality: listings.locality,
  assetType: listings.assetType,
  saleType: listings.saleType,
  areaSqft: listings.areaSqft,
  isFeatured: listings.isFeatured,
  possessionType: listings.possessionType,
  cityName: cities.name,
  cityState: cities.state,
  bankName: banks.name,
  bankLogoUrl: banks.logoUrl,
  reservePricePaise: displayAuction.reservePricePaise,
  emdAmountPaise: displayAuction.emdAmountPaise,
  auctionStartsAt: displayAuction.startsAt,
  auctionStatus: displayAuction.status,
  isReauction: displayAuction.isReauction,
  previousReservePricePaise: displayAuction.previousReservePricePaise,
  imageUrl: sql<string | null>`(
    select li.url from ${listingImages} li
    where li.listing_id = ${listings.id}
    order by li.position asc
    limit 1
  )`.as('image_url'),
  photoCount: sql<number>`(
    select count(*)::int from ${listingImages} li where li.listing_id = ${listings.id}
  )`.as('photo_count'),
} as const;

type CardRow = {
  id: string;
  slug: string;
  title: string;
  locality: string | null;
  assetType: AssetType;
  saleType: SaleType;
  areaSqft: number | null;
  isFeatured: boolean;
  possessionType: PossessionType;
  cityName: string;
  cityState: string;
  bankName: string;
  bankLogoUrl: string | null;
  reservePricePaise: bigint;
  emdAmountPaise: bigint;
  auctionStartsAt: Date | null;
  auctionStatus: AuctionStatus;
  isReauction: boolean;
  previousReservePricePaise: bigint | null;
  imageUrl: string | null;
  photoCount: number;
};

function toCard(row: CardRow): ListingCard {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    locationLabel: [row.locality, row.cityName, row.cityState].filter(Boolean).join(', '),
    bankName: row.bankName,
    assetType: row.assetType,
    saleType: row.saleType,
    reservePriceInr: paiseToInr(row.reservePricePaise),
    emdAmountInr: paiseToInr(row.emdAmountPaise),
    areaSqft: row.areaSqft,
    auctionDate: row.auctionStartsAt?.toISOString() ?? null,
    imageUrl: row.imageUrl,
    imageAlt: `${row.title}, ${row.cityName}`,
    isFeatured: row.isFeatured,
    priceDropPercent: dropPercent(row.previousReservePricePaise, row.reservePricePaise),
    possessionType: row.possessionType,
    isReauction: row.isReauction,
    previousReservePriceInr: revisedDownFrom(row.previousReservePricePaise, row.reservePricePaise),
    photoCount: row.photoCount,
    bankLogoUrl: row.bankLogoUrl,
    auctionStatus: row.auctionStatus,
  };
}

/**
 * The card query: a public listing, its city and bank, and its display auction.
 * Every list read starts here so the joins and the scope cannot differ between rails.
 */
function cardQuery(now: Date, where: SQL) {
  return db
    .select(cardColumns)
    .from(listings)
    .innerJoin(cities, eq(cities.id, listings.cityId))
    .innerJoin(banks, eq(banks.id, listings.bankId))
    .leftJoin(categories, eq(categories.id, listings.categoryId))
    .innerJoin(displayAuctionJoin(now), sql`true`)
    .where(and(publicScope(), where));
}

function inStatuses(statuses: readonly AuctionStatus[]): SQL {
  return inArray(displayAuctionColumn('status'), [...statuses]);
}

/**
 * Percentage the reserve has been cut by, rounded down.
 *
 * Returns null unless the bank actually revised the price downward — a "drop" badge is
 * a claim about money, so it is only ever derived from a real prior figure, never
 * inferred or rounded up to look better.
 */
function dropPercent(previous: bigint | null, current: bigint): number | null {
  if (previous === null || previous <= current) return null;
  const percent = Math.floor((Number(previous - current) / Number(previous)) * 100);
  return percent > 0 ? percent : null;
}

/** The prior reserve in rupees, only when it was higher — the badge's other half. */
function revisedDownFrom(previous: bigint | null, current: bigint): number | null {
  return previous !== null && previous > current ? paiseToInr(previous) : null;
}

/** Paise to whole rupees at the DTO boundary (CLAUDE.md: money is bigint paise). */
function paiseToInr(paise: bigint): number {
  return Number(paise) / 100;
}

/** Most recently published listings a buyer can still act on, for the "New Listed" rail. */
export async function findRecentListings(limit = 12, now = new Date()): Promise<ListingCard[]> {
  const rows = await cardQuery(now, inStatuses(ACTIONABLE))
    .orderBy(desc(listings.publishedAt), asc(listings.id))
    .limit(clampLimit(limit));
  return rows.map((row) => toCard(row as CardRow));
}

/** Curated listings for the "Top Properties" rail. */
export async function findFeaturedListings(limit = 12, now = new Date()): Promise<ListingCard[]> {
  const rows = await cardQuery(now, and(eq(listings.isFeatured, true), inStatuses(ACTIONABLE)) as SQL)
    .orderBy(desc(listings.publishedAt), asc(listings.id))
    .limit(clampLimit(limit));
  return rows.map((row) => toCard(row as CardRow));
}

/** `forSearchEngines` leaves out articles with nothing to read, and demonstration ones. */
export async function findPublishedArticles(limit = 6, { forSearchEngines = false } = {}): Promise<ArticleCard[]> {
  const rows = await db
    .select({
      slug: articles.slug,
      title: articles.title,
      excerpt: articles.excerpt,
      coverImageUrl: articles.coverImageUrl,
      readMinutes: articles.readMinutes,
      publishedAt: articles.publishedAt,
    })
    .from(articles)
    .where(
      and(
        sql`${articles.publishedAt} <= now()`,
        forSearchEngines ? sql`${articles.body} not like ${`${DEMO_ARTICLE_PREFIX}%`}` : undefined,
      ),
    )
    .orderBy(desc(articles.publishedAt))
    .limit(clampLimit(limit));

  return rows.map((row) => ({
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    coverImageUrl: row.coverImageUrl,
    readMinutes: row.readMinutes,
    publishedAt: row.publishedAt?.toISOString() ?? null,
  }));
}

export async function findArticle(slug: string): Promise<Article | null> {
  const [row] = await db
    .select()
    .from(articles)
    .where(and(eq(articles.slug, slug), sql`${articles.publishedAt} <= now()`))
    .limit(1);
  if (!row) return null;
  const { title, excerpt, coverImageUrl, readMinutes, body, publishedAt } = row;
  return { slug, title, excerpt, coverImageUrl, readMinutes, body, publishedAt: publishedAt?.toISOString() ?? null };
}

/**
 * Addresses for the sitemap: open auctions only, and no demonstration data. `lastModified`
 * includes the auctions, because a new date or price changes the page as much as an edit.
 */
export async function findSitemapListings(now = new Date()): Promise<Array<{ slug: string; lastModified: string }>> {
  const rows = await db
    .select({
      slug: listings.slug,
      lastModified: sql<Date>`greatest(${listings.updatedAt},
        (select max(a.updated_at) from ${auctions} a where a.listing_id = ${listings.id}))`.mapWith((value) => new Date(value)),
    })
    .from(listings)
    .innerJoin(displayAuctionJoin(now), sql`true`)
    .where(and(openScope(), sql`${listings.referenceNo} not like ${`${DEMO_REFERENCE_PREFIX}%`}`))
    .orderBy(desc(listings.publishedAt))
    // One sitemap file holds 50,000 addresses; split it before this is reached.
    .limit(45_000);
  return rows.map((row) => ({ slug: row.slug, lastModified: row.lastModified.toISOString() }));
}

/**
 * Hard ceiling on rail sizes. A caller-supplied limit must never reach the database
 * unbounded — that is a trivial denial-of-service vector on a shared Postgres.
 */
function clampLimit(limit: number): number {
  if (!Number.isFinite(limit)) return 12;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_PER_PAGE);
}

/**
 * Search parameters: the public `ListingFilters` contract, plus the browse page's
 * marketing pills. Every field is optional here; the schema applies the defaults.
 */
export type ListingSearchParams = Partial<ListingFilters> & {
  tag?: 'popular' | 'car-auction';
  /** Saved-search digests: first published since the last one. */
  publishedAfter?: Date;
  startsBefore?: Date;
};

/**
 * Filtered, paginated listing search — `/explore` and `GET /api/listings`.
 *
 * Every filter is composed onto `publicScope()`, so no combination of query parameters
 * can surface a draft, closed or cancelled lot. Price bounds, the auction-status filter
 * and price sorting all act on the display auction, the event the card shows. All values
 * are bound as parameters — including the free-text term, which goes through `ilike`
 * with its wildcards escaped rather than being concatenated into SQL.
 *
 * Count and page are fetched concurrently: the total drives pagination and is needed
 * even when the current page is empty.
 */
export async function searchListings(params: ListingSearchParams, now = new Date()): Promise<ListingSearchResult> {
  const page = clampPage(params.page);
  const perPage = Math.min(Math.max(Math.trunc(params.perPage ?? 12), 1), MAX_PER_PAGE);

  const filters: SQL[] = [inStatuses(params.auctionStatus ? [params.auctionStatus] : ACTIONABLE)];

  if (params.city) filters.push(eq(cities.slug, params.city));
  if (params.state) filters.push(sql`${stateSlug(cities.state)} = ${params.state}`);
  if (params.bank) filters.push(eq(banks.slug, params.bank));
  if (params.category) filters.push(eq(categories.slug, params.category));
  if (params.possession) filters.push(eq(listings.possessionType, params.possession));
  if (params.minReserveInr !== undefined) {
    filters.push(gte(displayAuctionColumn('reserve_price_paise'), inrToPaise(params.minReserveInr)));
  }
  if (params.maxReserveInr !== undefined) {
    filters.push(lte(displayAuctionColumn('reserve_price_paise'), inrToPaise(params.maxReserveInr)));
  }

  if (params.publishedAfter) filters.push(gt(listings.publishedAt, params.publishedAfter));
  if (params.startsBefore) filters.push(sql`${displayAuctionColumn('starts_at')} < ${params.startsBefore.toISOString()}::timestamptz`);

  // Pill shortcuts. `popular` leans on the curated flag rather than inventing a metric.
  if (params.tag === 'popular') filters.push(eq(listings.isFeatured, true));
  if (params.tag === 'car-auction') filters.push(eq(listings.assetType, 'vehicle'));

  if (params.q) {
    const term = `%${escapeLike(params.q)}%`;
    const text = or(
      ilike(listings.title, term),
      ilike(listings.locality, term),
      ilike(cities.name, term),
      ilike(banks.name, term),
    );
    if (text) filters.push(text);
  }

  const where = and(...filters) as SQL;

  const [rows, totalRows] = await Promise.all([
    cardQuery(now, where)
      .orderBy(...orderFor(params.sort))
      .limit(perPage)
      .offset((page - 1) * perPage),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(listings)
      .innerJoin(cities, eq(cities.id, listings.cityId))
      .innerJoin(banks, eq(banks.id, listings.bankId))
      .leftJoin(categories, eq(categories.id, listings.categoryId))
      .innerJoin(displayAuctionJoin(now), sql`true`)
      .where(and(publicScope(), where)),
  ]);

  const total = totalRows[0]?.total ?? 0;

  return {
    items: rows.map((row) => toCard(row as CardRow)),
    total,
    page,
    perPage,
    totalPages: Math.max(1, Math.ceil(total / perPage)),
  };
}

/** Localities with live inventory in a city, most active first. */
export async function findLocalityFacets(citySlug: string, limit = 10): Promise<LocalityFacet[]> {
  const rows = await db
    .select({
      locality: listings.locality,
      citySlug: cities.slug,
      cityName: cities.name,
      listingCount: sql<number>`count(*)::int`,
    })
    .from(listings)
    .innerJoin(cities, eq(cities.id, listings.cityId))
    .where(and(publicScope(), eq(cities.slug, citySlug), sql`${listings.locality} is not null`))
    .groupBy(listings.locality, cities.slug, cities.name)
    .orderBy(sql`count(*) desc`)
    .limit(clampLimit(limit));

  return rows
    .filter((row): row is typeof row & { locality: string } => Boolean(row.locality))
    .map((row) => ({
      locality: row.locality,
      citySlug: row.citySlug,
      cityName: row.cityName,
      listingCount: row.listingCount,
    }));
}

/**
 * Every ordering ends on `listings.id`: without a unique tiebreaker, two listings with
 * the same price can swap places between page 1 and page 2, and one of them is never seen.
 */
function orderFor(sort: ListingSearchParams['sort']): SQL[] {
  switch (sort) {
    case 'price_asc':
      return [asc(displayAuctionColumn('reserve_price_paise')), asc(listings.id)];
    case 'price_desc':
      return [desc(displayAuctionColumn('reserve_price_paise')), asc(listings.id)];
    case 'soonest':
      return [sql`${displayAuctionColumn('starts_at')} asc nulls last`, asc(listings.id)];
    case 'featured':
      return [desc(listings.isFeatured), desc(listings.publishedAt), asc(listings.id)];
    default:
      return [desc(listings.publishedAt), asc(listings.id)];
  }
}

/**
 * `Tamil Nadu` → `tamil-nadu`, in SQL, to match the `state` filter. States are stored
 * as display names on `cities`; computing the slug here avoids a column that could
 * drift from the name it is derived from.
 */
function stateSlug(column: SQL | typeof cities.state): SQL {
  return sql`trim(both '-' from lower(regexp_replace(${column}, '[^a-zA-Z0-9]+', '-', 'g')))`;
}

function inrToPaise(rupees: number): bigint {
  return BigInt(Math.trunc(rupees)) * 100n;
}

/**
 * Neutralise LIKE wildcards in user input.
 *
 * Without this a search for `%` matches every row and `_` matches any character — not
 * an injection (values are still bound), but it lets a visitor turn a filtered query
 * into a full-table scan.
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function clampPage(page: number | undefined): number {
  if (!page || !Number.isFinite(page)) return 1;
  return Math.min(Math.max(Math.trunc(page), 1), MAX_PAGE);
}

/**
 * One page of a user's saved listings, most recently saved first (05).
 *
 * Scoped twice: to the caller's own rows, and to `publicScope()` — a listing unpublished
 * after it was saved drops out instead of leaking a draft through a bookmark. Every
 * auction status is shown, unlike browse: someone following a lot wants to see it end.
 */
export async function findSavedListingCards(
  userId: string,
  paging: { page: number; perPage: number; upcomingFirst?: boolean },
  now = new Date(),
): Promise<PaginatedResult<SavedListingCard>> {
  const page = clampPage(paging.page);
  const perPage = Math.min(Math.max(Math.trunc(paging.perPage), 1), MAX_PER_PAGE);
  // For the account overview: only auctions still to come, soonest first.
  const where = and(
    publicScope(),
    eq(watchlistItems.userId, userId),
    paging.upcomingFirst ? inStatuses(ACTIONABLE) : undefined,
  ) as SQL;
  const order = paging.upcomingFirst
    ? sql`${displayAuctionColumn('starts_at')} asc nulls last`
    : desc(watchlistItems.createdAt);

  const [rows, totalRows] = await Promise.all([
    db
      .select({ ...cardColumns, savedAt: watchlistItems.createdAt })
      .from(watchlistItems)
      .innerJoin(listings, eq(listings.id, watchlistItems.listingId))
      .innerJoin(cities, eq(cities.id, listings.cityId))
      .innerJoin(banks, eq(banks.id, listings.bankId))
      .innerJoin(displayAuctionJoin(now), sql`true`)
      .where(where)
      .orderBy(order, asc(listings.id))
      .limit(perPage)
      .offset((page - 1) * perPage),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(watchlistItems)
      .innerJoin(listings, eq(listings.id, watchlistItems.listingId))
      .innerJoin(displayAuctionJoin(now), sql`true`)
      .where(where),
  ]);

  const total = totalRows[0]?.total ?? 0;
  return {
    items: rows.map(({ savedAt, ...row }) => ({ ...toCard(row as CardRow), savedAt: savedAt.toISOString() })),
    total,
    page,
    perPage,
    totalPages: Math.max(1, Math.ceil(total / perPage)),
  };
}

/** Whether a listing id is publicly listed — the check before anyone may save it. */
export async function isPublicListingId(listingId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: listings.id })
    .from(listings)
    .where(and(publicScope(), eq(listings.id, listingId)))
    .limit(1);
  return Boolean(row);
}

/** The internal id of a public listing, for saving it. Null when not publicly listed. */
export async function findPublicListingId(slug: string): Promise<string | null> {
  const [row] = await db
    .select({ id: listings.id })
    .from(listings)
    .where(and(publicScope(), eq(listings.slug, slug)))
    .limit(1);
  return row?.id ?? null;
}

/**
 * The current slug for a retired one (ADR D4), when the listing is still public.
 * Feeds the 301 on `/listings/[slug]` (07). A redirect never reveals a non-public listing.
 */
export async function findRedirectedSlug(oldSlug: string): Promise<string | null> {
  const [row] = await db
    .select({ slug: listings.slug })
    .from(listingSlugRedirects)
    .innerJoin(listings, eq(listings.id, listingSlugRedirects.listingId))
    .where(and(publicScope(), eq(listingSlugRedirects.oldSlug, oldSlug)))
    .limit(1);
  return row?.slug ?? null;
}

/**
 * Every auction event on one listing, newest first, as public DTOs.
 *
 * Fetched in `created_at` order first, because that is the order `selectDisplayAuction`
 * breaks ties in — the same order the SQL ranking uses — and re-sorted for display after.
 */
export async function findAuctionEvents(listingId: string, now = new Date()): Promise<AuctionEvent[]> {
  const rows = await db
    .select({
      id: auctions.id,
      listingId: auctions.listingId,
      bankSlug: banks.slug,
      bankName: banks.name,
      reservePricePaise: auctions.reservePricePaise,
      emdAmountPaise: auctions.emdAmountPaise,
      bidIncrementPaise: auctions.bidIncrementPaise,
      startsAt: auctions.startsAt,
      endsAt: auctions.endsAt,
      emdDeadlineAt: auctions.emdDeadlineAt,
      cancelledAt: auctions.cancelledAt,
      isReauction: auctions.isReauction,
      noticeUrl: auctions.noticeUrl,
      sourceReference: auctions.sourceReference,
      lastVerifiedAt: auctions.lastVerifiedAt,
      publicContact: auctions.publicContact,
    })
    .from(auctions)
    .innerJoin(banks, eq(banks.id, auctions.bankId))
    .where(eq(auctions.listingId, listingId))
    .orderBy(asc(auctions.createdAt), asc(auctions.id));

  return rows.map(
    (row): AuctionEvent => ({
      id: row.id,
      listingId: row.listingId,
      bankSlug: row.bankSlug,
      bankName: row.bankName,
      reservePriceInr: paiseToInr(row.reservePricePaise),
      emdAmountInr: paiseToInr(row.emdAmountPaise),
      bidIncrementInr: row.bidIncrementPaise === null ? null : paiseToInr(row.bidIncrementPaise),
      startsAt: row.startsAt?.toISOString() ?? null,
      endsAt: row.endsAt?.toISOString() ?? null,
      emdDeadlineAt: row.emdDeadlineAt?.toISOString() ?? null,
      status: deriveAuctionStatus({ startsAt: row.startsAt, endsAt: row.endsAt, cancelledAt: row.cancelledAt }, now),
      isReauction: row.isReauction,
      source: row.noticeUrl
        ? { noticeUrl: row.noticeUrl, reference: row.sourceReference, lastVerifiedAt: row.lastVerifiedAt?.toISOString() ?? null }
        : null,
      publicContact: row.publicContact,
    }),
  );
}

/** Newest first: dated events by start, undated (to be announced) on top. */
function byNewest(a: AuctionEvent, b: AuctionEvent): number {
  const time = (event: AuctionEvent) => (event.startsAt ? Date.parse(event.startsAt) : Number.POSITIVE_INFINITY);
  return time(b) - time(a);
}

/**
 * Full detail for one listing, by slug.
 *
 * Composes `publicScope()` like every other public read, so a draft, closed or cancelled
 * lot cannot be reached by guessing a slug. An ended auction is still public: the
 * listing stays PUBLISHED and its page shows the ended state (ADR D7).
 *
 * `canViewProtected` decides whether the personal and contact columns are selected at
 * all. That check happens here rather than in the component: an unentitled viewer's
 * payload never contains the borrower's name or the bank's direct line, so no amount of
 * inspecting the page or the network response reveals them. Blurring in CSS while
 * shipping the value would be theatre.
 */
export async function findListingBySlug(
  slug: string,
  options: { canViewProtected: boolean; now?: Date },
): Promise<ListingDetail | null> {
  const now = options.now ?? new Date();
  const rows = await db
    .select({
      id: listings.id,
      slug: listings.slug,
      referenceNo: listings.referenceNo,
      title: listings.title,
      description: listings.description,
      assetType: listings.assetType,
      saleType: listings.saleType,
      possessionType: listings.possessionType,
      locality: listings.locality,
      buildingName: listings.buildingName,
      addressLine: listings.addressLine,
      areaSqft: listings.areaSqft,
      areaValue: listings.areaValue,
      areaUnit: listings.areaUnit,
      legacyPreviousReservePaise: listings.previousReservePricePaise,
      borrowerName: listings.borrowerName,
      latitude: listings.latitude,
      longitude: listings.longitude,
      cityName: cities.name,
      cityState: cities.state,
      citySlug: cities.slug,
      bankName: banks.name,
      bankSlug: banks.slug,
      bankLogoUrl: banks.logoUrl,
      bankContactName: banks.contactName,
      bankContactPhone: banks.contactPhone,
      bankContactEmail: banks.contactEmail,
      categoryName: categories.name,
    })
    .from(listings)
    .innerJoin(cities, eq(cities.id, listings.cityId))
    .innerJoin(banks, eq(banks.id, listings.bankId))
    .leftJoin(categories, eq(categories.id, listings.categoryId))
    .where(and(publicScope(), eq(listings.slug, slug)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  const [events, images, nearby] = await Promise.all([
    findAuctionEvents(row.id, now),
    db
      .select({ url: listingImages.url, alt: listingImages.alt })
      .from(listingImages)
      .where(eq(listingImages.listingId, row.id))
      .orderBy(asc(listingImages.position)),
    db
      .select({
        id: listingNearbyPlaces.id,
        category: listingNearbyPlaces.category,
        name: listingNearbyPlaces.name,
        distanceKm: listingNearbyPlaces.distanceKm,
        latitude: listingNearbyPlaces.latitude,
        longitude: listingNearbyPlaces.longitude,
      })
      .from(listingNearbyPlaces)
      .where(eq(listingNearbyPlaces.listingId, row.id))
      .orderBy(asc(listingNearbyPlaces.position)),
  ]);

  // Same rule as the cards' inner join: no event, nothing a buyer can act on.
  const auction = selectDisplayAuction(events);
  if (!auction) return null;

  const previousPaise = previousReservePaise(events, auction, row.legacyPreviousReservePaise);
  const reservePaise = inrToPaise(auction.reservePriceInr);
  const { canViewProtected } = options;

  return {
    id: row.id,
    slug: row.slug,
    referenceNo: row.referenceNo,
    title: row.title,
    description: row.description,
    assetType: row.assetType,
    saleType: row.saleType,
    possessionType: row.possessionType,
    bankName: row.bankName,
    bankSlug: row.bankSlug,
    bankLogoUrl: row.bankLogoUrl,
    cityName: row.cityName,
    cityState: row.cityState,
    citySlug: row.citySlug,
    locality: row.locality,
    buildingName: row.buildingName,
    propertyTypeLabel: row.categoryName ?? ASSET_TYPE_FALLBACK[row.assetType],
    areaLabel: formatAreaLabel(row.areaValue, row.areaUnit),
    areaSqft: row.areaSqft,
    reservePriceInr: auction.reservePriceInr,
    emdAmountInr: auction.emdAmountInr,
    bidIncrementInr: auction.bidIncrementInr,
    emdDueAt: auction.emdDeadlineAt,
    auctionStartsAt: auction.startsAt,
    auctionEndsAt: auction.endsAt,
    images: images.map((image) => ({ url: image.url, alt: image.alt ?? row.title })),
    latitude: toNumber(row.latitude),
    longitude: toNumber(row.longitude),
    nearbyPlaces: nearby.map(
      (place): NearbyPlace => ({
        id: place.id,
        category: place.category,
        name: place.name,
        distanceKm: Number(place.distanceKm),
        latitude: toNumber(place.latitude),
        longitude: toNumber(place.longitude),
      }),
    ),
    isReauction: auction.isReauction,
    previousReservePriceInr: revisedDownFrom(previousPaise, reservePaise),
    priceDropPercent: dropPercent(previousPaise, reservePaise),
    auction,
    auctionHistory: [...events].sort(byNewest),

    borrowerName: canViewProtected ? { locked: false, value: row.borrowerName } : { locked: true },
    fullAddress: canViewProtected ? { locked: false, value: row.addressLine } : { locked: true },
    bankContact: canViewProtected
      ? {
          locked: false,
          name: row.bankContactName,
          phone: row.bankContactPhone,
          email: row.bankContactEmail,
        }
      : { locked: true, name: null, phone: null, email: null },
    // The notice PDF is not yet stored; the slot is gated the same way so wiring the
    // real file later is a data change, not a permissions change.
    auctionFileUrl: canViewProtected ? { locked: false, value: null } : { locked: true },
  };
}

/**
 * The reserve before the display event: the event recorded just before it (`events` is
 * in creation order), else the pre-0004 legacy figure. Mirrors `previousReservePricePaise`
 * in `auction-sql.ts`.
 */
function previousReservePaise(
  events: readonly AuctionEvent[],
  display: AuctionEvent,
  legacy: bigint | null,
): bigint | null {
  const index = events.findIndex((event) => event.id === display.id);
  const previous = index > 0 ? events[index - 1] : undefined;
  return previous ? inrToPaise(previous.reservePriceInr) : legacy;
}

/** Listings a viewer of this one is likely to want next: same city, still biddable, excluding itself. */
export async function findSimilarListings(
  listingId: string,
  citySlug: string,
  limit = 3,
  now = new Date(),
): Promise<ListingCard[]> {
  const rows = await cardQuery(
    now,
    and(eq(cities.slug, citySlug), ne(listings.id, listingId), inStatuses(ACTIONABLE)) as SQL,
  )
    .orderBy(desc(listings.publishedAt), asc(listings.id))
    .limit(clampLimit(limit));

  return rows.map((row) => toCard(row as CardRow));
}

const ASSET_TYPE_FALLBACK: Record<AssetType, string> = {
  residential: 'Residential Property',
  commercial: 'Commercial Property',
  industrial: 'Industrial Property',
  vehicle: 'Vehicle',
  machinery: 'Plant & Machinery',
  gold: 'Gold',
  land: 'Land',
};

/**
 * Render the area the way the notice quotes it.
 *
 * `numeric` comes back as a string to preserve precision, so trailing zeros are
 * trimmed rather than the value being coerced through a float.
 */
function formatAreaLabel(value: string | null, unit: string | null): string | null {
  if (!value || !unit) return null;
  const trimmed = value.replace(/\.?0+$/, '');
  return `${trimmed} ${AREA_UNIT_LABEL[unit] ?? unit}`;
}

/** `numeric` arrives as a string to preserve precision; convert only at the boundary. */
function toNumber(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
