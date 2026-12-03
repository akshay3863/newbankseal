import { sessionIdParamSchema } from '@/lib/validation/auth';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { revokeSession } from '@/server/services/account-security-service';

export const DELETE = defineRoute(
  { params: sessionIdParamSchema, rateLimit: RATE_LIMITS.accountWrite },
  async ({ params, session, requestContext, respond }) => {
    await revokeSession(session, params.id, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
