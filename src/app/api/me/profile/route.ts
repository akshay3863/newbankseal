import { updateProfileSchema } from '@/lib/validation/auth';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { getProfile, updateProfile } from '@/server/services/account-security-service';

export const GET = defineRoute({}, async ({ session, respond }) => respond.ok(await getProfile(session)));

export const PATCH = defineRoute(
  { schema: updateProfileSchema, rateLimit: RATE_LIMITS.accountWrite },
  async ({ body, session, respond }) => respond.ok(await updateProfile(session, body)),
);

export const dynamic = 'force-dynamic';
