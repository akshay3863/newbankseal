import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { listSessions, revokeOtherSessions } from '@/server/services/account-security-service';

/** The devices the caller is signed in on. */
export const GET = defineRoute({}, async ({ session, respond }) => respond.ok(await listSessions(session)));

/** Sign out everywhere except here. */
export const DELETE = defineRoute(
  { rateLimit: RATE_LIMITS.accountWrite },
  async ({ session, requestContext, respond }) => {
    await revokeOtherSessions(session, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
