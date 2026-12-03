import { adminListingIdParamSchema, createAuctionEventSchema } from '@/lib/validation/admin-listing';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { addAuctionEvent } from '@/server/services/admin/listing-admin-service';

export const POST = defineRoute(
  {
    permission: 'auction:manage',
    params: adminListingIdParamSchema,
    schema: createAuctionEventSchema,
    rateLimit: RATE_LIMITS.adminWrite,
  },
  async ({ params, body, session, requestContext, respond }) =>
    respond.ok(await addAuctionEvent(session, params.id, body, requestContext), { status: 201 }),
);

export const dynamic = 'force-dynamic';
