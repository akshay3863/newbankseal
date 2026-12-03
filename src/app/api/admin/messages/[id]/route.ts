import { contentIdSchema, messageStatusSchema } from '@/lib/validation/content';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { setMessageStatus } from '@/server/services/admin/message-admin-service';

export const PATCH = defineRoute(
  { permission: 'enquiry:manage', params: contentIdSchema, schema: messageStatusSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ params, body, session, requestContext, respond }) => {
    await setMessageStatus(session, params.id, body.status, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
