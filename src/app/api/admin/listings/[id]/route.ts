import { adminListingIdParamSchema, updateAdminListingSchema } from '@/lib/validation/admin-listing';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { deleteListing, getAdminListing, updateListing } from '@/server/services/admin/listing-admin-service';

export const GET = defineRoute(
  { permission: 'listing:read_any', params: adminListingIdParamSchema },
  async ({ params, session, respond }) => respond.ok(await getAdminListing(session, params.id)),
);

export const PATCH = defineRoute(
  {
    permission: 'listing:update_any',
    params: adminListingIdParamSchema,
    schema: updateAdminListingSchema,
    rateLimit: RATE_LIMITS.adminWrite,
  },
  async ({ params, body, session, requestContext, respond }) =>
    respond.ok(await updateListing(session, params.id, body, requestContext)),
);

export const DELETE = defineRoute(
  { permission: 'listing:delete', params: adminListingIdParamSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ params, session, requestContext, respond }) => {
    await deleteListing(session, params.id, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
