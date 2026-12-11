import { googleSignUpSchema } from '@/lib/validation/auth';
import { defineRoute } from '@/server/api/route-handler';
import { registerGoogleUser } from '@/server/services/auth-service';

/**
 * Finish sign-up after "Continue with Google" found no account. No welcome verification
 * mail: Google has already confirmed the address.
 */
export const POST = defineRoute({ schema: googleSignUpSchema }, async ({ body, requestContext, respond }) => {
  const result = await registerGoogleUser(body, requestContext);
  return respond.ok({ user: { fullName: result.fullName, role: result.role } }, { status: 201 });
});

export const dynamic = 'force-dynamic';
