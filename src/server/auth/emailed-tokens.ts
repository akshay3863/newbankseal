import 'server-only';

import { and, eq, gt, isNull } from 'drizzle-orm';
import { db } from '@/db/client';
import { verificationTokens } from '@/db/schema';
import type { WriteTx } from '@/db/transaction';
import { randomToken, sha256Hex } from '@/server/security/crypto';

/**
 * Single-use tokens for emailed links: confirming an address, resetting a password.
 *
 * Only the SHA-256 is stored, as for sessions. Each purpose is checked on use, so a
 * confirmation link — longer-lived, and sent to anyone who signs up — can never be
 * presented to the password-reset endpoint.
 */
export type TokenPurpose = 'email_verification' | 'password_reset';

const LIFETIME_MS: Record<TokenPurpose, number> = {
  email_verification: 24 * 60 * 60_000,
  // Short: whoever reads this email controls the account.
  password_reset: 30 * 60_000,
};

/** A new token for the link. Earlier unused links of the same kind stop working. */
export async function issueToken(userId: string, purpose: TokenPurpose): Promise<string> {
  const token = randomToken(32);
  const now = new Date();
  await db
    .update(verificationTokens)
    .set({ consumedAt: now })
    .where(
      and(
        eq(verificationTokens.userId, userId),
        eq(verificationTokens.purpose, purpose),
        isNull(verificationTokens.consumedAt),
      ),
    );
  await db.insert(verificationTokens).values({
    userId,
    purpose,
    tokenHash: await sha256Hex(token),
    expiresAt: new Date(now.getTime() + LIFETIME_MS[purpose]),
  });
  return token;
}

/** Whose token this is, used or not, expired or not. Grants nothing by itself. */
export async function findTokenOwner(token: string, purpose: TokenPurpose): Promise<{ userId: string; usable: boolean } | null> {
  const [row] = await db
    .select({
      userId: verificationTokens.userId,
      consumedAt: verificationTokens.consumedAt,
      expiresAt: verificationTokens.expiresAt,
    })
    .from(verificationTokens)
    .where(and(eq(verificationTokens.tokenHash, await sha256Hex(token)), eq(verificationTokens.purpose, purpose)))
    .limit(1);
  return row ? { userId: row.userId, usable: row.consumedAt === null && row.expiresAt > new Date() } : null;
}

/**
 * Use the token up. One conditional UPDATE, so of two simultaneous requests with the same
 * link exactly one gets the user id. Runs in the caller's transaction: if the change the
 * token authorised fails, the token is still good.
 */
export async function consumeToken(tx: WriteTx, token: string, purpose: TokenPurpose): Promise<string | null> {
  const now = new Date();
  const [row] = await tx
    .update(verificationTokens)
    .set({ consumedAt: now })
    .where(
      and(
        eq(verificationTokens.tokenHash, await sha256Hex(token)),
        eq(verificationTokens.purpose, purpose),
        isNull(verificationTokens.consumedAt),
        gt(verificationTokens.expiresAt, now),
      ),
    )
    .returning({ userId: verificationTokens.userId });
  return row?.userId ?? null;
}
