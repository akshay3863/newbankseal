import { saveListingSchema, savedListingsQuerySchema } from '@/lib/validation/account';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { listSavedListings, saveListing } from '@/server/services/account-service';

/** The caller's saved listings, most recent first (05). Unpublished listings drop out. */
export const GET = defineRoute(
  { permission: 'watchlist:manage', query: savedListingsQuerySchema, rateLimit: RATE_LIMITS.api },
  async ({ query, session, respond }) => respond.paginated(await listSavedListings(session, query)),
);

/**
 * Save a public listing. Idempotent: 201 when newly saved, 200 when it already was.
 * A draft or unknown id is a 404 either way.
 */
export const POST = defineRoute(
  { permission: 'watchlist:manage', schema: saveListingSchema, rateLimit: RATE_LIMITS.accountWrite },
  async ({ body, session, respond }) => {
    const { created } = await saveListing(session, body.listingId);
    return respond.ok({ listingId: body.listingId, saved: true }, { status: created ? 201 : 200 });
  },
);

export const dynamic = 'force-dynamic';
