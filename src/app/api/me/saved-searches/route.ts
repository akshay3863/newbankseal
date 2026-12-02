import { createSavedSearchSchema } from '@/lib/validation/account';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { createSavedSearch, listSavedSearches } from '@/server/services/account-service';

/** The caller's saved searches (05). Never anyone else's. */
export const GET = defineRoute(
  { permission: 'saved_search:manage', rateLimit: RATE_LIMITS.api },
  async ({ session, respond }) => respond.ok(await listSavedSearches(session)),
);

/** Create a saved search. Alerts stay off unless the body turns them on. */
export const POST = defineRoute(
  { permission: 'saved_search:manage', schema: createSavedSearchSchema, rateLimit: RATE_LIMITS.accountWrite },
  async ({ body, session, respond }) => respond.ok(await createSavedSearch(session, body), { status: 201 }),
);

export const dynamic = 'force-dynamic';
