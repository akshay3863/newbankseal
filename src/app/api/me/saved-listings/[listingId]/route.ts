import { listingIdParamSchema } from '@/lib/validation/account';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { unsaveListing } from '@/server/services/account-service';

/** Remove a saved listing. Idempotent: 204 whether or not it was saved. */
export const DELETE = defineRoute(
  { permission: 'watchlist:manage', params: listingIdParamSchema, rateLimit: RATE_LIMITS.accountWrite },
  async ({ params, session, respond }) => {
    await unsaveListing(session, params.listingId);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
