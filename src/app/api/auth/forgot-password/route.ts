import { after } from 'next/server';
import { forgotPasswordSchema } from '@/lib/validation/auth';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { requestPasswordReset } from '@/server/services/account-recovery-service';

/**
 * Always 202, and the work happens after the response is sent. Looking up the account and
 * sending mail first would make a registered address measurably slower to answer.
 */
export const POST = defineRoute(
  { schema: forgotPasswordSchema, rateLimit: RATE_LIMITS.passwordReset },
  async ({ body, requestContext, respond }) => {
    after(() => requestPasswordReset(body.email, requestContext));
    return respond.ok({ accepted: true }, { status: 202 });
  },
);

export const dynamic = 'force-dynamic';
