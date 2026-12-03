import type { NextRequest } from 'next/server';
import { AppError } from '@/lib/errors';
import { getServerEnv } from '@/lib/env';
import { defineRoute } from '@/server/api/route-handler';
import { readUnsubscribeToken } from '@/server/email/unsubscribe';
import { upsertNotificationPreference } from '@/server/repositories/account-repository';
import { RATE_LIMITS } from '@/server/security/rate-limit';

const read = (request: NextRequest) => readUnsubscribeToken(request.nextUrl.searchParams.get('token'));
const options = {
  access: { kind: 'webhook', verify: async ({ request }: { request: NextRequest }) => (await read(request)) !== null },
  rateLimit: RATE_LIMITS.webhook,
} as const;

/**
 * Stops one kind of email. Called by our own page's button and by mail providers' one-click
 * unsubscribe (RFC 8058), which sends no cookie and no Origin: the signed token is the proof.
 */
export const POST = defineRoute(options, async ({ request, respond }) => {
  const target = await read(request);
  if (!target) throw new AppError('BAD_REQUEST');
  await upsertNotificationPreference(target.userId, { [target.kind]: false });
  return respond.noContent();
});

/** A mail client that opens the address instead of posting to it gets the page to press a button on. */
export const GET = defineRoute(options, async ({ request }) => {
  const location = new URL(`/unsubscribe${request.nextUrl.search}`, getServerEnv().APP_URL).toString();
  // Not `Response.redirect`, whose headers are read-only: `defineRoute` adds the rate-limit ones.
  return new Response(null, { status: 303, headers: { location } });
});

export const dynamic = 'force-dynamic';
