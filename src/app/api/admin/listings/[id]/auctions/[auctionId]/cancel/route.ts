import { adminAuctionParamSchema } from '@/lib/validation/admin-listing';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { cancelAuctionEvent } from '@/server/services/admin/listing-admin-service';

export const POST = defineRoute(
  { permission: 'auction:manage', params: adminAuctionParamSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ params, session, requestContext, respond }) =>
    respond.ok(await cancelAuctionEvent(session, params.id, params.auctionId, requestContext)),
);

export const dynamic = 'force-dynamic';
