import { adminAuctionParamSchema, updateAuctionEventSchema } from '@/lib/validation/admin-listing';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { updateAuctionEvent } from '@/server/services/admin/listing-admin-service';

export const PATCH = defineRoute(
  {
    permission: 'auction:manage',
    params: adminAuctionParamSchema,
    schema: updateAuctionEventSchema,
    rateLimit: RATE_LIMITS.adminWrite,
  },
  async ({ params, body, session, requestContext, respond }) =>
    respond.ok(await updateAuctionEvent(session, params.id, params.auctionId, body, requestContext)),
);

export const dynamic = 'force-dynamic';
