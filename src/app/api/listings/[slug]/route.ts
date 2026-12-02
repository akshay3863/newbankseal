import { z } from 'zod';
import { notFound } from '@/lib/errors';
import { listingSlugSchema } from '@/lib/validation/listing';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { getPublicListing } from '@/server/services/listing-detail-service';

/**
 * One public listing (02). 404 unless it is PUBLISHED — a draft, closed or cancelled
 * listing is indistinguishable from one that never existed. Protected fields follow the
 * caller's own entitlement, exactly as on the detail page.
 */
export const GET = defineRoute(
  { params: z.object({ slug: listingSlugSchema }), rateLimit: RATE_LIMITS.api },
  async ({ params, session, respond }) => {
    const listing = await getPublicListing(params.slug, session);
    if (!listing) throw notFound();
    return respond.ok(listing);
  },
);

export const dynamic = 'force-dynamic';
