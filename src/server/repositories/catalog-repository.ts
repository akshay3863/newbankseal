import 'server-only';

import { asc, desc, eq, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import { banks, categories, cities, listings } from '@/db/schema';
import { stateSlug, type BankFacet, type CategoryFacet, type CityFacet, type LocationIndex, type StateFacet } from '@/domain/listing';
import { publicScope } from './listing-repository';

/**
 * Reference-data reads. These power the filter chips and are the same for every
 * visitor, so they are safe to cache aggressively at the service layer.
 */

export async function findCitiesWithListings(limit = 24): Promise<CityFacet[]> {
  const rows = await db
    .select({
      slug: cities.slug,
      name: cities.name,
      state: cities.state,
      listingCount: cities.listingCount,
    })
    .from(cities)
    .where(sql`${cities.listingCount} > 0`)
    .orderBy(desc(cities.listingCount), asc(cities.name))
    .limit(clamp(limit, 24, 100));

  return rows;
}

export async function findPopularCities(limit = 12): Promise<CityFacet[]> {
  const rows = await db
    .select({
      slug: cities.slug,
      name: cities.name,
      state: cities.state,
      listingCount: cities.listingCount,
    })
    .from(cities)
    .where(sql`${cities.isPopular} = 1`)
    .orderBy(asc(cities.name))
    .limit(clamp(limit, 12, 50));

  return rows;
}

/**
 * Listing totals per state, summed from the per-city counters rather than counted from
 * `listings`, so the map agrees with the city chips and Top Cities on the same page.
 * Both read the same denormalised figure; counting rows here would put two different
 * numbers for Maharashtra a scroll apart.
 */
export async function findStateFacets(): Promise<StateFacet[]> {
  const total = sql<number>`sum(${cities.listingCount})::int`;

  const rows = await db
    .select({ name: cities.state, listingCount: total })
    .from(cities)
    .where(sql`${cities.listingCount} > 0`)
    .groupBy(cities.state)
    .orderBy(desc(total), asc(cities.state));

  return rows;
}

export async function findBanks(limit = 20): Promise<BankFacet[]> {
  const rows = await db
    .select({
      slug: banks.slug,
      name: banks.name,
      shortName: banks.shortName,
      listingCount: banks.listingCount,
      logoUrl: banks.logoUrl,
    })
    .from(banks)
    .orderBy(asc(banks.displayOrder), asc(banks.name))
    .limit(clamp(limit, 20, 100));

  return rows;
}

export async function findCategories(): Promise<CategoryFacet[]> {
  const rows = await db
    .select({
      slug: categories.slug,
      name: categories.name,
      iconKey: categories.iconKey,
      listingCount: categories.listingCount,
      assetType: categories.assetType,
    })
    .from(categories)
    .orderBy(asc(categories.displayOrder), asc(categories.name));

  return rows;
}

function clamp(value: number, fallback: number, max: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Math.max(Math.trunc(value), 1), max);
}

/**
 * States and cities with public inventory, for the location filters (`GET /api/locations`).
 *
 * Counted live from `listings` under `publicScope()`, not read from the denormalised
 * `cities.listing_count`: that counter is refreshed only by the seed today, and a filter
 * offering a city that has nothing public — or hiding one that does — is worse than a
 * grouped count over a small table.
 */
export async function findLocationIndex(): Promise<LocationIndex> {
  const count = sql<number>`count(*)::int`;
  const rows = await db
    .select({ slug: cities.slug, name: cities.name, state: cities.state, listingCount: count })
    .from(listings)
    .innerJoin(cities, eq(cities.id, listings.cityId))
    .where(publicScope())
    .groupBy(cities.slug, cities.name, cities.state)
    .orderBy(asc(cities.state), asc(cities.name));

  const states = new Map<string, LocationIndex['states'][number]>();
  for (const row of rows) {
    const slug = stateSlug(row.state);
    const entry = states.get(slug) ?? { slug, name: row.state, listingCount: 0 };
    entry.listingCount += row.listingCount;
    states.set(slug, entry);
  }

  return { states: [...states.values()], cities: rows };
}
