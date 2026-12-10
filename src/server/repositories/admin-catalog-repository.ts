import 'server-only';

import { and, asc, eq, ilike, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '@/db/client';
import { bankBranches, banks, categories, cities, listings, type Bank, type City } from '@/db/schema';
import type { AdminBank, AdminBranch, AdminCity } from '@/domain/admin/catalog';
import type { AssetType } from '@/domain/listing';
import { escapeLike, publicScope } from './listing-repository';

/**
 * Admin reads and writes of banks, their branches and cities (04's `/admin/banks`, `/admin/locations`).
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
    // Named after the alias: drizzle writes a join on this column unqualified, so two
    // subqueries in one select that both said `owner_id` would make it ambiguous.
    .select({ ownerId: sql<string>`${column}`.as(`${alias}_owner`), count: sql<number>`count(*)::int`.as('live_count') })
    .from(listings)
    .where(publicScope())
    .groupBy(column)
    .as(alias);
}

function toAdminBank(row: Bank & { liveCount: number; totalCount: number; branchCount: number }): AdminBank {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    shortName: row.shortName,
    logoUrl: row.logoUrl,
    contactName: row.contactName,
    contactPhone: row.contactPhone,
    contactEmail: row.contactEmail,
    about: row.about,
    website: row.website,
    addressLine: row.addressLine,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    displayOrder: row.displayOrder,
    listingCount: row.liveCount,
    totalListings: row.totalCount,
    branchCount: row.branchCount,
  };
}

function toAdminCity(row: City & { liveCount: number; totalCount: number; branchCount: number }): AdminCity {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    state: row.state,
    isPopular: row.isPopular === 1,
    listingCount: row.liveCount,
    totalListings: row.totalCount,
    branchCount: row.branchCount,
  };
}

// --- Banks ----------------------------------------------------------------------------

/**
 * Every listing per owner, drafts and deleted ones included: the foreign keys count those
 * too, so this is the number that decides whether a bank or branch can be deleted.
 */
function allCounts(column: typeof listings.bankId | typeof listings.branchId | typeof listings.cityId, alias: string) {
  return db
    .select({ ownerId: sql<string>`${column}`.as(`${alias}_owner`), count: sql<number>`count(*)::int`.as('total_count') })
    .from(listings)
    .where(sql`${column} is not null`)
    .groupBy(column)
    .as(alias);
}

function branchCounts() {
  return db
    .select({ ownerId: sql<string>`${bankBranches.bankId}`.as('branch_counts_owner'), count: sql<number>`count(*)::int`.as('branch_count') })
    .from(bankBranches)
    .groupBy(bankBranches.bankId)
    .as('branch_counts');
}

function selectAdminBanks() {
  const live = liveCounts(listings.bankId, 'bank_counts');
  const total = allCounts(listings.bankId, 'bank_totals');
  const branches = branchCounts();
  return db
    .select({
      bank: banks,
      liveCount: sql<number>`coalesce(${live.count}, 0)`,
      totalCount: sql<number>`coalesce(${total.count}, 0)`,
      branchCount: sql<number>`coalesce(${branches.count}, 0)`,
    })
    .from(banks)
    .leftJoin(live, eq(live.ownerId, banks.id))
    .leftJoin(total, eq(total.ownerId, banks.id))
    .leftJoin(branches, eq(branches.ownerId, banks.id));
}

export async function findAdminBanks(): Promise<AdminBank[]> {
  const rows = await selectAdminBanks().orderBy(asc(banks.displayOrder), asc(banks.name), asc(banks.id)).limit(1000);
  return rows.map(({ bank, ...counts }) => toAdminBank({ ...bank, ...counts }));
}

export async function findAdminBank(id: string): Promise<AdminBank | null> {
  const [row] = await selectAdminBanks().where(eq(banks.id, id)).limit(1);
  return row ? toAdminBank({ ...row.bank, liveCount: row.liveCount, totalCount: row.totalCount, branchCount: row.branchCount }) : null;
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

/**
 * False when there is no such bank. Its branches go with it (`on delete cascade`); a
 * listing anywhere under it makes Postgres refuse, which the service reports.
 */
export async function deleteBankRow(id: string): Promise<boolean> {
  const rows = await db.delete(banks).where(eq(banks.id, id)).returning({ id: banks.id });
  return rows.length > 0;
}

// --- Branches -------------------------------------------------------------------------

function selectAdminBranches() {
  const total = allCounts(listings.branchId, 'branch_totals');
  return db
    .select({
      id: bankBranches.id,
      bankId: bankBranches.bankId,
      slug: bankBranches.slug,
      name: bankBranches.name,
      ifsc: bankBranches.ifsc,
      cityId: bankBranches.cityId,
      cityName: cities.name,
      state: cities.state,
      addressLine: bankBranches.addressLine,
      pincode: bankBranches.pincode,
      phone: bankBranches.phone,
      email: bankBranches.email,
      listingCount: sql<number>`coalesce(${total.count}, 0)`,
    })
    .from(bankBranches)
    .innerJoin(cities, eq(cities.id, bankBranches.cityId))
    .leftJoin(total, eq(total.ownerId, bankBranches.id));
}

/** Every bank's branches, for the listing form's branch choice. */
export async function findAllBranchOptions(): Promise<Array<{ id: string; bankId: string; cityId: string; name: string; cityName: string }>> {
  return db
    .select({ id: bankBranches.id, bankId: bankBranches.bankId, cityId: bankBranches.cityId, name: bankBranches.name, cityName: cities.name })
    .from(bankBranches)
    .innerJoin(cities, eq(cities.id, bankBranches.cityId))
    .orderBy(asc(cities.name), asc(bankBranches.name))
    .limit(5000);
}

/** In the order the tree shows them: state, city, branch. */
export async function findAdminBranches(bankId: string): Promise<AdminBranch[]> {
  return selectAdminBranches()
    .where(eq(bankBranches.bankId, bankId))
    .orderBy(asc(cities.state), asc(cities.name), asc(bankBranches.name))
    .limit(2000);
}

/** Null when there is no such branch under this bank: a branch is only reached through its bank. */
export async function findAdminBranch(bankId: string, id: string): Promise<AdminBranch | null> {
  const [row] = await selectAdminBranches()
    .where(and(eq(bankBranches.bankId, bankId), eq(bankBranches.id, id)))
    .limit(1);
  return row ?? null;
}

/** Another branch of this bank with the same name in the same city, or the same slug. */
export async function findBranchClash(
  bankId: string,
  values: { name?: string; cityId?: string; slug?: string },
  exceptId?: string,
): Promise<{ name: boolean; slug: boolean }> {
  const tests: SQL[] = [];
  if (values.name && values.cityId) {
    tests.push(and(sql`lower(${bankBranches.name}) = lower(${values.name})`, eq(bankBranches.cityId, values.cityId))!);
  }
  if (values.slug) tests.push(eq(bankBranches.slug, values.slug));
  if (tests.length === 0) return { name: false, slug: false };

  const rows = await db
    .select({ name: bankBranches.name, cityId: bankBranches.cityId, slug: bankBranches.slug })
    .from(bankBranches)
    .where(and(eq(bankBranches.bankId, bankId), or(...tests), exceptId ? ne(bankBranches.id, exceptId) : undefined));
  return {
    name: rows.some((row) => row.cityId === values.cityId && row.name.toLowerCase() === values.name?.toLowerCase()),
    slug: Boolean(values.slug) && rows.some((row) => row.slug === values.slug),
  };
}

export async function insertBranch(values: typeof bankBranches.$inferInsert): Promise<string> {
  const [row] = await db.insert(bankBranches).values(values).returning({ id: bankBranches.id });
  if (!row) throw new Error('branch insert returned no row');
  return row.id;
}

export async function updateBranchRow(
  bankId: string,
  id: string,
  values: Partial<typeof bankBranches.$inferInsert>,
): Promise<boolean> {
  const rows = await db
    .update(bankBranches)
    .set(values)
    .where(and(eq(bankBranches.bankId, bankId), eq(bankBranches.id, id)))
    .returning({ id: bankBranches.id });
  return rows.length > 0;
}

export async function deleteBranchRow(bankId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(bankBranches)
    .where(and(eq(bankBranches.bankId, bankId), eq(bankBranches.id, id)))
    .returning({ id: bankBranches.id });
  return rows.length > 0;
}

/** A city's slug, or null when there is no such city: checked before a branch is placed in it. */
export async function findCitySlug(id: string): Promise<string | null> {
  const [row] = await db.select({ slug: cities.slug }).from(cities).where(eq(cities.id, id)).limit(1);
  return row?.slug ?? null;
}

/** Categories are fixed reference data; the listing form only needs to name them. */
export async function findCategoryOptions(): Promise<Array<{ id: string; name: string; assetType: AssetType }>> {
  return db
    .select({ id: categories.id, name: categories.name, assetType: categories.assetType })
    .from(categories)
    .orderBy(asc(categories.displayOrder), asc(categories.name));
}

// --- Cities ---------------------------------------------------------------------------

function cityBranchCounts() {
  return db
    .select({ ownerId: sql<string>`${bankBranches.cityId}`.as('city_branch_owner'), count: sql<number>`count(*)::int`.as('branch_count') })
    .from(bankBranches)
    .groupBy(bankBranches.cityId)
    .as('city_branch_counts');
}

function selectAdminCities() {
  const live = liveCounts(listings.cityId, 'city_counts');
  const total = allCounts(listings.cityId, 'city_totals');
  const branches = cityBranchCounts();
  return db
    .select({
      city: cities,
      liveCount: sql<number>`coalesce(${live.count}, 0)`,
      totalCount: sql<number>`coalesce(${total.count}, 0)`,
      branchCount: sql<number>`coalesce(${branches.count}, 0)`,
    })
    .from(cities)
    .leftJoin(live, eq(live.ownerId, cities.id))
    .leftJoin(total, eq(total.ownerId, cities.id))
    .leftJoin(branches, eq(branches.ownerId, cities.id));
}

export async function findAdminCities(filters: { q?: string; state?: string }): Promise<AdminCity[]> {
  const conditions: SQL[] = [];
  if (filters.state) conditions.push(eq(cities.state, filters.state));
  if (filters.q) conditions.push(ilike(cities.name, `%${escapeLike(filters.q)}%`));

  const rows = await selectAdminCities()
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(cities.state), asc(cities.name), asc(cities.id))
    .limit(1000);
  return rows.map(({ city, ...counts }) => toAdminCity({ ...city, ...counts }));
}

export async function findAdminCity(id: string): Promise<AdminCity | null> {
  const [row] = await selectAdminCities().where(eq(cities.id, id)).limit(1);
  return row ? toAdminCity({ ...row.city, liveCount: row.liveCount, totalCount: row.totalCount, branchCount: row.branchCount }) : null;
}

/** False when there is no such city. Postgres refuses while a listing or branch is in it. */
export async function deleteCityRow(id: string): Promise<boolean> {
  const rows = await db.delete(cities).where(eq(cities.id, id)).returning({ id: cities.id });
  return rows.length > 0;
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
