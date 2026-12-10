import { broadcastSchema } from '@/lib/validation/admin-notification';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { sendBroadcastTest } from '@/server/services/admin/broadcast-admin-service';

/** The draft, to the admin's own inbox and browsers only. */
export const POST = defineRoute(
  { permission: 'notification:send', schema: broadcastSchema, rateLimit: RATE_LIMITS.broadcast },
  async ({ body, session, respond }) => respond.ok(await sendBroadcastTest(session, body)),
);

export const dynamic = 'force-dynamic';
