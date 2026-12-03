import 'server-only';

import { and, eq, isNull, sql } from 'drizzle-orm';
import { sessions, users, verificationTokens } from '@/db/schema';
import type { WriteTx } from '@/db/transaction';
import { ALGO_VERSION } from '@/server/security/password';

/**
 * Set a password, and end everything the old one gave access to, in one transaction:
 * every session, any lockout, and any reset link still in an inbox. If the password is
 * being replaced because it leaked, none of those may outlive it — and a half-applied
 * change that left an attacker's session alive would look like success.
 */
export async function replacePassword(tx: WriteTx, userId: string, passwordHash: string): Promise<void> {
  const now = new Date();
  await tx
    .update(users)
    .set({
      passwordHash,
      passwordAlgoVersion: ALGO_VERSION,
      passwordChangedAt: now,
      failedLoginCount: 0,
      lockedUntil: null,
      updatedAt: now,
    })
    .where(eq(users.id, userId));
  await tx
    .update(sessions)
    .set({ revokedAt: now })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  await tx
    .update(verificationTokens)
    .set({ consumedAt: now })
    .where(
      and(
        eq(verificationTokens.userId, userId),
        eq(verificationTokens.purpose, 'password_reset'),
        isNull(verificationTokens.consumedAt),
      ),
    );
}

/** Record that the user reads mail at their address. Keeps the first date. */
export async function markEmailVerified(tx: WriteTx, userId: string): Promise<void> {
  await tx
    .update(users)
    .set({
      emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())`,
      status: sql`case when ${users.status} = 'pending_verification' then 'active'::user_status else ${users.status} end`,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
}
