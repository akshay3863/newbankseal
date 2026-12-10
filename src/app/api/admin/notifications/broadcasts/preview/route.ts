import { broadcastSchema } from '@/lib/validation/admin-notification';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { previewBroadcast } from '@/server/services/admin/broadcast-admin-service';

/** The email the draft would make, rendered by the same code that sends it. Sends nothing. */
export const POST = defineRoute(
  { permission: 'notification:send', schema: broadcastSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ body, session, respond }) => respond.ok(await previewBroadcast(session, body)),
);

export const dynamic = 'force-dynamic';
