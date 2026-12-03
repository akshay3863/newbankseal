import { jobSchema } from '@/lib/validation/content';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { saveJob } from '@/server/services/admin/content-admin-service';

export const POST = defineRoute(
  { permission: 'content:manage', schema: jobSchema, maxBodyBytes: 512 * 1024, rateLimit: RATE_LIMITS.adminWrite },
  async ({ body, session, requestContext, respond }) =>
    respond.ok(await saveJob(session, null, body, requestContext), { status: 201 }),
);

export const dynamic = 'force-dynamic';
