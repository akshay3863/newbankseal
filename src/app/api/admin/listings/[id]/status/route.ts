import { adminListingIdParamSchema, listingStatusActionSchema } from '@/lib/validation/admin-listing';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { changeListingStatus } from '@/server/services/admin/listing-admin-service';

export const POST = defineRoute(
  {
    permission: 'listing:publish',
    params: adminListingIdParamSchema,
    schema: listingStatusActionSchema,
    rateLimit: RATE_LIMITS.adminWrite,
  },
  async ({ params, body, session, requestContext, respond }) =>
    respond.ok(await changeListingStatus(session, params.id, body.action, requestContext)),
);

export const dynamic = 'force-dynamic';
