import { pushEndpointSchema, pushSubscriptionSchema } from '@/lib/validation/account';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { subscribeToPush, unsubscribeFromPush } from '@/server/services/push-service';

/** This browser, saved so broadcasts can reach it. Called once the browser's own prompt says yes. */
export const POST = defineRoute(
  { permission: 'notification_pref:manage', schema: pushSubscriptionSchema, rateLimit: RATE_LIMITS.accountWrite },
  async ({ body, session, respond }) => {
    await subscribeToPush(session, body);
    return respond.noContent();
  },
);

export const DELETE = defineRoute(
  { permission: 'notification_pref:manage', schema: pushEndpointSchema, rateLimit: RATE_LIMITS.accountWrite },
  async ({ body, session, respond }) => {
    await unsubscribeFromPush(session, body.endpoint);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
