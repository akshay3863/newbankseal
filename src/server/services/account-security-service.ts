import 'server-only';

import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { db } from '@/db/client';
import { sessions, users } from '@/db/schema';
import type { AccountProfile, AccountSession } from '@/domain/account';
import { notFound, unauthenticated } from '@/lib/errors';
import type { UpdateProfileInput } from '@/lib/validation/auth';
import { revokeAllSessions, type SessionContext } from '@/server/auth/session';
import type { RequestContext } from '@/server/security/request-context';
import { recordAudit } from './audit-service';

/**
 * A signed-in user's own profile and devices (03), for `/account/settings` (05). The
 * owner is always the session's user; no function here takes a user id.
 */

type Session = SessionContext | null;

function signedIn(session: Session): SessionContext {
  if (!session) throw unauthenticated();
  return session;
}

export async function getProfile(session: Session): Promise<AccountProfile> {
  const { user } = signedIn(session);
  const [row] = await db
    .select({ fullName: users.fullName, email: users.email, phone: users.phone, emailVerifiedAt: users.emailVerifiedAt })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  if (!row) throw notFound();
  return { fullName: row.fullName, email: row.email, phone: row.phone, emailVerified: row.emailVerifiedAt !== null };
}

export async function updateProfile(session: Session, input: UpdateProfileInput): Promise<AccountProfile> {
  const { user } = signedIn(session);
  const now = new Date();
  await db
    .update(users)
    .set({
      ...(input.fullName === undefined ? {} : { fullName: input.fullName }),
      // A different number has not been verified, whatever the old one was.
      ...(input.phone === undefined ? {} : { phone: input.phone || null, phoneVerifiedAt: null }),
      updatedAt: now,
    })
    .where(eq(users.id, user.id));
  return getProfile(session);
}

/** Where the user is signed in now, most recently used first. */
export async function listSessions(session: Session): Promise<AccountSession[]> {
  const { user, sessionId } = signedIn(session);
  const now = new Date();
  const rows = await db
    .select({
      id: sessions.id,
      ipAddress: sessions.ipAddress,
      userAgent: sessions.userAgent,
      createdAt: sessions.createdAt,
      lastUsedAt: sessions.lastUsedAt,
    })
    .from(sessions)
    .where(
      and(
        eq(sessions.userId, user.id),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, now),
        gt(sessions.absoluteExpiresAt, now),
      ),
    )
    .orderBy(desc(sessions.lastUsedAt))
    .limit(100);
  return rows.map((row) => ({
    id: row.id,
    current: row.id === sessionId,
    ipAddress: row.ipAddress,
    userAgent: row.userAgent,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt.toISOString(),
  }));
}

/** Sign one device out. Someone else's session and an unknown one are both a 404. */
export async function revokeSession(session: Session, id: string, context: RequestContext): Promise<void> {
  const { user } = signedIn(session);
  const revoked = await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.id, id), eq(sessions.userId, user.id), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  if (revoked.length === 0) throw notFound();
  await auditRevocation(signedIn(session), context, 'one');
}

/** Sign out everywhere except here. */
export async function revokeOtherSessions(session: Session, context: RequestContext): Promise<void> {
  const current = signedIn(session);
  await revokeAllSessions(current.user.id, { exceptSessionId: current.sessionId });
  await auditRevocation(current, context, 'others');
}

function auditRevocation(session: SessionContext, context: RequestContext, scope: 'one' | 'others'): Promise<void> {
  return recordAudit({
    action: 'auth.sessions_revoked',
    actorUserId: session.user.id,
    actorRole: session.user.role,
    entityType: 'user',
    entityId: session.user.id,
    metadata: { scope },
    context,
  });
}
