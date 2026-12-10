import 'server-only';

import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  broadcasts,
  notificationDeliveries,
  notificationPreferences,
  pushSubscriptions,
  users,
  type BroadcastRow,
} from '@/db/schema';
import type { AdminBroadcast, BroadcastAudience, BroadcastTotals } from '@/domain/admin/notification';
import type { PushSubscriptionInput } from '@/lib/validation/account';

// --- Who can be reached ---------------------------------------------------------------

/** An account that is open. Push needs no more: the browser's own prompt was the consent. */
const open = and(eq(users.status, 'active'), isNull(users.deletedAt));

/**
 * Who a broadcast may email. A confirmed address always — anyone can sign up with someone
 * else's — and for an announcement, the "News and offers" switch too (privacy policy:
 * marketing only with consent). A service notice goes to every reachable account.
 */
function emailable(kind: BroadcastRow['kind']): SQL {
  const verified = and(open, isNotNull(users.emailVerifiedAt)) as SQL;
  if (kind === 'service') return verified;
  return and(
    verified,
    sql`exists (select 1 from ${notificationPreferences} p where p.user_id = ${users.id} and p.announcements)`,
  ) as SQL;
}

const hasDevice = sql`exists (select 1 from ${pushSubscriptions} s where s.user_id = ${users.id})`;

export async function countAudience(): Promise<BroadcastAudience> {
  const count = async (where: SQL | undefined) => {
    const [row] = await db.select({ total: sql<number>`count(*)::int` }).from(users).where(where);
    return row?.total ?? 0;
  };
  const [announcementEmails, serviceEmails, pushPeople] = await Promise.all([
    count(emailable('announcement')),
    count(emailable('service')),
    count(and(open, hasDevice)),
  ]);
  return { announcementEmails, serviceEmails, pushPeople };
}

// --- Broadcasts -----------------------------------------------------------------------

export async function insertBroadcast(values: typeof broadcasts.$inferInsert): Promise<string> {
  const [row] = await db.insert(broadcasts).values(values).returning({ id: broadcasts.id });
  if (!row) throw new Error('broadcast insert returned no row');
  return row.id;
}

/** Oldest first, so one broadcast finishes before the next begins. */
export function findSendingBroadcasts(limit: number): Promise<BroadcastRow[]> {
  return db
    .select()
    .from(broadcasts)
    .where(eq(broadcasts.status, 'sending'))
    .orderBy(asc(broadcasts.createdAt), asc(broadcasts.id))
    .limit(limit);
}

export interface BroadcastRecipient {
  userId: string;
  email: string;
  fullName: string;
  /** False for someone reached only by push: no consent, or no confirmed address. */
  wantsEmail: boolean;
}

/** The next people after `afterUserId`, in id order, who get this broadcast by any channel. */
export async function findBroadcastRecipients(
  broadcast: BroadcastRow,
  afterUserId: string | null,
  limit: number,
): Promise<BroadcastRecipient[]> {
  const byEmail = broadcast.sendEmail ? emailable(broadcast.kind) : sql`false`;
  const byPush = broadcast.sendPush ? (and(open, hasDevice) as SQL) : sql`false`;
  return db
    .select({
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
      wantsEmail: sql<boolean>`coalesce(${byEmail}, false)`,
    })
    .from(users)
    .where(and(afterUserId ? gt(users.id, afterUserId) : undefined, sql`(${byEmail} or ${byPush})`))
    .orderBy(asc(users.id))
    .limit(limit);
}

/** Moves forward only, so a slower run that overlaps a faster one cannot send it back. */
export async function advanceBroadcast(id: string, userId: string): Promise<void> {
  await db
    .update(broadcasts)
    .set({
      cursorUserId: sql`case when ${broadcasts.cursorUserId} is null or ${broadcasts.cursorUserId} < ${userId}::uuid then ${userId}::uuid else ${broadcasts.cursorUserId} end`,
    })
    .where(eq(broadcasts.id, id));
}

export async function finishBroadcast(id: string, at: Date): Promise<void> {
  await db
    .update(broadcasts)
    .set({ status: 'sent', completedAt: at })
    .where(and(eq(broadcasts.id, id), eq(broadcasts.status, 'sending')));
}

/** The latest broadcasts with how far each has got, by channel. */
export async function listBroadcasts(limit: number): Promise<AdminBroadcast[]> {
  const rows = await db
    .select({
      broadcast: broadcasts,
      createdByName: users.fullName,
    })
    .from(broadcasts)
    .leftJoin(users, eq(users.id, broadcasts.createdBy))
    .orderBy(desc(broadcasts.createdAt), desc(broadcasts.id))
    .limit(limit);
  if (rows.length === 0) return [];

  const counts = await db
    .select({
      broadcastId: notificationDeliveries.broadcastId,
      eventType: notificationDeliveries.eventType,
      status: notificationDeliveries.status,
      total: sql<number>`count(*)::int`,
    })
    .from(notificationDeliveries)
    .where(
      inArray(
        notificationDeliveries.broadcastId,
        rows.map((row) => row.broadcast.id),
      ),
    )
    .groupBy(notificationDeliveries.broadcastId, notificationDeliveries.eventType, notificationDeliveries.status);

  const totalsFor = (id: string, eventType: string): BroadcastTotals => {
    const totals: BroadcastTotals = { sent: 0, failed: 0, suppressed: 0, pending: 0 };
    for (const row of counts) {
      if (row.broadcastId === id && row.eventType === eventType) totals[row.status] += row.total;
    }
    return totals;
  };

  return rows.map(({ broadcast, createdByName }) => ({
    id: broadcast.id,
    kind: broadcast.kind,
    title: broadcast.title,
    sendEmail: broadcast.sendEmail,
    sendPush: broadcast.sendPush,
    status: broadcast.status,
    createdByName,
    createdAt: broadcast.createdAt.toISOString(),
    completedAt: broadcast.completedAt?.toISOString() ?? null,
    email: totalsFor(broadcast.id, 'broadcast_email'),
    push: totalsFor(broadcast.id, 'broadcast_push'),
  }));
}

// --- Browsers that accept notifications -------------------------------------------------

/**
 * One row per browser. A browser that was subscribed under another account moves to this
 * one: whoever is signed in on it now is who its notifications are for.
 */
export async function upsertPushSubscription(userId: string, input: PushSubscriptionInput): Promise<void> {
  await db
    .insert(pushSubscriptions)
    .values({ userId, endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { userId, p256dh: input.keys.p256dh, auth: input.keys.auth },
    });
}

/** Only the caller's own: an endpoint is not a secret, and must not unsubscribe someone else. */
export async function deletePushSubscription(userId: string, endpoint: string): Promise<void> {
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
}

/** The push service said this browser is gone. */
export async function deletePushSubscriptionById(id: string): Promise<void> {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id));
}

export async function countPushSubscriptions(userId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  return row?.total ?? 0;
}

export interface StoredPushTarget {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export async function findPushTargets(userIds: readonly string[]): Promise<StoredPushTarget[]> {
  if (userIds.length === 0) return [];
  return db
    .select({
      id: pushSubscriptions.id,
      userId: pushSubscriptions.userId,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
    })
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.userId, [...userIds]));
}
