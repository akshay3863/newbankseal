import { changePasswordSchema } from '@/lib/validation/auth';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { changePassword } from '@/server/services/auth-service';

export const POST = defineRoute(
  { schema: changePasswordSchema, rateLimit: RATE_LIMITS.accountWrite },
  async ({ body, session, requestContext, respond }) => {
    await changePassword(session, body, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
