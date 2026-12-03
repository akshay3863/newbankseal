import 'server-only';

import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import { enquiries } from '@/db/schema';
import type { AdminMessage } from '@/domain/admin/message';
import type { PaginatedResult } from '@/domain/api';
import type { MessageStatus } from '@/domain/message';
import type { MessageQuery } from '@/lib/validation/content';
import { paginate } from './content-repository';

/** Messages from the contact page: enquiries that are not about a listing. */
const fromContactPage = isNull(enquiries.listingId);

export async function insertMessage(values: typeof enquiries.$inferInsert): Promise<string> {
  const [row] = await db.insert(enquiries).values(values).returning({ id: enquiries.id });
  if (!row) throw new Error('message insert returned no row');
  return row.id;
}

export function findMessages({ page, status }: MessageQuery): Promise<PaginatedResult<AdminMessage>> {
  const where = and(fromContactPage, status ? eq(enquiries.status, status) : undefined);
  const { id, fullName, email, phone, message, status: current, createdAt } = enquiries;
  return paginate(
    page,
    async (limit, offset) => {
      const rows = await db
        .select({ id, fullName, email, phone, message, status: current, createdAt })
        .from(enquiries)
        .where(where)
        .orderBy(desc(createdAt), asc(id))
        .limit(limit)
        .offset(offset);
      return rows.map((row) => ({ ...row, status: row.status as MessageStatus, createdAt: row.createdAt.toISOString() }));
    },
    db.select({ total: sql<number>`count(*)::int` }).from(enquiries).where(where),
  );
}

export async function updateMessageStatus(id: string, status: MessageStatus): Promise<boolean> {
  const rows = await db.update(enquiries).set({ status }).where(and(eq(enquiries.id, id), fromContactPage)).returning({ id: enquiries.id });
  return rows.length > 0;
}
