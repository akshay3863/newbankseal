import { adminListingQuerySchema, createAdminListingSchema } from '@/lib/validation/admin-listing';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { createListingDraft, listAdminListings } from '@/server/services/admin/listing-admin-service';

export const GET = defineRoute(
  { permission: 'listing:read_any', query: adminListingQuerySchema },
  async ({ query, session, respond }) => respond.paginated(await listAdminListings(session, query)),
);

export const POST = defineRoute(
  { permission: 'listing:create', schema: createAdminListingSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ body, session, requestContext, respond }) =>
    respond.ok(await createListingDraft(session, body, requestContext), { status: 201 }),
);

export const dynamic = 'force-dynamic';
