import { signInSchema } from '@/lib/validation/auth';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { authenticateUser } from '@/server/services/auth-service';

export const POST = defineRoute({ schema: signInSchema, rateLimit: RATE_LIMITS.loginSource }, async ({ body, requestContext, respond }) => {
  const result = await authenticateUser(body, requestContext);

  return respond.ok({
    user: { fullName: result.fullName, role: result.role },
    // Already validated as a site-relative path by the schema, so it cannot redirect
    // off-origin. Defaults to the account page.
    redirectTo: body.next ?? '/account',
  });
});

export const dynamic = 'force-dynamic';
