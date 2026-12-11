import 'server-only';

import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import { users } from '@/db/schema';
import { withTransaction } from '@/db/transaction';
import { uniqueViolationOn } from '@/lib/database-error';
import { AppError, conflict, invalidCredentials, unauthenticated, validationFailed } from '@/lib/errors';
import { logger } from '@/lib/logger';
import {
  PASSWORD_CONTAINS_EMAIL,
  passwordContainsEmail,
  type ChangePasswordInput,
  type GoogleSignInInput,
  type GoogleSignUpInput,
  type SignInInput,
  type SignUpInput,
} from '@/lib/validation/auth';
import { replacePassword } from '@/server/auth/credentials';
import { verifyGoogleIdToken } from '@/server/auth/firebase-token';
import { hasPermission, type Role } from '@/server/auth/rbac';
import { randomToken } from '@/server/security/crypto';
import { createSession, type SessionContext } from '@/server/auth/session';
import { ALGO_VERSION, burnEquivalentWork, hashPassword, needsRehash, verifyPassword } from '@/server/security/password';
import { checkRateLimit, RATE_LIMITS, resetRateLimit } from '@/server/security/rate-limit';
import type { RequestContext } from '@/server/security/request-context';
import { recordAudit } from './audit-service';

/**
 * Authentication use-cases.
 *
 * Two rules govern everything in this file:
 *
 *  1. **No user enumeration.** Registering with a taken address, signing in with an
 *     unknown address and signing in with a wrong password must be indistinguishable
 *     to the caller — in status code, message body and (approximately) response time.
 *  2. **Layered brute-force defence.** A per-IP rate limit throttles the attacker's
 *     machine; a per-account failure counter with lockout protects a targeted user
 *     even from a distributed attempt that defeats the IP limit.
 */

const ACCOUNT_LOCK_THRESHOLD = 10;
const ACCOUNT_LOCK_DURATION_MS = 30 * 60_000;

export interface AuthResult {
  userId: string;
  fullName: string;
  role: Role;
}

export async function registerUser(input: SignUpInput, context: RequestContext): Promise<AuthResult> {
  const ipLimit = await checkRateLimit(RATE_LIMITS.register, context.ipAddress);
  if (!ipLimit.allowed) {
    await recordAudit({ action: 'security.rate_limited', outcome: 'failure', metadata: { scope: 'register' }, context });
    throw new AppError('RATE_LIMITED');
  }

  const passwordHash = await hashPassword(input.password);

  try {
    const [created] = await db
      .insert(users)
      .values({
        email: input.email,
        emailNormalized: input.email,
        fullName: input.fullName,
        phone: input.phone,
        city: input.city,
        state: input.state,
        passwordHash,
        passwordAlgoVersion: ALGO_VERSION,
        // New accounts always start as buyers. Role elevation is a separate,
        // audited administrative action — never something a signup body can request.
        role: 'buyer',
        // Usable immediately. The address is confirmed separately (`emailVerifiedAt`);
        // requiring it to sign in would lock everyone out until SES exists (06).
        status: 'active',
        acceptedTermsAt: new Date(),
        marketingOptIn: input.marketingOptIn ?? false,
      })
      .returning({ id: users.id, fullName: users.fullName, role: users.role });

    if (!created) throw new AppError('INTERNAL');

    // Sign-up has no "Remember me" box. Someone who has just made an account expects to
    // stay signed in, which is what sign-up has always done.
    await createSession(created.id, context, { persistent: true });
    await recordAudit({
      action: 'auth.register',
      actorUserId: created.id,
      actorRole: created.role,
      entityType: 'user',
      entityId: created.id,
      context,
    });

    return { userId: created.id, fullName: created.fullName, role: created.role };
  } catch (error) {
    if (uniqueViolationOn(error)) {
      // The address is already registered. Surfacing that would let anyone probe the
      // user base, so the caller gets the same generic conflict either way and the
      // real reason goes only to the audit trail.
      await recordAudit({
        action: 'auth.register',
        outcome: 'failure',
        metadata: { reason: 'email_taken' },
        context,
      });
      throw conflict('We could not create that account. If you already have one, try signing in.');
    }

    logger.error('auth.register_failed', { error });
    throw new AppError('INTERNAL');
  }
}

export type GoogleSignInResult =
  | ({ kind: 'signed_in' } & AuthResult)
  /** No account has this Google address: the browser goes on to finish sign-up. */
  | { kind: 'needs_registration' };

/**
 * "Continue with Google".
 *
 * Signs in the account whose email the Google token proves. When there is none, nothing
 * is created here: a new account still has to give a mobile number, a city and a state,
 * so the browser is sent on to finish sign-up (`registerGoogleUser`).
 */
export async function authenticateGoogleUser(input: GoogleSignInInput, context: RequestContext): Promise<GoogleSignInResult> {
  // Throttled per source by the route (`RATE_LIMITS.loginSource`). There is no password to
  // guess here, so the per-account limit that guards passwords has nothing to protect.
  const identity = await verifyGoogleIdToken(input.idToken);

  const [account] = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      role: users.role,
      status: users.status,
      emailVerifiedAt: users.emailVerifiedAt,
    })
    .from(users)
    .where(and(eq(users.emailNormalized, identity.email), isNull(users.deletedAt)))
    .limit(1);

  if (!account) return { kind: 'needs_registration' };

  if (account.status !== 'active') {
    await recordAudit({
      action: 'auth.login_blocked',
      outcome: 'failure',
      actorUserId: account.id,
      metadata: { reason: `status_${account.status}`, method: 'google' },
      context,
    });
    throw new AppError('UNAUTHENTICATED', 'We could not sign you in with Google.', { expose: true });
  }

  // Staff keep to their password. A Google account is one more thing that, if taken over,
  // would hand someone the admin area, and nobody runs the site from a convenience button.
  if (hasPermission(account.role, 'admin:access')) {
    await recordAudit({
      action: 'auth.login_blocked',
      outcome: 'failure',
      actorUserId: account.id,
      metadata: { reason: 'staff_google', method: 'google' },
      context,
    });
    throw new AppError('FORBIDDEN', 'Sign in to this account with its email and password.', { expose: true });
  }

  const now = new Date();
  await withTransaction(async (tx) => {
    // Someone may have registered this address with a password before its owner ever
    // used it — nobody had confirmed it. Google now proves who owns it, so a password
    // they never chose, and any session it opened, must not survive the owner arriving.
    if (!account.emailVerifiedAt) await replacePassword(tx, account.id, await hashPassword(randomToken(32)));
    await tx
      .update(users)
      .set({ emailVerifiedAt: account.emailVerifiedAt ?? now, failedLoginCount: 0, lockedUntil: null, lastLoginAt: now, updatedAt: now })
      .where(eq(users.id, account.id));
  });

  // Google sign-in has no "Remember me" box; like sign-up, it keeps the user signed in.
  await createSession(account.id, context, { persistent: true });
  await recordAudit({
    action: 'auth.login',
    actorUserId: account.id,
    actorRole: account.role,
    entityType: 'user',
    entityId: account.id,
    metadata: { method: 'google', confirmedEmail: !account.emailVerifiedAt },
    context,
  });

  return { kind: 'signed_in', userId: account.id, fullName: account.fullName, role: account.role };
}

/**
 * Finish sign-up for someone who arrived through "Continue with Google". The address is
 * the one Google verified, so it is confirmed at once; the password is random and never
 * shown, so the account signs in with Google, or the user sets one with "Forgot password".
 */
export async function registerGoogleUser(input: GoogleSignUpInput, context: RequestContext): Promise<AuthResult> {
  const ipLimit = await checkRateLimit(RATE_LIMITS.register, context.ipAddress);
  if (!ipLimit.allowed) {
    await recordAudit({ action: 'security.rate_limited', outcome: 'failure', metadata: { scope: 'register' }, context });
    throw new AppError('RATE_LIMITED');
  }

  const identity = await verifyGoogleIdToken(input.googleToken);
  const passwordHash = await hashPassword(randomToken(32));

  try {
    const [created] = await db
      .insert(users)
      .values({
        email: identity.email,
        emailNormalized: identity.email,
        emailVerifiedAt: new Date(),
        fullName: input.fullName,
        phone: input.phone,
        city: input.city,
        state: input.state,
        passwordHash,
        passwordAlgoVersion: ALGO_VERSION,
        role: 'buyer',
        status: 'active',
        acceptedTermsAt: new Date(),
        marketingOptIn: input.marketingOptIn ?? false,
      })
      .returning({ id: users.id, fullName: users.fullName, role: users.role });
    if (!created) throw new AppError('INTERNAL');

    await createSession(created.id, context, { persistent: true });
    await recordAudit({
      action: 'auth.register',
      actorUserId: created.id,
      actorRole: created.role,
      entityType: 'user',
      entityId: created.id,
      metadata: { method: 'google' },
      context,
    });
    return { userId: created.id, fullName: created.fullName, role: created.role };
  } catch (error) {
    if (error instanceof AppError) throw error;
    // The Google address proves its owner is the one asking, so saying so is safe: they
    // already have an account and should sign in with Google instead.
    if (uniqueViolationOn(error)) throw conflict('You already have an account with this Google address. Sign in with Google.');
    logger.error('auth.register_failed', { error, method: 'google' });
    throw new AppError('INTERNAL');
  }
}

export async function authenticateUser(input: SignInInput, context: RequestContext): Promise<AuthResult> {
  // Layer 1: throttle the source. Keyed on IP + email so one noisy office NAT cannot
  // lock every colleague out, while a single attacker still gets throttled.
  const limitKey = `${context.ipAddress}|${input.email}`;
  const attemptLimit = await checkRateLimit(RATE_LIMITS.login, limitKey);
  if (!attemptLimit.allowed) {
    await recordAudit({ action: 'security.rate_limited', outcome: 'failure', metadata: { scope: 'login' }, context });
    throw new AppError('RATE_LIMITED');
  }

  const [account] = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      role: users.role,
      status: users.status,
      passwordHash: users.passwordHash,
      passwordAlgoVersion: users.passwordAlgoVersion,
      lockedUntil: users.lockedUntil,
    })
    .from(users)
    .where(and(eq(users.emailNormalized, input.email), isNull(users.deletedAt)))
    .limit(1);

  if (!account) {
    // Spend comparable CPU so response time doesn't reveal that the address is unknown.
    await burnEquivalentWork(input.password);
    await recordAudit({
      action: 'auth.login',
      outcome: 'failure',
      metadata: { reason: 'unknown_email' },
      context,
    });
    throw invalidCredentials();
  }

  // Layer 2: per-account lockout, effective even against a distributed attack.
  if (account.lockedUntil && account.lockedUntil > new Date()) {
    await recordAudit({
      action: 'auth.login_blocked',
      outcome: 'failure',
      actorUserId: account.id,
      metadata: { reason: 'account_locked' },
      context,
    });
    throw invalidCredentials();
  }

  const passwordValid = await verifyPassword(account.passwordHash, input.password);

  if (!passwordValid) {
    await registerFailedAttempt(account.id, context);
    throw invalidCredentials();
  }

  // A correct password on a suspended or deactivated account still gets nothing, and
  // the response is identical to a wrong password so status can't be probed.
  if (account.status !== 'active') {
    await recordAudit({
      action: 'auth.login_blocked',
      outcome: 'failure',
      actorUserId: account.id,
      metadata: { reason: `status_${account.status}` },
      context,
    });
    throw invalidCredentials();
  }

  // Success: clear both throttles and upgrade the hash if the parameters have moved on.
  const updates: Record<string, unknown> = {
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: new Date(),
    updatedAt: new Date(),
  };

  if (needsRehash(account.passwordAlgoVersion)) {
    updates.passwordHash = await hashPassword(input.password);
    updates.passwordAlgoVersion = ALGO_VERSION;
  }

  await db.update(users).set(updates).where(eq(users.id, account.id));
  await resetRateLimit(RATE_LIMITS.login, limitKey);

  // A fresh session is minted per sign-in, so a token an attacker planted in the
  // victim's browser beforehand is never the one that ends up authenticated.
  await createSession(account.id, context, { persistent: input.rememberMe });

  await recordAudit({
    action: 'auth.login',
    actorUserId: account.id,
    actorRole: account.role,
    entityType: 'user',
    entityId: account.id,
    // A 30-day session is worth seeing when reconstructing what a stolen device could do.
    metadata: { persistent: input.rememberMe },
    context,
  });

  return { userId: account.id, fullName: account.fullName, role: account.role };
}

/**
 * Change a password and cut every other session loose (`replacePassword`).
 *
 * The caller is signed in, so a wrong current password can be named as such. It is
 * rate-limited per account: a stolen session must not become a way to guess the password.
 * The replacement session keeps the caller's "Remember me" choice.
 */
export async function changePassword(
  session: SessionContext | null,
  input: ChangePasswordInput,
  context: RequestContext,
): Promise<void> {
  if (!session) throw unauthenticated();
  const { id: userId, email, role } = session.user;

  const limitKey = `change-password|${userId}`;
  if (!(await checkRateLimit(RATE_LIMITS.login, limitKey)).allowed) throw new AppError('RATE_LIMITED');

  const [account] = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);

  if (!account || !(await verifyPassword(account.passwordHash, input.currentPassword))) {
    await recordAudit({ action: 'auth.password_changed', outcome: 'failure', actorUserId: userId, context });
    throw validationFailed({ currentPassword: ['That is not your current password'] });
  }
  if (passwordContainsEmail(input.newPassword, email)) {
    throw validationFailed({ newPassword: [PASSWORD_CONTAINS_EMAIL] });
  }

  const passwordHash = await hashPassword(input.newPassword);
  await withTransaction((tx) => replacePassword(tx, userId, passwordHash));
  await resetRateLimit(RATE_LIMITS.login, limitKey);
  await createSession(userId, context, { persistent: session.persistent });

  await recordAudit({
    action: 'auth.password_changed',
    actorUserId: userId,
    actorRole: role,
    entityType: 'user',
    entityId: userId,
    context,
  });
}

async function registerFailedAttempt(userId: string, context: RequestContext): Promise<void> {
  const lockUntil = new Date(Date.now() + ACCOUNT_LOCK_DURATION_MS).toISOString();
  const [updated] = await db
    .update(users)
    .set({
      // Counted and locked in one statement. Deciding from a count read earlier let a
      // burst of parallel guesses slip past the threshold, or clear a lock just set.
      failedLoginCount: sql`${users.failedLoginCount} + 1`,
      lockedUntil: sql`case when ${users.failedLoginCount} + 1 >= ${ACCOUNT_LOCK_THRESHOLD}::int
        then ${lockUntil}::timestamptz else ${users.lockedUntil} end`,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning({ failedLoginCount: users.failedLoginCount });
  const nextCount = updated?.failedLoginCount ?? 0;
  const shouldLock = nextCount >= ACCOUNT_LOCK_THRESHOLD;

  await recordAudit({
    action: shouldLock ? 'auth.account_locked' : 'auth.login',
    outcome: 'failure',
    actorUserId: userId,
    metadata: { reason: 'bad_password', attempt: nextCount },
    context,
  });
}
