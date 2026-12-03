import { contentIdSchema, updateApplicationSchema } from '@/lib/validation/content';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { answerApplication } from '@/server/services/admin/content-admin-service';

export const PATCH = defineRoute(
  { permission: 'application:manage', params: contentIdSchema, schema: updateApplicationSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ params, body, session, requestContext, respond }) => {
    await answerApplication(session, params.id, body, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
