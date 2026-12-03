import 'server-only';

import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { unauthenticated } from '@/lib/errors';
import { getSessionContext, type SessionContext } from './session';
import { hasPermission, type Permission } from './rbac';

/**
 * Per-request memoised session lookup.
 *
 * `cache()` dedupes the query across every Server Component in a single render, so a
 * layout, a page and three nested components share one database round-trip.
 */
export const getCurrentSession = cache(async (): Promise<SessionContext | null> => getSessionContext());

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
