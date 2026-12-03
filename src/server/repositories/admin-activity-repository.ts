import 'server-only';

import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import { auditLogs, listings, users } from '@/db/schema';
import { ACTIVITY_LABEL, type AdminActivity } from '@/domain/admin/activity';

/**
 * Recent editorial changes. Auction and image entries carry their listing in the metadata;
 * listing entries are the entity themselves.
 */
export async function findRecentActivity(limit: number): Promise<AdminActivity[]> {
  const listingId = sql`coalesce(${auditLogs.metadata}->>'listingId',
    case when ${auditLogs.entityType} = 'listing' then ${auditLogs.entityId}::text end)`;
  const rows = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      createdAt: auditLogs.createdAt,
      actorName: users.fullName,
      listingId: listings.id,
      listingTitle: listings.title,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .leftJoin(listings, and(sql`${listings.id}::text = ${listingId}`, isNull(listings.deletedAt)))
    .where(and(eq(auditLogs.outcome, 'success'), inArray(auditLogs.action, Object.keys(ACTIVITY_LABEL))))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);

  return rows.map((row) => ({
    id: String(row.id),
    label: ACTIVITY_LABEL[row.action] ?? row.action,
    actorName: row.actorName,
    listing: row.listingId && row.listingTitle ? { id: row.listingId, title: row.listingTitle } : null,
    createdAt: row.createdAt.toISOString(),
  }));
}
