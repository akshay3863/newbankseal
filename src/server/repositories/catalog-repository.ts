import 'server-only';

import { and, asc, desc, eq, sql, type SQL } from 'drizzle-orm';
import { db } from '@/db/client';
import { bankBranches, banks, categories, cities, listings } from '@/db/schema';
import type { BankProfile } from '@/domain/bank-branch';
import {
  stateSlug,
  type BankFacet,
  type CategoryFacet,
  type CityFacet,
  type InventoryFacts,
  type LocationIndex,
  type SiteFigures,
  type StateFacet,
} from '@/domain/listing';
import { displayAuctionColumn, displayAuctionJoin } from './auction-sql';
import { openScope, publicScope } from './listing-repository';

/**
 * Reference data for filters and the homepage, each with how many auctions it leads to.
 *
 * The counts are live and use the browse page's own default scope, so the number beside a
 * city is the number of results behind its link. Callers cache them (`home-service`,
 * `explore-service`); the `listing_count` columns are no longer read.
 */

/**
 * Open auctions per city, bank or category, as a joined subquery. Joined rather than
 * correlated: in a single-table select drizzle drops table names from SQL expressions, and
 * a correlated `cities.id` would silently become the subquery's own `id`.
 */
function openAuctionsBy(
  column: typeof listings.cityId | typeof listings.bankId | typeof listings.categoryId | typeof listings.branchId,
  now: Date,
  only?: SQL,
) {
  return db
    .select({ ownerId: sql<string>`${column}`.as('owner_id'), total: sql<number>`count(*)::int`.as('open_total') })
    .from(listings)
    .innerJoin(displayAuctionJoin(now), sql`true`)
    .where(and(openScope(), only))
    .groupBy(column)
    .as('open_auctions');
}

/** Cities with something to show, busiest first. Within one category when given. */
export async function findCitiesWithListings(limit = 24, categorySlug?: string, now = new Date()): Promise<CityFacet[]> {
  const inCategory = categorySlug
    ? sql`${listings.categoryId} = (select c.id from ${categories} c where c.slug = ${categorySlug})`
    : undefined;
  const open = openAuctionsBy(listings.cityId, now, inCategory);
  return db
    .select({ slug: cities.slug, name: cities.name, state: cities.state, listingCount: open.total })
    .from(cities)
    .innerJoin(open, eq(open.ownerId, cities.id))
    .orderBy(desc(open.total), asc(cities.name))
    .limit(clamp(limit, 24, 100));
}

/** A city with open auctions, and the middle of the ones that carry coordinates. */
export interface CityCentre extends CityFacet {
  latitude: number | null;
  longitude: number | null;
}

/**
 * Every city with open auctions, with the average position of its listings.
 *
 * The centre is derived from our own inventory rather than a geocoding service, so
 * resolving a visitor's position to a city sends their coordinates nowhere else. It is
 * only ever used to pick the nearest city, for which an average of approximate listing
 * pins is ample. A city whose listings have no coordinates gets a null centre and can
 * still be matched by name.
 */
export async function findOpenCityCentres(now = new Date()): Promise<CityCentre[]> {
  const open = openAuctionsBy(listings.cityId, now);
  const rows = await db
    .select({
      slug: cities.slug,
      name: cities.name,
      state: cities.state,
      listingCount: open.total,
      latitude: sql<string | null>`(
        select avg(${listings.latitude})::text from ${listings}
        where ${listings.cityId} = ${cities.id} and ${publicScope()} and ${listings.latitude} is not null
      )`,
      longitude: sql<string | null>`(
        select avg(${listings.longitude})::text from ${listings}
        where ${listings.cityId} = ${cities.id} and ${publicScope()} and ${listings.longitude} is not null
      )`,
    })
    .from(cities)
    .innerJoin(open, eq(open.ownerId, cities.id))
    .orderBy(desc(open.total), asc(cities.name));

  return rows.map((row) => ({
    ...row,
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
  }));
}

export async function findPopularCities(limit = 12, now = new Date()): Promise<CityFacet[]> {
  const open = openAuctionsBy(listings.cityId, now);
  return db
    .select({ slug: cities.slug, name: cities.name, state: cities.state, listingCount: countOrZero(open.total) })
    .from(cities)
    .leftJoin(open, eq(open.ownerId, cities.id))
    .where(eq(cities.isPopular, 1))
    .orderBy(asc(cities.name))
    .limit(clamp(limit, 12, 50));
}

/** Per state, for the homepage map. Sums the same per-city counts the page shows. */
export async function findStateFacets(now = new Date()): Promise<StateFacet[]> {
  const open = openAuctionsBy(listings.cityId, now);
  const total = sql<number>`sum(${open.total})::int`;
  return db
    .select({ name: cities.state, listingCount: total })
    .from(cities)
    .innerJoin(open, eq(open.ownerId, cities.id))
    .groupBy(cities.state)
    .orderBy(desc(total), asc(cities.state));
}

export async function findBanks(limit = 20, now = new Date()): Promise<BankFacet[]> {
  const open = openAuctionsBy(listings.bankId, now);
  return db
    .select({ ...bankColumns, listingCount: countOrZero(open.total) })
    .from(banks)
    .leftJoin(open, eq(open.ownerId, banks.id))
    .orderBy(asc(banks.displayOrder), asc(banks.name))
    .limit(clamp(limit, 20, 100));
}

export async function findCategories(now = new Date()): Promise<CategoryFacet[]> {
  const open = openAuctionsBy(listings.categoryId, now);
  return db
    .select({
      slug: categories.slug,
      name: categories.name,
      iconKey: categories.iconKey,
      listingCount: countOrZero(open.total),
      assetType: categories.assetType,
    })
    .from(categories)
    .leftJoin(open, eq(open.ownerId, categories.id))
    .orderBy(asc(categories.displayOrder), asc(categories.name));
}

const bankColumns = { slug: banks.slug, name: banks.name, shortName: banks.shortName, logoUrl: banks.logoUrl };
const countOrZero = (total: SQL.Aliased<number>) => sql<number>`coalesce(${total}, 0)`;

/** How much is on offer right now, for the site's headline figures. */
export async function findOpenFigures(now = new Date()): Promise<SiteFigures> {
  const [row] = await db
    .select({ listings: sql<number>`count(*)::int`, banks: sql<number>`count(distinct ${listings.bankId})::int` })
    .from(listings)
    .innerJoin(displayAuctionJoin(now), sql`true`)
    .where(openScope());
  return row ?? { listings: 0, banks: 0 };
}

/** What one bank is selling, or what is for sale in one city. */
export async function findInventoryFacts(
  scope: { bank: string } | { city: string },
  now = new Date(),
): Promise<InventoryFacts> {
  const byBank = 'bank' in scope;
  const where = and(openScope(), byBank ? eq(banks.slug, scope.bank) : eq(cities.slug, scope.city));
  const reserve = displayAuctionColumn('reserve_price_paise');
  const total = sql<number>`count(*)::int`;
  const [slug, name] = byBank ? [cities.slug, cities.name] : [banks.slug, banks.name];

  const [[facts], related] = await Promise.all([
    db
      .select({
        min: sql<string | null>`min(${reserve})`,
        max: sql<string | null>`max(${reserve})`,
        next: sql<string | Date | null>`min(${displayAuctionColumn('starts_at')}) filter (where ${displayAuctionColumn('status')} = 'UPCOMING')`,
      })
      .from(listings)
      .innerJoin(cities, eq(cities.id, listings.cityId))
      .innerJoin(banks, eq(banks.id, listings.bankId))
      .innerJoin(displayAuctionJoin(now), sql`true`)
      .where(where),
    db
      .select({ slug: sql<string>`${slug}`, name: sql<string>`${name}`, listingCount: total })
      .from(listings)
      .innerJoin(cities, eq(cities.id, listings.cityId))
      .innerJoin(banks, eq(banks.id, listings.bankId))
      .innerJoin(displayAuctionJoin(now), sql`true`)
      .where(where)
      .groupBy(slug, name)
      .orderBy(desc(total), asc(name))
      .limit(12),
  ]);

  // Each driver returns aggregates its own way: text, bigint, or a Date.
  const inr = (paise: string | null | undefined) => (paise === null || paise === undefined ? null : Number(paise) / 100);
  return {
    minReserveInr: inr(facts?.min),
    maxReserveInr: inr(facts?.max),
    nextAuctionAt: facts?.next ? new Date(facts.next).toISOString() : null,
    related,
  };
}

export async function findBank(slug: string): Promise<Omit<BankFacet, 'listingCount'> | null> {
  const [row] = await db.select(bankColumns).from(banks).where(eq(banks.slug, slug)).limit(1);
  return row ?? null;
}

/**
 * `/banks/[slug]`'s profile: the head office and every branch, each branch with its open
 * auctions. Branches without any are kept: a buyer looking for "SBI Vachhra" learns the
 * bank has a branch there even while nothing is for sale.
 */
export async function findBankProfile(slug: string, now = new Date()): Promise<BankProfile | null> {
  const [bank] = await db
    .select({
      id: banks.id,
      ...bankColumns,
      about: banks.about,
      website: banks.website,
      addressLine: banks.addressLine,
      city: banks.city,
      state: banks.state,
      pincode: banks.pincode,
    })
    .from(banks)
    .where(eq(banks.slug, slug))
    .limit(1);
  if (!bank) return null;

  const open = openAuctionsBy(listings.branchId, now, eq(listings.bankId, bank.id));
  const branches = await db
    .select({
      slug: bankBranches.slug,
      name: bankBranches.name,
      ifsc: bankBranches.ifsc,
      addressLine: bankBranches.addressLine,
      pincode: bankBranches.pincode,
      cityName: cities.name,
      citySlug: cities.slug,
      state: cities.state,
      listingCount: countOrZero(open.total),
    })
    .from(bankBranches)
    .innerJoin(cities, eq(cities.id, bankBranches.cityId))
    .leftJoin(open, eq(open.ownerId, bankBranches.id))
    .where(eq(bankBranches.bankId, bank.id))
    .orderBy(asc(cities.state), asc(cities.name), asc(bankBranches.name))
    .limit(2000);

  const { id: _id, ...profile } = bank;
  return { ...profile, branches };
}

/** A branch's display name, e.g. "SBI Vachhra", for the browse page's heading. */
export async function findBranchName(bankSlug: string, branchSlug: string): Promise<string | null> {
  const [row] = await db
    .select({ bank: sql<string>`coalesce(${banks.shortName}, ${banks.name})`, branch: bankBranches.name })
    .from(bankBranches)
    .innerJoin(banks, eq(banks.id, bankBranches.bankId))
    .where(and(eq(banks.slug, bankSlug), eq(bankBranches.slug, branchSlug)))
    .limit(1);
  return row ? `${row.bank} ${row.branch}` : null;
}

export async function findCity(slug: string): Promise<Omit<CityFacet, 'listingCount'> | null> {
  const [row] = await db
    .select({ slug: cities.slug, name: cities.name, state: cities.state })
    .from(cities)
    .where(eq(cities.slug, slug))
    .limit(1);
  return row ?? null;
}

/**
 * States and cities for the location filters (`GET /api/locations`). Only places with open
 * auctions, so no option leads to an empty page.
 */
export async function findLocationIndex(now = new Date()): Promise<LocationIndex> {
  const rows = await findCitiesWithListings(100, undefined, now);
  const sorted = rows.sort((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name));

  const states = new Map<string, LocationIndex['states'][number]>();
  for (const city of sorted) {
    const slug = stateSlug(city.state);
    const entry = states.get(slug) ?? { slug, name: city.state, listingCount: 0 };
    entry.listingCount += city.listingCount;
    states.set(slug, entry);
  }
  return { states: [...states.values()], cities: sorted };
}

function clamp(value: number, fallback: number, max: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Math.max(Math.trunc(value), 1), max);
}
