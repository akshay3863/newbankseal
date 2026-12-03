import 'server-only';

import { and, asc, eq, ilike, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '@/db/client';
import { banks, categories, cities, listings, type Bank, type City } from '@/db/schema';
import type { AdminBank, AdminCity } from '@/domain/admin/catalog';
import { escapeLike, publicScope } from './listing-repository';

/**
 * Admin reads and writes of banks and cities (04's `/admin/banks`, `/admin/locations`).
 *
 * Each write is one statement, so these run on the ordinary client without a
 * transaction. The unique indexes on `slug` are the final word on duplicates; the
 * service's own checks exist to give the admin a readable error first.
 */

/**
 * Published listings per bank and per city, live — the figure an admin acts on, never
 * the cached counter. Joined as a grouped subquery rather than written as a correlated
 * one: in a single-table select drizzle drops table names from SQL expressions, so a
 * correlated `banks.id` would silently become the subquery's own `id`.
 */
function liveCounts(column: typeof listings.bankId | typeof listings.cityId, alias: string) {
  return db
    .select({ ownerId: sql<string>`${column}`.as('owner_id'), count: sql<number>`count(*)::int`.as('live_count') })
    .from(listings)
    .where(publicScope())
    .groupBy(column)
    .as(alias);
}

function toAdminBank(row: Bank & { liveCount: number }): AdminBank {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    shortName: row.shortName,
    logoUrl: row.logoUrl,
    contactName: row.contactName,
    contactPhone: row.contactPhone,
    contactEmail: row.contactEmail,
    displayOrder: row.displayOrder,
    listingCount: row.liveCount,
  };
}

function toAdminCity(row: City & { liveCount: number }): AdminCity {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    state: row.state,
    isPopular: row.isPopular === 1,
    listingCount: row.liveCount,
  };
}

// --- Banks ----------------------------------------------------------------------------

export async function findAdminBanks(): Promise<AdminBank[]> {
  const counts = liveCounts(listings.bankId, 'bank_counts');
  const rows = await db
    .select({ bank: banks, liveCount: sql<number>`coalesce(${counts.count}, 0)` })
    .from(banks)
    .leftJoin(counts, eq(counts.ownerId, banks.id))
    .orderBy(asc(banks.displayOrder), asc(banks.name), asc(banks.id))
    .limit(500);
  return rows.map((row) => toAdminBank({ ...row.bank, liveCount: row.liveCount }));
}

export async function findAdminBank(id: string): Promise<AdminBank | null> {
  const counts = liveCounts(listings.bankId, 'bank_counts');
  const [row] = await db
    .select({ bank: banks, liveCount: sql<number>`coalesce(${counts.count}, 0)` })
    .from(banks)
    .leftJoin(counts, eq(counts.ownerId, banks.id))
    .where(eq(banks.id, id))
    .limit(1);
  return row ? toAdminBank({ ...row.bank, liveCount: row.liveCount }) : null;
}

/** Another bank already using this name or slug, compared case-insensitively. */
export async function findBankClash(
  values: { name?: string; slug?: string },
  exceptId?: string,
): Promise<{ name: boolean; slug: boolean }> {
  const tests: SQL[] = [];
  if (values.name) tests.push(sql`lower(${banks.name}) = lower(${values.name})`);
  if (values.slug) tests.push(eq(banks.slug, values.slug));
  if (tests.length === 0) return { name: false, slug: false };

  const rows = await db
    .select({ name: banks.name, slug: banks.slug })
    .from(banks)
    .where(and(or(...tests), exceptId ? ne(banks.id, exceptId) : undefined));
  return {
    name: Boolean(values.name) && rows.some((row) => row.name.toLowerCase() === values.name?.toLowerCase()),
    slug: Boolean(values.slug) && rows.some((row) => row.slug === values.slug),
  };
}

export async function insertBank(values: typeof banks.$inferInsert): Promise<string> {
  const [row] = await db.insert(banks).values(values).returning({ id: banks.id });
  if (!row) throw new Error('bank insert returned no row');
  return row.id;
}

/** False when there is no such bank. */
export async function updateBankRow(id: string, values: Partial<typeof banks.$inferInsert>): Promise<boolean> {
  const rows = await db.update(banks).set(values).where(eq(banks.id, id)).returning({ id: banks.id });
  return rows.length > 0;
}

/** Categories are fixed reference data; the listing form only needs to name them. */
export async function findCategoryOptions(): Promise<Array<{ id: string; name: string }>> {
  return db
    .select({ id: categories.id, name: categories.name })
    .from(categories)
    .orderBy(asc(categories.displayOrder), asc(categories.name));
}

// --- Cities ---------------------------------------------------------------------------

export async function findAdminCities(filters: { q?: string; state?: string }): Promise<AdminCity[]> {
  const conditions: SQL[] = [];
  if (filters.state) conditions.push(eq(cities.state, filters.state));
  if (filters.q) conditions.push(ilike(cities.name, `%${escapeLike(filters.q)}%`));

  const counts = liveCounts(listings.cityId, 'city_counts');
  const rows = await db
    .select({ city: cities, liveCount: sql<number>`coalesce(${counts.count}, 0)` })
    .from(cities)
    .leftJoin(counts, eq(counts.ownerId, cities.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(cities.state), asc(cities.name), asc(cities.id))
    .limit(1000);
  return rows.map((row) => toAdminCity({ ...row.city, liveCount: row.liveCount }));
}

export async function findAdminCity(id: string): Promise<AdminCity | null> {
  const counts = liveCounts(listings.cityId, 'city_counts');
  const [row] = await db
    .select({ city: cities, liveCount: sql<number>`coalesce(${counts.count}, 0)` })
    .from(cities)
    .leftJoin(counts, eq(counts.ownerId, cities.id))
    .where(eq(cities.id, id))
    .limit(1);
  return row ? toAdminCity({ ...row.city, liveCount: row.liveCount }) : null;
}

/** Cities with this name in any state, and whether a slug is in use. */
export async function findCityClash(
  values: { name?: string; slug?: string },
  exceptId?: string,
): Promise<{ sameName: Array<{ state: string; slug: string }>; slugTaken: boolean }> {
  const tests: SQL[] = [];
  if (values.name) tests.push(sql`lower(${cities.name}) = lower(${values.name})`);
  if (values.slug) tests.push(eq(cities.slug, values.slug));
  if (tests.length === 0) return { sameName: [], slugTaken: false };

  const rows = await db
    .select({ name: cities.name, state: cities.state, slug: cities.slug })
    .from(cities)
    .where(and(or(...tests), exceptId ? ne(cities.id, exceptId) : undefined));
  return {
    sameName: rows
      .filter((row) => values.name && row.name.toLowerCase() === values.name.toLowerCase())
      .map(({ state, slug }) => ({ state, slug })),
    slugTaken: Boolean(values.slug) && rows.some((row) => row.slug === values.slug),
  };
}

export async function insertCity(values: typeof cities.$inferInsert): Promise<string> {
  const [row] = await db.insert(cities).values(values).returning({ id: cities.id });
  if (!row) throw new Error('city insert returned no row');
  return row.id;
}

export async function updateCityRow(id: string, values: Partial<typeof cities.$inferInsert>): Promise<boolean> {
  const rows = await db.update(cities).set(values).where(eq(cities.id, id)).returning({ id: cities.id });
  return rows.length > 0;
}
