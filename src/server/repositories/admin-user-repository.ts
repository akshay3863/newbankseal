import 'server-only';

import { and, desc, asc, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db } from '@/db/client';
import { users } from '@/db/schema';
import type { AdminUserRow } from '@/domain/admin/user';
import { MAX_PAGE, MAX_PER_PAGE, type PaginatedResult } from '@/domain/api';
import type { AdminUserQuery } from '@/lib/validation/admin-user';
import { escapeLike } from './listing-repository';

/**
 * The admin user list (04). Selects named columns only — never `select()` on `users`,
 * which would carry the password hash into memory on a path that feeds a response.
 */
export async function findAdminUsers(query: AdminUserQuery, now = new Date()): Promise<PaginatedResult<AdminUserRow>> {
  const page = Math.min(Math.max(Math.trunc(query.page), 1), MAX_PAGE);
  const perPage = Math.min(Math.max(Math.trunc(query.perPage), 1), MAX_PER_PAGE);

  const conditions: SQL[] = [isNull(users.deletedAt)];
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
