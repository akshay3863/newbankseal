import 'server-only';

import { and, eq, isNull } from 'drizzle-orm';
import { db } from '@/db/client';
import { users } from '@/db/schema';
import { withTransaction } from '@/db/transaction';
import { badRequest, unauthenticated, validationFailed } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { PASSWORD_CONTAINS_EMAIL, passwordContainsEmail, type ResetPasswordInput } from '@/lib/validation/auth';
import { passwordResetEmail, verificationEmail } from '@/server/auth/auth-emails';
import { markEmailVerified, replacePassword } from '@/server/auth/credentials';
import { consumeToken, findTokenOwner, issueToken } from '@/server/auth/emailed-tokens';
import type { SessionContext } from '@/server/auth/session';
import { getEmailProvider } from '@/server/email';
import { hashPassword } from '@/server/security/password';
import { checkRateLimit, RATE_LIMITS, resetRateLimit } from '@/server/security/rate-limit';
import type { RequestContext } from '@/server/security/request-context';
import { recordAudit } from './audit-service';

/**
 * The flows that go through an inbox: confirming an address and resetting a password (03).
 *
 * Asking for a reset must not reveal whether an account exists, so the route answers
 * before `requestPasswordReset` runs and every outcome looks the same from outside.
 */

const expiredLink = () => badRequest('This link has expired or was already used. Request a new one.');

async function findAccount(userId: string) {
  const [account] = await db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      role: users.role,
      status: users.status,
      emailVerifiedAt: users.emailVerifiedAt,
    })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);
  return account ?? null;
}

/** An emailed link must not be a way around a suspension. */
const mayRecover = (status: string) => status === 'active' || status === 'pending_verification';

// --- Email confirmation -------------------------------------------------------------------

async function sendVerification(userId: string, context: RequestContext): Promise<void> {
  const account = await findAccount(userId);
  if (!account || account.emailVerifiedAt) return;

  const token = await issueToken(account.id, 'email_verification');
  await getEmailProvider().send(verificationEmail(account, token));
  await recordAudit({
    action: 'auth.verification_sent',
    actorUserId: account.id,
    entityType: 'user',
    entityId: account.id,
    context,
  });
}

/** After sign-up. The account already exists, so a mail failure is logged, not thrown. */
export async function sendWelcomeVerification(userId: string, context: RequestContext): Promise<void> {
  try {
    await sendVerification(userId, context);
  } catch (error) {
    logger.error('auth.verification_send_failed', { userId, error });
  }
}

/** The signed-in user asked again. Here a failure is reported, because they are waiting for it. */
export async function resendVerification(session: SessionContext | null, context: RequestContext): Promise<void> {
  if (!session) throw unauthenticated();
  await sendVerification(session.user.id, context);
}

export async function verifyEmail(token: string, context: RequestContext): Promise<void> {
  const userId = await withTransaction(async (tx) => {
    const owner = await consumeToken(tx, token, 'email_verification');
    if (owner) await markEmailVerified(tx, owner);
    return owner;
  });

  if (!userId) {
    // A second click on a link that already worked is a success to the person clicking.
    const owner = await findTokenOwner(token, 'email_verification');
    if (owner && (await findAccount(owner.userId))?.emailVerifiedAt) return;
    throw expiredLink();
  }

  await recordAudit({ action: 'auth.email_verified', actorUserId: userId, entityType: 'user', entityId: userId, context });
}

// --- Password reset -----------------------------------------------------------------------

/**
 * Email a reset link, if there is an account to reset. Never throws and returns nothing:
 * it runs after the response, and no caller may learn what it found.
 */
export async function requestPasswordReset(email: string, context: RequestContext): Promise<void> {
  try {
    // Per address as well as per IP, so nobody's inbox can be flooded from many machines.
    if (!(await checkRateLimit(RATE_LIMITS.passwordReset, `email|${email}`)).allowed) return;

    const [match] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.emailNormalized, email), isNull(users.deletedAt)))
      .limit(1);
    const account = match ? await findAccount(match.id) : null;

    if (!account || !mayRecover(account.status)) {
      await recordAudit({
        action: 'auth.password_reset_requested',
        outcome: 'failure',
        actorUserId: account?.id,
        metadata: { reason: account ? `status_${account.status}` : 'unknown_email' },
        context,
      });
      return;
    }

    const token = await issueToken(account.id, 'password_reset');
    await getEmailProvider().send(passwordResetEmail(account, token));
    await recordAudit({
      action: 'auth.password_reset_requested',
      actorUserId: account.id,
      entityType: 'user',
      entityId: account.id,
      context,
    });
  } catch (error) {
    logger.error('auth.password_reset_request_failed', { error });
  }
}

/**
 * Set a new password from an emailed link. Does not sign anyone in: the next step is the
 * ordinary sign-in, with its own checks.
 */
export async function resetPassword(input: ResetPasswordInput, context: RequestContext): Promise<void> {
  // Checked before hashing, so a made-up token costs a lookup rather than an Argon2 run.
  const owner = await findTokenOwner(input.token, 'password_reset');
  const account = owner?.usable ? await findAccount(owner.userId) : null;
  if (!account || !mayRecover(account.status)) throw expiredLink();
  if (passwordContainsEmail(input.password, account.email)) {
    throw validationFailed({ password: [PASSWORD_CONTAINS_EMAIL] });
  }

  const passwordHash = await hashPassword(input.password);
  const done = await withTransaction(async (tx) => {
    if ((await consumeToken(tx, input.token, 'password_reset')) !== account.id) return false;
    await replacePassword(tx, account.id, passwordHash);
    // Following the link proves the address as surely as the confirmation link does.
    await markEmailVerified(tx, account.id);
    return true;
  });
  if (!done) throw expiredLink();

  // Someone who forgot their password has usually just used up their sign-in attempts.
  await resetRateLimit(RATE_LIMITS.login, `${context.ipAddress}|${account.email.toLowerCase()}`);
  await recordAudit({
    action: 'auth.password_reset',
    actorUserId: account.id,
    actorRole: account.role,
    entityType: 'user',
    entityId: account.id,
    context,
  });
}
