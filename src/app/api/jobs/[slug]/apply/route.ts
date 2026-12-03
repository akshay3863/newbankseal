import { applySchema, contentSlugSchema } from '@/lib/validation/content';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { applyToJob } from '@/server/services/job-service';

export const POST = defineRoute(
  { permission: 'job:apply', params: contentSlugSchema, schema: applySchema, rateLimit: RATE_LIMITS.enquiry },
  async ({ params, body, session, requestContext, respond }) => {
    await applyToJob(session, params.slug, body, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
