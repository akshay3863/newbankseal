import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { resendVerification } from '@/server/services/account-recovery-service';

/** For the signed-in user's own address; it takes no email, so it cannot mail anyone else. */
export const POST = defineRoute(
  { rateLimit: RATE_LIMITS.emailVerification },
  async ({ session, requestContext, respond }) => {
    await resendVerification(session, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
