import { adminListingIdParamSchema } from '@/lib/validation/admin-listing';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { attachSampleImages } from '@/server/services/admin/listing-media-service';

/** Demo only (`attachSampleImages` answers 404 elsewhere): stock photographs for testing. */
export const POST = defineRoute(
  { permission: 'media:manage', params: adminListingIdParamSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ params, session, requestContext, respond }) =>
    respond.ok(await attachSampleImages(session, params.id, requestContext), { status: 201 }),
);

export const dynamic = 'force-dynamic';
