import { broadcastSchema } from '@/lib/validation/admin-notification';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { createBroadcast, listBroadcasts } from '@/server/services/admin/broadcast-admin-service';
import { sendInBackground } from '@/server/jobs/send-broadcasts-in-background';

export const GET = defineRoute(
  { permission: 'notification:read_any', rateLimit: RATE_LIMITS.api },
  async ({ session, respond }) => respond.ok(await listBroadcasts(session)),
);

/** Saves the broadcast and starts sending it to everyone it is for. */
export const POST = defineRoute(
  { permission: 'notification:send', schema: broadcastSchema, rateLimit: RATE_LIMITS.broadcast },
  async ({ body, session, requestContext, respond }) => {
    const created = await createBroadcast(session, body, requestContext);
    sendInBackground();
    return respond.ok(created, { status: 201 });
  },
);

export const dynamic = 'force-dynamic';
// The sending that starts after the response runs inside this function's time.
export const maxDuration = 60;
