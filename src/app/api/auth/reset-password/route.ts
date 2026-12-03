import { resetPasswordSchema } from '@/lib/validation/auth';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { resetPassword } from '@/server/services/account-recovery-service';

export const POST = defineRoute(
  { schema: resetPasswordSchema, rateLimit: RATE_LIMITS.emailedToken },
  async ({ body, requestContext, respond }) => {
    await resetPassword(body, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
