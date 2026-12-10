import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { authorizeResume } from '@/server/services/admin/broadcast-admin-service';
import { sendInBackground } from '@/server/jobs/send-broadcasts-in-background';

/** "Continue sending": another run for broadcasts that one run could not finish. */
export const POST = defineRoute(
  { permission: 'notification:send', rateLimit: RATE_LIMITS.broadcast },
  async ({ session, respond }) => {
    authorizeResume(session);
    sendInBackground();
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
