import { jobSchema, contentIdSchema } from '@/lib/validation/content';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { deleteJob, saveJob } from '@/server/services/admin/content-admin-service';

export const PATCH = defineRoute(
  {
    permission: 'content:manage',
    params: contentIdSchema,
    schema: jobSchema,
    maxBodyBytes: 512 * 1024,
    rateLimit: RATE_LIMITS.adminWrite,
  },
  async ({ params, body, session, requestContext, respond }) =>
    respond.ok(await saveJob(session, params.id, body, requestContext)),
);

export const DELETE = defineRoute(
  { permission: 'content:manage', params: contentIdSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ params, session, requestContext, respond }) => {
    await deleteJob(session, params.id, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
