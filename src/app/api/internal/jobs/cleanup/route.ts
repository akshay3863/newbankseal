import { defineRoute, type Responder } from '@/server/api/route-handler';
import { purgeExpiredSessions } from '@/server/auth/session';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { purgeUnusedFiles } from '@/server/services/file-service';
import { purgeUnattachedUploads } from '@/server/services/admin/listing-media-service';

const options = { access: { kind: 'cron' }, rateLimit: RATE_LIMITS.cron } as const;
/** Daily housekeeping: sessions nobody can use any more, and uploads no listing uses. */
const run = async ({ respond }: { respond: Responder }) => {
  await purgeExpiredSessions();
  return respond.ok({ filesDeleted: await purgeUnusedFiles(), uploadsDeleted: await purgeUnattachedUploads() });
};

// Vercel Cron sends GET; POST is for running it by hand (ADR D14).
export const GET = defineRoute(options, run);
export const POST = defineRoute(options, run);

export const dynamic = 'force-dynamic';
