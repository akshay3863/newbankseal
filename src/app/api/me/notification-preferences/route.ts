import { updateNotificationPreferenceSchema } from '@/lib/validation/account';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { getNotificationPreference, updateNotificationPreference } from '@/server/services/account-service';

/** The caller's alert consent (05, 06). Everything is off until they turn it on. */
export const GET = defineRoute(
  { permission: 'notification_pref:manage', rateLimit: RATE_LIMITS.api },
  async ({ session, respond }) => respond.ok(await getNotificationPreference(session)),
);

export const PATCH = defineRoute(
  { permission: 'notification_pref:manage', schema: updateNotificationPreferenceSchema, rateLimit: RATE_LIMITS.accountWrite },
  async ({ body, session, respond }) => respond.ok(await updateNotificationPreference(session, body)),
);

export const dynamic = 'force-dynamic';
