import 'server-only';

import { createRemoteJWKSet, errors as joseErrors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { AppError } from '@/lib/errors';
import { firebaseWebConfig } from '@/lib/env';
import { logger } from '@/lib/logger';

/**
 * Verifying Firebase ID tokens, for Google sign-in.
 *
 * The browser talks to Firebase and hands us the ID token it gets back. Nothing the
 * browser says about the user is trusted: the email and the Google account are read
 * only from a token whose signature, issuer, audience and age check out
 * here. That is why no Admin SDK service account is needed — verifying an ID token takes
 * only Google's public keys and our project id, as Firebase documents for third-party
 * JWT libraries.
 */

/** Google's signing keys for Firebase ID tokens. `jose` caches them and follows rotation. */
const FIREBASE_KEYS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
  { cooldownDuration: 30_000, cacheMaxAge: 6 * 60 * 60_000 },
);

/**
 * How recently the user must have proved themselves to Firebase. An ID token lives an
 * hour; asking that the sign-in itself happened in the last few minutes narrows what a
 * token lifted from a browser could be replayed for to almost nothing.
 */
const MAX_AUTH_AGE_SECONDS = 10 * 60;

export interface FirebaseIdentity {
  uid: string;
  provider: 'google.com' | 'phone' | string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  /** E.164, e.g. `+919876543210`, for a phone sign-in. */
  phoneNumber: string | null;
}

interface FirebaseClaims extends JWTPayload {
  auth_time?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  phone_number?: string;
  firebase?: { sign_in_provider?: string };
}

/** Whether this deployment can verify Firebase tokens at all. */
export function isFirebaseConfigured(): boolean {
  return firebaseWebConfig() !== null;
}

/**
 * Verify an ID token and return who it proves. Any failure is the same `UNAUTHENTICATED`
 * to the caller; the reason goes to the log, never to the client.
 */
export async function verifyFirebaseIdToken(
  token: string,
  now = new Date(),
  /** Google's keys. Tests pass a local key set instead. */
  keys: JWTVerifyGetKey = FIREBASE_KEYS,
): Promise<FirebaseIdentity> {
  const config = firebaseWebConfig();
  if (!config) throw new AppError('INTERNAL');

  let claims: FirebaseClaims;
  try {
    const result = await jwtVerify<FirebaseClaims>(token, keys, {
      algorithms: ['RS256'],
      issuer: `https://securetoken.google.com/${config.projectId}`,
      audience: config.projectId,
      currentDate: now,
      clockTolerance: 30,
    });
    claims = result.payload;
  } catch (error) {
    // A bad or expired token is the client's problem; failing to fetch Google's keys is ours.
    const clientFault = error instanceof joseErrors.JOSEError && !(error instanceof joseErrors.JWKSTimeout);
    logger[clientFault ? 'warn' : 'error']('auth.firebase_token_rejected', { error });
    throw new AppError(clientFault ? 'UNAUTHENTICATED' : 'INTERNAL');
  }

  const nowSeconds = Math.floor(now.getTime() / 1000);
  const authTime = claims.auth_time;
  if (!claims.sub || typeof authTime !== 'number' || authTime > nowSeconds + 30 || nowSeconds - authTime > MAX_AUTH_AGE_SECONDS) {
    logger.warn('auth.firebase_token_stale', { hasSubject: Boolean(claims.sub), authTime: authTime ?? null });
    throw new AppError('UNAUTHENTICATED');
  }

  return {
    uid: claims.sub,
    provider: claims.firebase?.sign_in_provider ?? 'unknown',
    email: claims.email ? claims.email.trim().toLowerCase() : null,
    emailVerified: claims.email_verified === true,
    name: claims.name?.trim() || null,
    phoneNumber: claims.phone_number ?? null,
  };
}

/** A token from Google sign-in, with a Google-verified address. */
export async function verifyGoogleIdToken(token: string): Promise<FirebaseIdentity & { email: string }> {
  // The generic "you must be signed in" would make no sense on the sign-in page itself.
  const rejected = () =>
    new AppError('UNAUTHENTICATED', 'We could not confirm your Google sign-in. Please try again.', { expose: true });
  let identity: FirebaseIdentity;
  try {
    identity = await verifyFirebaseIdToken(token);
  } catch (error) {
    if (error instanceof AppError && error.code === 'UNAUTHENTICATED') throw rejected();
    throw error;
  }
  if (identity.provider !== 'google.com' || !identity.email || !identity.emailVerified) {
    logger.warn('auth.firebase_token_wrong_kind', { expected: 'google.com', provider: identity.provider });
    throw rejected();
  }
  return { ...identity, email: identity.email };
}
