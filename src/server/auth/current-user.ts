import 'server-only';

import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { unauthenticated } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getSessionContext, type SessionContext } from './session';
import { hasPermission, type Permission } from './rbac';

/**
 * Per-request memoised session lookup.
 *
 * `cache()` dedupes the query across every Server Component in a single render, so a
 * layout, a page and three nested components share one database round-trip.
 */
export const getCurrentSession = cache(async (): Promise<SessionContext | null> => getSessionContext());

/**
 * For what surrounds every page — the header, the Save buttons. If the lookup fails, the
 * page renders as signed out instead of failing with it.
 *
 * Next signals "this page is dynamic", a redirect or a 404 by throwing, and those must
 * pass through: swallowing the first would let a signed-out page be cached for everyone.
 */
export async function getSessionForChrome(): Promise<SessionContext | null> {
  try {
    return await getCurrentSession();
  } catch (error) {
    if (isNextControlFlowSignal(error)) throw error;
    logger.warn('session.lookup_failed', { error });
    return null;
  }
}

function isNextControlFlowSignal(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const digest = (error as { digest?: unknown }).digest;
  if (typeof digest !== 'string') return false;
  return (
    digest.startsWith('DYNAMIC_SERVER_USAGE') ||
    digest.startsWith('NEXT_REDIRECT') ||
    digest === 'NEXT_NOT_FOUND' ||
    digest.startsWith('NEXT_HTTP_ERROR_FALLBACK')
  );
}

/** For route handlers and Server Actions: throw rather than redirect. */
export async function requireSession(): Promise<SessionContext> {
  const session = await getCurrentSession();
  if (!session) throw unauthenticated();
  return session;
}

/** For pages: send the visitor to sign-in, preserving where they were headed. */
export async function requireSessionOrRedirect(returnTo: string): Promise<SessionContext> {
  const session = await getCurrentSession();
  if (!session) {
    redirect(`/sign-in?next=${encodeURIComponent(returnTo)}`);
  }
  return session;
}

/**
 * For pages behind a permission, `/admin/**` above all. Signed out goes to sign-in; signed
 * in without the permission gets the ordinary 404, so the page's existence isn't confirmed.
 *
 * Call it in every page, not only the layout: Next does not re-run a layout when moving
 * between its pages, so a layout check alone can outlive the session it checked.
 */
export async function requirePagePermission(permission: Permission, returnTo: string): Promise<SessionContext> {
  const session = await requireSessionOrRedirect(returnTo);
  if (!hasPermission(session.user.role, permission)) notFound();
  return session;
}

/** Non-throwing check, for conditionally rendering UI affordances. */
export async function can(permission: Permission): Promise<boolean> {
  const session = await getCurrentSession();
  return session ? hasPermission(session.user.role, permission) : false;
}
