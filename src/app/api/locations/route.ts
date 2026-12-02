import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { getLocations } from '@/server/services/catalog-service';

/** States and cities with public inventory, for the location filters (02). */
export const GET = defineRoute({ rateLimit: RATE_LIMITS.api }, async ({ respond }) => respond.ok(await getLocations()));

export const dynamic = 'force-dynamic';
