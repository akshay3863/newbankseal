import { googleSignInSchema } from '@/lib/validation/auth';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { authenticateGoogleUser } from '@/server/services/auth-service';

/**
 * "Continue with Google". The body is the Firebase ID token from the Google popup; the
 * service verifies it and either signs the account in or answers `needs_registration`,
 * which sends the browser on to finish sign-up with a verified mobile, city and state.
 */
export const POST = defineRoute(
  { schema: googleSignInSchema, rateLimit: RATE_LIMITS.loginSource },
  async ({ body, requestContext, respond }) => {
    const result = await authenticateGoogleUser(body, requestContext);
    if (result.kind === 'needs_registration') return respond.ok({ status: 'needs_registration' as const });

    // Staff never get here (the service refuses them), so there is no admin landing page.
    return respond.ok({
      status: 'signed_in' as const,
      user: { fullName: result.fullName, role: result.role },
      redirectTo: body.next ?? '/account',
    });
  },
);

export const dynamic = 'force-dynamic';
