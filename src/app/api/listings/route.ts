import { exploreQuerySchema } from '@/lib/validation/listing';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { searchPublicListings } from '@/server/services/explore-service';

/**
 * Public listing search (02). Same filters and same repository query as `/explore`;
 * every filter narrows within `publicScope()`. An invalid query is a 400 with field
 * errors rather than a silent fallback — an API caller wants to know its filter was
 * ignored, where a browsing visitor just wants a page.
 */
export const GET = defineRoute(
  { query: exploreQuerySchema, rateLimit: RATE_LIMITS.search },
  async ({ query, respond }) => respond.paginated(await searchPublicListings(query)),
);

export const dynamic = 'force-dynamic';
