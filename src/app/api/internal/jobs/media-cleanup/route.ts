import { defineRoute, type Responder } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { purgeUnattachedUploads } from '@/server/services/admin/listing-media-service';

const options = { access: { kind: 'cron' }, rateLimit: RATE_LIMITS.cron } as const;
const run = async ({ respond }: { respond: Responder }) => respond.ok(await purgeUnattachedUploads());

// Vercel Cron sends GET; POST is for running it by hand (ADR D14).
export const GET = defineRoute(options, run);
export const POST = defineRoute(options, run);

export const dynamic = 'force-dynamic';
