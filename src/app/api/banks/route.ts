import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { getBanks } from '@/server/services/catalog-service';

/** Banks for the filter options (02). Public reference data; the gated auction-desk contact is never selected. */
export const GET = defineRoute({ rateLimit: RATE_LIMITS.api }, async ({ respond }) => respond.ok(await getBanks()));

export const dynamic = 'force-dynamic';
