import { signInSchema } from '@/lib/validation/auth';
import { defineRoute } from '@/server/api/route-handler';
import { hasPermission } from '@/server/auth/rbac';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { authenticateUser } from '@/server/services/auth-service';

export const POST = defineRoute({ schema: signInSchema, rateLimit: RATE_LIMITS.loginSource }, async ({ body, requestContext, respond }) => {
  const result = await authenticateUser(body, requestContext);
  const staff = hasPermission(result.role, 'admin:access');

  return respond.ok({
    user: { fullName: result.fullName, role: result.role },
    // Tells the sign-in form to switch analytics off in this browser instead of
    // reporting the sign-in: staff are never counted as visitors (analytics.tsx).
    staff,
    // Already validated as a site-relative path by the schema, so it cannot redirect
    // off-origin. Without one, an administrator lands on the admin overview and
    // everyone else on their account page: an admin signs in to run the site, and
    // landing them among a buyer's saved listings hid the admin area behind a menu.
    redirectTo: body.next ?? (staff ? '/admin' : '/account'),
  });
});

export const dynamic = 'force-dynamic';
