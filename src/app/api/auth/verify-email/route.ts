import { verifyEmailSchema } from '@/lib/validation/auth';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { verifyEmail } from '@/server/services/account-recovery-service';

/** Needs no session: the link is often opened on a different device from the sign-up. */
export const POST = defineRoute(
  { schema: verifyEmailSchema, rateLimit: RATE_LIMITS.emailedToken },
  async ({ body, requestContext, respond }) => {
    await verifyEmail(body.token, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
