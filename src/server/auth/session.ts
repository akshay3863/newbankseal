import 'server-only';

import { and, eq, gt, isNull, lt, ne, or } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { db } from '@/db/client';
import { sessions, users, type User } from '@/db/schema';
import { isProduction } from '@/lib/env';
import { randomToken, sha256Hex } from '@/server/security/crypto';

/**
 * Opaque, server-side sessions.
 *
 * Design decisions and why:
 *  - The cookie holds a 256-bit random token; the database stores only its SHA-256.
 *    A dump of `sessions` therefore yields nothing an attacker can present.
 *  - Two expiries: a rolling idle timeout (refreshed on use) and a hard absolute cap,
 *    so a continuously active session still cannot live forever.
 *  - Two kinds of session, chosen by "Remember me" at sign-in (`SESSION_LIFETIMES`).
 *  - `__Host-` prefix in production pins the cookie to the exact origin with Path=/
 *    and Secure, which blocks subdomain cookie-injection attacks.
 *  - The token is rotated on privilege changes via `rotateSession` to prevent fixation.
 */

export const SESSION_COOKIE = isProduction ? '__Host-bs.session' : 'bs.session';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * - `persistent` ("Remember me" ticked): the cookie outlives the browser, and the
 *   session survives a week of inactivity inside a 30-day cap.
 * - `browser` (unticked): the cookie carries no expiry, so the browser drops it on
 *   close. Browsers that restore the previous session can bring such cookies back, so
 *   the server also caps the session at 12 hours from sign-in whatever the cookie does.
 */
const SESSION_LIFETIMES = {
  persistent: { idleMs: 7 * DAY_MS, absoluteMs: 30 * DAY_MS },
  browser: { idleMs: 12 * HOUR_MS, absoluteMs: 12 * HOUR_MS },
} as const;

/**
 * A session's kind is not stored. It is read back from its own span, created to
 * absolute expiry. The two caps are 12 hours and 30 days. Any span over a day was
 * therefore persistent, with far more margin than clock skew between this host and
 * the database could use up.
 *
 * This is a stopgap. Workstream 02 adds `sessions.persistent` (NOT NULL DEFAULT true,
 * since every earlier row was a 30-day session). Once that lands, write the flag in
 * `createSession` and read it here instead. The inference breaks silently if either
 * cap is moved across this boundary.
 */
const KIND_BOUNDARY_MS = DAY_MS;

/** Only write back `lastUsedAt`/`expiresAt` when the session is this stale — avoids a write per request. */
const REFRESH_THRESHOLD_MS = HOUR_MS;

export interface SessionContext {
  sessionId: string;
  /** Whether this session was created with "Remember me". A replacement session keeps it. */
  persistent: boolean;
  user: Pick<User, 'id' | 'email' | 'fullName' | 'role' | 'status' | 'emailVerifiedAt'>;
}

/**
 * @param expires Omitted for a browser session, which makes the cookie last only as
 *   long as the browser does.
 */
function cookieOptions(expires?: Date) {
  return {
    httpOnly: true,
    secure: isProduction,
    // Lax keeps the cookie on top-level navigations (so email links work) while
    // withholding it from cross-site POSTs. CSRF tokens cover the remaining gap.
    sameSite: 'lax' as const,
    path: '/',
    ...(expires ? { expires } : {}),
  };
}

/** Create a session and set the cookie. Returns the session id for audit logging. */
export async function createSession(
  userId: string,
  context: { ipAddress: string; userAgent: string },
  { persistent }: { persistent: boolean },
) {
  const token = randomToken(32);
  const tokenHash = await sha256Hex(token);
  const lifetime = persistent ? SESSION_LIFETIMES.persistent : SESSION_LIFETIMES.browser;
  const now = Date.now();
  const expiresAt = new Date(now + lifetime.idleMs);
  const absoluteExpiresAt = new Date(now + lifetime.absoluteMs);

  const [created] = await db
    .insert(sessions)
    .values({
      userId,
      tokenHash,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent.slice(0, 512),
      expiresAt,
      absoluteExpiresAt,
      // Stamped from the same clock as the expiries so the span that encodes the
      // session's kind is exact, not offset by the database's clock.
      createdAt: new Date(now),
    })
    .returning({ id: sessions.id });

  // A persistent cookie is given the absolute expiry, not the idle one. Sessions are read
  // in Server Components, which cannot set cookies, so the rolling refresh can extend
  // `expiresAt` in the database but cannot re-issue the cookie. Expiring the cookie at
  // the idle deadline would sign an active user out after a week. The database still
  // enforces the idle window: a stale session's cookie keeps a token that no longer
  // resolves.
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, cookieOptions(persistent ? absoluteExpiresAt : undefined));

  return { sessionId: created?.id ?? null, expiresAt };
}

/**
 * Resolve the current session.
 *
 * Returns null for every failure mode — missing cookie, unknown token, revoked,
 * expired, or a user who is no longer active. Callers must not distinguish these.
 */
export async function getSessionContext(): Promise<SessionContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const now = new Date();

  const rows = await db
    .select({
      sessionId: sessions.id,
      lastUsedAt: sessions.lastUsedAt,
      absoluteExpiresAt: sessions.absoluteExpiresAt,
      createdAt: sessions.createdAt,
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
      role: users.role,
      status: users.status,
      emailVerifiedAt: users.emailVerifiedAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, now),
        gt(sessions.absoluteExpiresAt, now),
        isNull(users.deletedAt),
        eq(users.status, 'active'),
      ),
    )
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  const persistent = row.absoluteExpiresAt.getTime() - row.createdAt.getTime() > KIND_BOUNDARY_MS;
  const { idleMs } = persistent ? SESSION_LIFETIMES.persistent : SESSION_LIFETIMES.browser;

  // Rolling refresh, rate-limited so a busy user doesn't cause a write per request.
  if (now.getTime() - row.lastUsedAt.getTime() > REFRESH_THRESHOLD_MS) {
    const nextExpiry = new Date(Math.min(now.getTime() + idleMs, row.absoluteExpiresAt.getTime()));
    await db
      .update(sessions)
      .set({ lastUsedAt: now, expiresAt: nextExpiry })
      .where(eq(sessions.id, row.sessionId));
  }

  return {
    sessionId: row.sessionId,
    persistent,
    user: {
      id: row.userId,
      email: row.email,
      fullName: row.fullName,
      role: row.role,
      status: row.status,
      emailVerifiedAt: row.emailVerifiedAt,
    },
  };
}

/** Revoke the caller's session and clear the cookie. */
export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;

  if (token) {
    const tokenHash = await sha256Hex(token);
    await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.tokenHash, tokenHash));
  }

  cookieStore.delete(SESSION_COOKIE);
}

/**
 * Revoke every session for a user. Called on password change, role change and
 * administrative suspension so a compromised credential cannot outlive the response.
 */
export async function revokeAllSessions(userId: string, options?: { exceptSessionId?: string }): Promise<void> {
  const conditions = [eq(sessions.userId, userId), isNull(sessions.revokedAt)];
  if (options?.exceptSessionId) {
    conditions.push(ne(sessions.id, options.exceptSessionId));
  }

  await db.update(sessions).set({ revokedAt: new Date() }).where(and(...conditions));
}

/** Housekeeping: drop rows that can no longer authenticate anyone. */
export async function purgeExpiredSessions(): Promise<void> {
  const now = new Date();
  await db.delete(sessions).where(or(lt(sessions.expiresAt, now), lt(sessions.absoluteExpiresAt, now)));
}
