import 'server-only';

import { and, desc, asc, eq, ilike, inArray, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '@/db/client';
import { cities, enquiries, listings, savedSearches, users, watchlistItems } from '@/db/schema';
import type { AdminUserDetail, AdminUserEnquiryRef, AdminUserListingRef, AdminUserRow } from '@/domain/admin/user';
import { MAX_PAGE, MAX_PER_PAGE, type PaginatedResult } from '@/domain/api';
import type { AdminUserQuery } from '@/lib/validation/admin-user';
import { escapeLike } from './listing-repository';

/**
 * The user screens are for the people the product serves. Super admins are staff,
 * provisioned by the CLI rather than signing up, and listing them beside customers mixes
 * the two and puts staff accounts one click from a customer's details. Excluded here, in
 * the query, so neither the list, its count nor the popup can show one.
 */
const CUSTOMERS_ONLY = ne(users.role, 'admin');

/**
 * The admin user list (04). Selects named columns only — never `select()` on `users`,
 * which would carry the password hash into memory on a path that feeds a response.
 */
export async function findAdminUsers(query: AdminUserQuery, now = new Date()): Promise<PaginatedResult<AdminUserRow>> {
  const page = Math.min(Math.max(Math.trunc(query.page), 1), MAX_PAGE);
  const perPage = Math.min(Math.max(Math.trunc(query.perPage), 1), MAX_PER_PAGE);

  const conditions: SQL[] = [isNull(users.deletedAt), CUSTOMERS_ONLY];
  if (query.role) conditions.push(eq(users.role, query.role));
  if (query.status) conditions.push(eq(users.status, query.status));
  if (query.q) {
    const term = `%${escapeLike(query.q)}%`;
    const text = or(ilike(users.emailNormalized, term), ilike(users.fullName, term));
    if (text) conditions.push(text);
  }
  const where = and(...conditions);

  const [rows, totals] = await Promise.all([
    db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        status: users.status,
        emailVerifiedAt: users.emailVerifiedAt,
        lockedUntil: users.lockedUntil,
        createdAt: users.createdAt,
        lastLoginAt: users.lastLoginAt,
      })
      .from(users)
      .where(where)
      .orderBy(desc(users.createdAt), asc(users.id))
      .limit(perPage)
      .offset((page - 1) * perPage),
    db.select({ total: sql<number>`count(*)::int` }).from(users).where(where),
  ]);

  const total = totals[0]?.total ?? 0;
  return {
    items: rows.map(
      (row): AdminUserRow => ({
        id: row.id,
        email: row.email,
        fullName: row.fullName,
        role: row.role,
        status: row.status,
        emailVerified: row.emailVerifiedAt !== null,
        locked: row.lockedUntil !== null && row.lockedUntil > now,
        createdAt: row.createdAt.toISOString(),
        lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
      }),
    ),
    total,
    page,
    perPage,
    totalPages: Math.max(1, Math.ceil(total / perPage)),
  };
}

/** How many saved and enquired listings the popup lists. Older ones are counted, not shown. */
const DETAIL_LIST_LIMIT = 20;

/**
 * One user for the admin "View" popup, or null when there is no such (undeleted) user.
 * Named columns again: the password hash never leaves the database on this path either.
 */
export async function findAdminUserDetail(id: string, now = new Date()): Promise<AdminUserDetail | null> {
  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      role: users.role,
      status: users.status,
      emailVerifiedAt: users.emailVerifiedAt,
      lockedUntil: users.lockedUntil,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
      phone: users.phone,
      phoneVerifiedAt: users.phoneVerifiedAt,
      marketingOptIn: users.marketingOptIn,
      city: users.city,
      state: users.state,
    })
    .from(users)
    .where(and(eq(users.id, id), isNull(users.deletedAt), CUSTOMERS_ONLY))
    .limit(1);
  if (!row) return null;

  const listingRef = {
    id: listings.id,
    slug: listings.slug,
    title: listings.title,
    status: listings.status,
    cityName: cities.name,
    citySlug: cities.slug,
  };

  const [saved, enquired, searches] = await Promise.all([
    db
      .select({ ...listingRef, at: watchlistItems.createdAt })
      .from(watchlistItems)
      .innerJoin(listings, eq(listings.id, watchlistItems.listingId))
      .innerJoin(cities, eq(cities.id, listings.cityId))
      .where(eq(watchlistItems.userId, id))
      .orderBy(desc(watchlistItems.createdAt))
      .limit(DETAIL_LIST_LIMIT),
    // Only enquiries sent while signed in carry the user id. Matching anonymous ones by
    // email would attribute a stranger's enquiry to whoever registered that address later.
    db
      .select({ ...listingRef, at: enquiries.createdAt, enquiryStatus: enquiries.status, phone: enquiries.phone })
      .from(enquiries)
      .innerJoin(listings, eq(listings.id, enquiries.listingId))
      .innerJoin(cities, eq(cities.id, listings.cityId))
      .where(and(eq(enquiries.userId, id), isNotNull(enquiries.listingId)))
      .orderBy(desc(enquiries.createdAt))
      .limit(DETAIL_LIST_LIMIT),
    db.select({ filters: savedSearches.filters }).from(savedSearches).where(eq(savedSearches.userId, id)),
  ]);

  // Where the user is looking, most mentioned first: saved lots, enquiries, saved searches.
  const tally = new Map<string, { name: string; slug: string; count: number }>();
  const count = (slug: string, name: string) => {
    const entry = tally.get(slug) ?? { name, slug, count: 0 };
    entry.count += 1;
    tally.set(slug, entry);
  };
  for (const item of [...saved, ...enquired]) count(item.citySlug, item.cityName);
  const searchedSlugs = [...new Set(searches.map((search) => search.filters.city).filter((slug): slug is string => !!slug))];
  if (searchedSlugs.length > 0) {
    const named = await db.select({ slug: cities.slug, name: cities.name }).from(cities).where(inArray(cities.slug, searchedSlugs));
    for (const city of named) count(city.slug, city.name);
  }

  const ref = (item: (typeof saved)[number]): AdminUserListingRef => ({
    id: item.id,
    slug: item.slug,
    title: item.title,
    cityName: item.cityName,
    status: item.status,
    at: item.at.toISOString(),
  });

  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    status: row.status,
    emailVerified: row.emailVerifiedAt !== null,
    locked: row.lockedUntil !== null && row.lockedUntil > now,
    createdAt: row.createdAt.toISOString(),
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    city: row.city,
    state: row.state,
    phone: row.phone,
    phoneVerified: row.phoneVerifiedAt !== null,
    enquiryPhone: row.phone ? null : (enquired.find((item) => item.phone)?.phone ?? null),
    marketingOptIn: row.marketingOptIn,
    cities: [...tally.values()].sort((a, b) => b.count - a.count).map(({ name, slug }) => ({ name, slug })),
    savedListings: saved.map(ref),
    interestedListings: enquired.map((item): AdminUserEnquiryRef => ({ ...ref(item), enquiryStatus: item.enquiryStatus })),
    savedSearchCount: searches.length,
  };
}
